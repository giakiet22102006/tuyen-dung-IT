// tests/security_round4_auth_csrf.test.js
const express = require("express");
const request = require("supertest");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../src/app");
const { Candidate, Employer, Otp } = require("../src/models");
const { CANDIDATE_STATUS, EMPLOYER_STATUS } = require("../src/config/constants");
const { isAdminRouteContext } = require("../src/middlewares/csrf.middleware");
const {
  createRateLimiters,
  employerActionRateLimiter,
} = require("../src/middlewares/rateLimit.middleware");
const { issueOtp } = require("../src/services/otp.service");
const { signUserToken } = require("../src/services/auth.service");
const employerRouter = require("../src/routes/employer.route");

jest.setTimeout(30000);

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongoose.connect(mongoServer.getUri());
  await Otp.init();
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

function mergeCookies(oldCookies = [], newCookies = []) {
  const map = new Map();
  [...oldCookies, ...newCookies].forEach((c) => {
    const name = c.split("=")[0].trim();
    map.set(name, c);
  });
  return Array.from(map.values());
}

async function getCsrfAndCookies(url, existingCookies = []) {
  const req = request(app).get(url);
  if (existingCookies.length) {
    req.set("Cookie", existingCookies);
  }
  const res = await req;
  const newCookies = res.headers["set-cookie"] || [];
  const merged = mergeCookies(existingCookies, newCookies);
  const csrfMatch = res.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const csrfToken = csrfMatch ? csrfMatch[1] : "";
  return { cookies: merged, csrfToken, res };
}

describe("Round 4 Security Remediation — Auth, CSRF, OTP Cooldown & Team Rate Limits", () => {
  describe("M1: Case-Insensitive Admin CSRF Context & Prefix Confusion Protection", () => {
    test("matches uppercase/mixed-case admin and admin AI routes with or without query string", () => {
      expect(isAdminRouteContext({ originalUrl: "/ADMIN" })).toBe(true);
      expect(isAdminRouteContext({ originalUrl: "/ADMIN/jobs/123" })).toBe(true);
      expect(isAdminRouteContext({ originalUrl: "/Admin?tab=pending" })).toBe(true);
      expect(isAdminRouteContext({ originalUrl: "/API/AI/moderate-job" })).toBe(true);
      expect(isAdminRouteContext({ originalUrl: "/API/AI/moderate-job/456?force=1" })).toBe(true);
      expect(isAdminRouteContext({ originalUrl: "/API/AI/market-insights" })).toBe(true);
      expect(isAdminRouteContext({ originalUrl: "/Api/Ai/Market-Insights?period=30d" })).toBe(true);
    });

    test("rejects prefix confusion and non-admin routes", () => {
      expect(isAdminRouteContext({ originalUrl: "/admin-fake" })).toBe(false);
      expect(isAdminRouteContext({ originalUrl: "/ADMIN-portal/login" })).toBe(false);
      expect(isAdminRouteContext({ originalUrl: "/api/ai/moderate-job-foo" })).toBe(false);
      expect(isAdminRouteContext({ originalUrl: "/api/ai/market-insights-public" })).toBe(false);
      expect(isAdminRouteContext({ originalUrl: "/candidate/login" })).toBe(false);
      expect(isAdminRouteContext({ originalUrl: "/employer/team" })).toBe(false);
    });
  });

  describe("M6: IP-Independent Per-Email OTP Rate Limit & Atomic Cooldown", () => {
    test("otpSendRateLimiter blocks repeated sends to same email across rotating IPs", async () => {
      const { otpSendRateLimiter } = createRateLimiters({
        enforceLimits: true,
        maxOverrides: {
          otpSendPerEmailGlobal: 2,
          otpSendPerEmail: 10,
          otpSendPerIp: 10,
        },
      });

      const testApp = express();
      testApp.set("trust proxy", true);
      testApp.use(express.json());
      testApp.post("/candidate/forgot-password", otpSendRateLimiter, (_req, res) => {
        res.status(200).json({ ok: true });
      });

      const targetEmail = "victim.rotate@example.com";

      const r1 = await request(testApp)
        .post("/candidate/forgot-password")
        .set("X-Forwarded-For", "10.0.1.1")
        .send({ email: targetEmail });
      expect(r1.status).toBe(200);

      const r2 = await request(testApp)
        .post("/candidate/forgot-password")
        .set("X-Forwarded-For", "10.0.1.2")
        .send({ email: targetEmail });
      expect(r2.status).toBe(200);

      // 3rd request from a brand-new IP for the same email must be blocked
      const r3 = await request(testApp)
        .post("/candidate/forgot-password")
        .set("X-Forwarded-For", "10.0.1.3")
        .send({ email: targetEmail });
      expect(r3.status).toBe(302);
      expect(r3.headers.location).toBe("/candidate/forgot-password");

      // Different email from a new IP should still pass
      const rOther = await request(testApp)
        .post("/candidate/forgot-password")
        .set("X-Forwarded-For", "10.0.1.4")
        .send({ email: "other.user@example.com" });
      expect(rOther.status).toBe(200);
    });

    test("issueOtp with explicit cooldownMs preserves existing otpHash and returns throttled: true", async () => {
      const email = "cooldown.test@example.com";
      await Otp.deleteMany({ email });

      const first = await issueOtp({
        email,
        userType: "candidate",
        type: "forgot_password",
        cooldownMs: 60000,
      });

      expect(first.throttled).toBe(false);
      expect(first.retryAfterSec).toBe(0);
      expect(first.otpCode).toMatch(/^\d{6}$/);
      expect(first.record).toBeTruthy();

      const originalHash = first.record.otpHash;

      const second = await issueOtp({
        email,
        userType: "candidate",
        type: "forgot_password",
        cooldownMs: 60000,
      });

      expect(second.throttled).toBe(true);
      expect(second.otpCode).toBeNull();
      expect(second.retryAfterSec).toBeGreaterThan(0);
      expect(second.retryAfterSec).toBeLessThanOrEqual(60);

      const stored = await Otp.findOne({ email, userType: "candidate", type: "forgot_password" });
      expect(stored.otpHash).toBe(originalHash);
    });

    test("issueOtp handles concurrent race cleanly under cooldownMs without overwriting otpHash", async () => {
      const email = "cooldown.race@example.com";
      await Otp.deleteMany({ email });

      const results = await Promise.all([
        issueOtp({ email, userType: "candidate", type: "register", cooldownMs: 60000 }),
        issueOtp({ email, userType: "candidate", type: "register", cooldownMs: 60000 }),
      ]);

      const issued = results.filter((r) => !r.throttled);
      const throttled = results.filter((r) => r.throttled);

      expect(issued.length).toBe(1);
      expect(throttled.length).toBe(1);
      expect(throttled[0].otpCode).toBeNull();

      const stored = await Otp.findOne({ email, userType: "candidate", type: "register" });
      expect(stored.otpHash).toBe(issued[0].record.otpHash);
    });

    test("passwordReset postForgotPassword returns generic flash/redirect without SMTP when throttled", async () => {
      const email = "throttle.oracle@example.com";
      const passwordHash = await bcrypt.hash("ValidPass123", 10);
      await Candidate.deleteMany({ email });
      await Candidate.create({
        fullName: "Throttle Oracle Candidate",
        email,
        password: passwordHash,
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      let postForgotPassword;
      let sendOtpEmailMock;

      jest.isolateModules(() => {
        sendOtpEmailMock = jest.fn().mockResolvedValue(true);
        jest.doMock("../src/models", () => ({ Candidate, Employer, Otp }));
        jest.doMock("../src/services/mail.service", () => ({
          sendOtpEmail: sendOtpEmailMock,
        }));
        jest.doMock("../src/services/otp.service", () => ({
          issueOtp: jest.fn().mockResolvedValue({
            otpCode: null,
            record: null,
            throttled: true,
            retryAfterSec: 42,
          }),
          verifyOtp: jest.fn(),
        }));
        ({ postForgotPassword } = require("../src/controllers/auth/passwordReset.controller"));
      });

      const flashes = [];
      let redirectedTo = null;
      const req = {
        body: { email },
        flash: (type, msg) => flashes.push({ type, msg }),
      };
      const res = {
        redirect: (url) => {
          redirectedTo = url;
          return res;
        },
        status: jest.fn().mockReturnThis(),
        render: jest.fn(),
      };

      await postForgotPassword("candidate")(req, res);

      expect(sendOtpEmailMock).not.toHaveBeenCalled();
      expect(redirectedTo).toBe(`/candidate/verify-otp?email=${encodeURIComponent(email)}`);
      expect(flashes).toEqual([
        {
          type: "success",
          msg: "Nếu địa chỉ email tồn tại và đủ điều kiện, mã xác thực OTP đã được gửi tới hộp thư của bạn.",
        },
      ]);
    });
  });

  describe("L1: Soft-Deleted Employer Google OAuth Bypass Protection", () => {
    test("blocks soft-deleted employer even when Google email has changed", async () => {
      const deletedGoogleSub = "google-sub-soft-deleted-emp-r4";
      const oldEmail = "deleted-old-emp@example.com";
      const changedEmail = "deleted-new-emp@example.com";

      await Employer.deleteMany({ $or: [{ googleId: deletedGoogleSub }, { email: changedEmail }] });
      await Employer.create({
        companyName: "Soft Deleted Corp",
        slug: "soft-deleted-corp-r4",
        email: oldEmail,
        password: await bcrypt.hash("TempPass123", 10),
        googleId: deletedGoogleSub,
        authProvider: "google",
        isEmailVerified: true,
        status: EMPLOYER_STATUS.ACTIVE,
        deletedAt: new Date(),
      });

      let isolatedHandleGoogleCallback;
      jest.isolateModules(() => {
        const actualHelpers = jest.requireActual("../src/utils/authFlowHelpers");
        jest.doMock("../src/models", () => ({ Candidate, Employer, Otp }));
        jest.doMock("../src/utils/authFlowHelpers", () => ({
          ...actualHelpers,
          verifyAndFetchGoogleProfile: jest.fn().mockResolvedValue({
            ok: true,
            profile: {
              sub: deletedGoogleSub,
              email: changedEmail,
              name: "Deleted Owner",
              picture: "",
            },
            cleanEmail: changedEmail,
            nextUrl: "/employer/company-profile",
          }),
        }));
        ({ handleGoogleCallback: isolatedHandleGoogleCallback } = require("../src/controllers/employer/employerAuth.controller"));
      });

      const flashes = [];
      let redirectedTo = null;
      const req = {
        query: { code: "dummy", state: "dummy" },
        flash: (type, msg) => flashes.push({ type, msg }),
      };
      const res = {
        redirect: (url) => {
          redirectedTo = url;
          return res;
        },
        cookie: jest.fn(),
        clearCookie: jest.fn(),
      };

      await isolatedHandleGoogleCallback(req, res);

      expect(redirectedTo).toBe("/employer/login");
      expect(flashes.some((f) => f.type === "error" && f.msg.includes("đã bị xóa"))).toBe(true);

      const recreated = await Employer.findOne({ email: changedEmail });
      expect(recreated).toBeNull();
    });
  });

  describe("L2: Bcrypt 72-Byte Password Max Length Enforcement", () => {
    test("rejects >72 char password in candidate setInitialPasswordSchema (Google-no-password)", async () => {
      const email = "google.nopass.r4@example.com";
      await Candidate.deleteMany({ email });
      const candidate = await Candidate.create({
        fullName: "Google Candidate R4",
        email,
        password: await bcrypt.hash("InitRandom123", 10),
        googleId: "google-sub-nopass-r4",
        authProvider: "google",
        isEmailVerified: true,
        status: CANDIDATE_STATUS.ACTIVE,
      });

      const authCookie = `itj_token=${signUserToken(candidate, "candidate")}`;
      const { cookies, csrfToken } = await getCsrfAndCookies("/candidate/change-password", [authCookie]);

      const tooLongPassword = `Ab1${"x".repeat(70)}`; // 73 chars
      const res = await request(app)
        .post("/candidate/change-password")
        .set("Cookie", cookies)
        .send({
          newPassword: tooLongPassword,
          confirmPassword: tooLongPassword,
          _csrf: csrfToken,
        });

      expect(res.status).toBe(400);
      expect(res.text).toContain("72");
    });

    test("rejects >72 char password in employer postResetTeamMemberPassword and postAddTeamMember", async () => {
      const ownerEmail = "owner.l2.r4@example.com";
      const memberEmail = "member.l2.r4@example.com";
      await Employer.deleteMany({ email: ownerEmail });

      const owner = await Employer.create({
        companyName: "L2 Policy Corp",
        slug: "l2-policy-corp-r4",
        email: ownerEmail,
        password: await bcrypt.hash("OwnerPass123", 10),
        isEmailVerified: true,
        status: EMPLOYER_STATUS.ACTIVE,
        teamMembers: [
          {
            fullName: "HR Member",
            email: memberEmail,
            password: await bcrypt.hash("MemberPass123", 10),
            role: "recruiter",
            tokenVersion: 1,
          },
        ],
      });

      const memberId = owner.teamMembers[0]._id.toString();
      const authCookie = `itj_token=${signUserToken(owner, "employer")}`;
      const { cookies, csrfToken } = await getCsrfAndCookies("/employer/team", [authCookie]);

      const tooLongPassword = `Ab1${"y".repeat(70)}`; // 73 chars

      // 1. Reset team member password > 72 chars must be rejected
      const resetRes = await request(app)
        .post(`/employer/team/${memberId}/reset-password`)
        .set("Cookie", cookies)
        .send({
          newPassword: tooLongPassword,
          _csrf: csrfToken,
        });

      expect(resetRes.status).toBe(302);
      expect(resetRes.headers.location).toBe("/employer/team");

      const refreshed = await Employer.findById(owner._id);
      expect(refreshed.teamMembers[0].tokenVersion).toBe(1);

      // 2. Add team member with password > 72 chars must be rejected
      const addRes = await request(app)
        .post("/employer/team")
        .set("Cookie", cookies)
        .send({
          fullName: "Another HR",
          email: "another.hr.r4@example.com",
          password: tooLongPassword,
          role: "recruiter",
          _csrf: csrfToken,
        });

      expect(addRes.status).toBe(302);
      expect(addRes.headers.location).toBe("/employer/team");

      const afterAdd = await Employer.findById(owner._id);
      expect(afterAdd.teamMembers.length).toBe(1);
    });
  });

  describe("L3: Rate Limit Wired on Employer Team Bcrypt Endpoints", () => {
    test("employerActionRateLimiter is attached to POST /team and POST /team/:memberId/reset-password", () => {
      const findPostRouteHandlers = (routePath) => {
        const layer = employerRouter.stack.find(
          (l) => l.route && l.route.path === routePath && l.route.methods.post
        );
        return layer ? layer.route.stack.map((s) => s.handle) : [];
      };

      const addTeamHandlers = findPostRouteHandlers("/team");
      const resetPwdHandlers = findPostRouteHandlers("/team/:memberId/reset-password");

      expect(addTeamHandlers).toContain(employerActionRateLimiter);
      expect(resetPwdHandlers).toContain(employerActionRateLimiter);
    });
  });
});
