// tests/security_auth_fixes.test.js
const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

const app = require("../src/app");
const env = require("../src/config/env");
const { isSecureCookie } = require("../src/utils/cookieOptions");
const { createRateLimiters } = require("../src/middlewares/rateLimit.middleware");
const googleAuthService = require("../src/services/googleAuth.service");
const { hashPassword, signUserToken } = require("../src/services/auth.service");
const { Candidate, Employer, Admin, JobAlert, Otp } = require("../src/models");
const { CANDIDATE_STATUS, EMPLOYER_STATUS, ADMIN_STATUS, ADMIN_ROLES } = require("../src/config/constants");
const candidateRouter = require("../src/routes/candidate.route");
const employerRouter = require("../src/routes/employer.route");
const adminRouter = require("../src/routes/admin.route");

jest.setTimeout(35000);

let mongoServer;
const adminPath = env.ADMIN_PATH || "admin";

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  jest.restoreAllMocks();
  await Promise.all([
    Candidate.deleteMany({}),
    Employer.deleteMany({}),
    Admin.deleteMany({}),
    JobAlert.deleteMany({}),
    Otp.deleteMany({}),
  ]);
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
  const cookies = mergeCookies(existingCookies, res.headers["set-cookie"] || []);
  const inputMatch = res.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const metaMatch = res.text.match(/name="csrf-token"\s+content="([^"]+)"/);
  return {
    csrfToken: (inputMatch && inputMatch[1]) || (metaMatch && metaMatch[1]) || "",
    cookies,
    res,
  };
}

describe("Security Auth, Session & Access Control Fixes", () => {
  describe("1. isSecureCookie() helper", () => {
    test("returns true when NODE_ENV=production or VERCEL is set, false otherwise", () => {
      const origNodeEnv = env.NODE_ENV;
      const origVercel = process.env.VERCEL;
      try {
        env.NODE_ENV = "test";
        delete process.env.VERCEL;
        expect(isSecureCookie()).toBe(false);

        process.env.VERCEL = "1";
        expect(isSecureCookie()).toBe(true);

        delete process.env.VERCEL;
        env.NODE_ENV = "production";
        expect(isSecureCookie()).toBe(true);
      } finally {
        env.NODE_ENV = origNodeEnv;
        if (origVercel === undefined) {
          delete process.env.VERCEL;
        } else {
          process.env.VERCEL = origVercel;
        }
      }
    });
  });

  describe("2. [HIGH #1] JobAlert IDOR, Unverified Binding & Dedicated Rate Limiter", () => {
    test("prevents candidate from binding/hijacking or reactivating another candidate's JobAlert", async () => {
      const passHash = await hashPassword("Password123");
      const [attacker, victim] = await Candidate.create([
        {
          fullName: "Attacker Candidate",
          email: "attacker@example.com",
          password: passHash,
          status: CANDIDATE_STATUS.ACTIVE,
          isEmailVerified: true,
        },
        {
          fullName: "Victim Candidate",
          email: "victim@example.com",
          password: passHash,
          status: CANDIDATE_STATUS.ACTIVE,
          isEmailVerified: true,
        },
      ]);

      const victimAlert = await JobAlert.create({
        email: victim.email,
        keyword: "NodeJS",
        city: "ha-noi",
        position: "senior",
        candidateId: victim._id,
        isActive: false,
      });

      const attackerToken = signUserToken(attacker, "candidate");
      const { csrfToken, cookies } = await getCsrfAndCookies("/", [`itj_token=${attackerToken}`]);

      // Attacker subscribes using Victim's email matching Victim's existing disabled alert
      const hijackRes = await request(app)
        .post("/job-alerts")
        .set("Cookie", cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", csrfToken)
        .send({
          email: victim.email,
          keyword: "NodeJS",
          city: "ha-noi",
          position: "senior",
        });

      expect(hijackRes.status).toBe(409);
      expect(hijackRes.body.success).toBe(false);
      expect(hijackRes.body.code).toBe("LOGIN_REQUIRED_TO_REACTIVATE");
      expect(hijackRes.body.alertId).toBeUndefined();

      // Victim's alert must remain untouched (still owned by victim and still inactive)
      const reloadedVictimAlert = await JobAlert.findById(victimAlert._id);
      expect(String(reloadedVictimAlert.candidateId)).toBe(String(victim._id));
      expect(reloadedVictimAlert.isActive).toBe(false);

      // Attacker subscribing a brand new alert for a third-party email must NOT bind attacker's candidateId
      const thirdPartyRes = await request(app)
        .post("/job-alerts")
        .set("Cookie", cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", csrfToken)
        .send({
          email: "stranger@example.com",
          keyword: "Golang",
          city: "ho-chi-minh",
          position: "middle",
        });
      expect(thirdPartyRes.status).toBe(200);
      const strangerAlert = await JobAlert.findOne({ email: "stranger@example.com", keyword: "Golang" });
      expect(strangerAlert).toBeTruthy();
      expect(strangerAlert.candidateId).toBeNull();

      // Victim subscribing with their OWN verified email can claim an orphan alert (candidateId: null)
      const orphanAlert = await JobAlert.create({
        email: victim.email,
        keyword: "React",
        city: "",
        position: "",
        candidateId: null,
        isActive: false,
      });
      const victimToken = signUserToken(victim, "candidate");
      const victimCsrf = await getCsrfAndCookies("/", [`itj_token=${victimToken}`]);
      const claimRes = await request(app)
        .post("/job-alerts")
        .set("Cookie", victimCsrf.cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", victimCsrf.csrfToken)
        .send({
          email: victim.email,
          keyword: "React",
        });
      expect(claimRes.status).toBe(200);
      const claimed = await JobAlert.findById(orphanAlert._id);
      expect(String(claimed.candidateId)).toBe(String(victim._id));
      expect(claimed.isActive).toBe(true);
    });

    test("candidateJobAlert ownership filter blocks accessing alerts owned by another candidateId", async () => {
      const passHash = await hashPassword("Password123");
      const [candA, candB] = await Candidate.create([
        {
          fullName: "Candidate A",
          email: "canda@example.com",
          password: passHash,
          status: CANDIDATE_STATUS.ACTIVE,
          isEmailVerified: true,
        },
        {
          fullName: "Candidate B",
          email: "candb@example.com",
          password: passHash,
          status: CANDIDATE_STATUS.ACTIVE,
          isEmailVerified: true,
        },
      ]);

      // Alert with candA's email but explicitly owned by candB
      const foreignAlert = await JobAlert.create({
        email: candA.email,
        keyword: "ForeignSecretKeyword",
        candidateId: candB._id,
        isActive: true,
      });

      const tokenA = signUserToken(candA, "candidate");
      const listPage = await getCsrfAndCookies("/candidate/job-alerts", [`itj_token=${tokenA}`]);
      expect(listPage.res.status).toBe(200);
      expect(listPage.res.text).not.toContain("ForeignSecretKeyword");

      const toggleRes = await request(app)
        .post(`/candidate/job-alerts/${foreignAlert._id}/toggle`)
        .set("Cookie", listPage.cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", listPage.csrfToken);
      expect(toggleRes.status).toBe(404);

      const deleteRes = await request(app)
        .post(`/candidate/job-alerts/${foreignAlert._id}/delete`)
        .set("Cookie", listPage.cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", listPage.csrfToken);
      expect(deleteRes.status).toBe(200);
      expect(await JobAlert.findById(foreignAlert._id)).not.toBeNull();
    });

    test("jobAlertLimiter enforces 5 req / 15 min per IP", async () => {
      const miniApp = express();
      miniApp.use(express.json());
      const { jobAlertLimiter } = createRateLimiters({ enforceLimits: true });
      miniApp.post("/job-alerts", jobAlertLimiter, (_req, res) => res.status(200).json({ ok: true }));

      for (let i = 0; i < 5; i++) {
        const res = await request(miniApp)
          .post("/job-alerts")
          .set("Accept", "application/json")
          .send({ email: `u${i}@test.com` });
        expect(res.status).toBe(200);
      }

      const blocked = await request(miniApp)
        .post("/job-alerts")
        .set("Accept", "application/json")
        .send({ email: "u6@test.com" });
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe("RATE_LIMITED");
    });
  });

  describe("3. [MEDIUM #3] Team Member Google OAuth isEmailVerified Bypass", () => {
    test("blocks team member Google OAuth login when employer company email is unverified", async () => {
      await Employer.create({
        companyName: "Unverified Team Corp",
        slug: "unverified-team-corp",
        email: "owner@unverifiedteam.vn",
        password: await hashPassword("OwnerPass123"),
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: false,
        teamMembers: [
          {
            fullName: "Recruiter One",
            email: "recruiter@unverifiedteam.vn",
            password: await hashPassword("MemberPass123"),
            role: "recruiter",
          },
        ],
      });

      jest.spyOn(googleAuthService, "verifyOAuthState").mockReturnValue({
        valid: true,
        next: "/employer/company-profile",
      });
      jest.spyOn(googleAuthService, "getCallbackUrl").mockReturnValue("http://localhost/employer/auth/google/callback");
      jest.spyOn(googleAuthService, "exchangeCodeForTokens").mockResolvedValue({ access_token: "fake-tok" });
      jest.spyOn(googleAuthService, "fetchGoogleUserInfo").mockResolvedValue({
        sub: "google-sub-team-unverified",
        email: "recruiter@unverifiedteam.vn",
        email_verified: true,
        name: "Recruiter One",
      });

      const res = await request(app).get("/employer/auth/google/callback?code=abc&state=xyz");
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe("/employer/login");
      expect((res.headers["set-cookie"] || []).some((c) => c.startsWith("itj_token="))).toBe(false);
    });
  });

  describe("4. [MEDIUM #4] Pre-Auth Enumeration & banReason / Owner Email Disclosure", () => {
    test("Candidate postLogin does not leak banReason or unverified status on wrong password", async () => {
      await Candidate.create([
        {
          fullName: "Banned Cand",
          email: "banned.cand@example.com",
          password: await hashPassword("CorrectPass123"),
          status: CANDIDATE_STATUS.BANNED,
          banReason: "Secret internal fraud reason",
          isEmailVerified: true,
        },
        {
          fullName: "Unverified Cand",
          email: "unverified.cand@example.com",
          password: await hashPassword("CorrectPass123"),
          status: CANDIDATE_STATUS.ACTIVE,
          isEmailVerified: false,
        },
      ]);

      const { csrfToken, cookies } = await getCsrfAndCookies("/candidate/login");

      // Wrong password on banned -> 400 generic, NO banReason
      const wrongBanned = await request(app)
        .post("/candidate/login")
        .set("Cookie", cookies)
        .send({ _csrf: csrfToken, email: "banned.cand@example.com", password: "WrongPassword999" });
      expect(wrongBanned.status).toBe(400);
      expect(wrongBanned.text).toContain("Email hoặc mật khẩu không đúng");
      expect(wrongBanned.text).not.toContain("Secret internal fraud reason");

      // Correct password on banned -> 403 with banReason
      const rightBanned = await request(app)
        .post("/candidate/login")
        .set("Cookie", cookies)
        .send({ _csrf: csrfToken, email: "banned.cand@example.com", password: "CorrectPass123" });
      expect(rightBanned.status).toBe(403);
      expect(rightBanned.text).toContain("Secret internal fraud reason");

      // Wrong password on unverified -> 400 generic, NOT 403 unverified
      const wrongUnverified = await request(app)
        .post("/candidate/login")
        .set("Cookie", cookies)
        .send({ _csrf: csrfToken, email: "unverified.cand@example.com", password: "WrongPassword999" });
      expect(wrongUnverified.status).toBe(400);
      expect(wrongUnverified.text).toContain("Email hoặc mật khẩu không đúng");
      expect(wrongUnverified.text).not.toContain("chưa xác thực email");
    });

    test("Employer postLogin does not leak banReason or owner email on wrong password", async () => {
      await Employer.create({
        companyName: "Secret Owner Corp",
        slug: "secret-owner-corp",
        email: "ceo.secret@corp.vn",
        password: await hashPassword("OwnerPass123"),
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: false,
        teamMembers: [
          {
            fullName: "HR Member",
            email: "hr@corp.vn",
            password: await hashPassword("MemberPass123"),
            role: "recruiter",
          },
        ],
      });

      const { csrfToken, cookies } = await getCsrfAndCookies("/employer/login");

      // Wrong password for team member of unverified employer must NOT leak owner email
      const wrongMember = await request(app)
        .post("/employer/login")
        .set("Cookie", cookies)
        .send({ _csrf: csrfToken, email: "hr@corp.vn", password: "WrongPassword999" });
      expect(wrongMember.status).toBe(400);
      expect(wrongMember.text).toContain("Email hoặc mật khẩu không đúng");
      expect(wrongMember.text).not.toContain("ceo.secret@corp.vn");
    });
  });

  describe("5. [MEDIUM #5] Reset Token Out of URL Query String (Signed Cookie)", () => {
    test("rejects token in URL query string without signed itj_pwd_reset cookie and keeps URL clean", async () => {
      const cand = await Candidate.create({
        fullName: "Cookie Reset User",
        email: "cookie.reset@example.com",
        password: await hashPassword("OldPass123"),
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      await Otp.create({
        email: cand.email,
        otpHash: await bcrypt.hash("654321", 10),
        userType: "candidate",
        type: "forgot_password",
        isVerified: true,
        resetToken: tokenHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      // Attempting GET /candidate/reset-password?email=...&token=... without signed cookie must be rejected
      const urlTokenRes = await request(app).get(
        `/candidate/reset-password?email=${encodeURIComponent(cand.email)}&token=${rawToken}`
      );
      expect(urlTokenRes.status).toBe(302);
      expect(urlTokenRes.headers.location).toBe("/candidate/forgot-password");

      // Valid flow via verify-otp sets HttpOnly SameSite=Strict itj_pwd_reset cookie and redirects cleanly
      await Otp.updateOne({ email: cand.email }, { $set: { isVerified: false, resetToken: null } });
      const verifyPage = await getCsrfAndCookies(`/candidate/verify-otp?email=${encodeURIComponent(cand.email)}`);
      const verifyRes = await request(app)
        .post("/candidate/verify-otp")
        .set("Cookie", verifyPage.cookies)
        .send({ _csrf: verifyPage.csrfToken, email: cand.email, otp: "654321" });

      expect(verifyRes.status).toBe(302);
      expect(verifyRes.headers.location).toBe("/candidate/reset-password");
      const resetCookieHeader = (verifyRes.headers["set-cookie"] || []).find((c) => c.startsWith("itj_pwd_reset="));
      expect(resetCookieHeader).toBeDefined();
      expect(resetCookieHeader).toContain("HttpOnly");
      expect(resetCookieHeader).toContain("SameSite=Strict");

      const resetCookies = mergeCookies(verifyPage.cookies, verifyRes.headers["set-cookie"] || []);
      const getResetRes = await request(app).get("/candidate/reset-password").set("Cookie", resetCookies);
      expect(getResetRes.status).toBe(200);
      expect(getResetRes.headers["referrer-policy"]).toBe("no-referrer");
      expect(getResetRes.headers["cache-control"]).toContain("no-store");
      expect(getResetRes.text).not.toContain('name="token"');
      expect(getResetRes.text).toContain('data-replace-state-url="/candidate/reset-password"');
    });
  });

  describe("6. [MEDIUM #6] Rate Limit Mounted on POST /change-password", () => {
    function getPostRouteStackLength(router, routePath) {
      const layer = router.stack.find((l) => l.route && l.route.path === routePath && l.route.methods.post);
      return layer ? layer.route.stack.length : 0;
    }

    test("candidate, employer, and admin POST /change-password include rate limiter middleware", () => {
      // Expected middleware chain: requireRole + rateLimiter + doubleCsrfProtection + controller = 4 layers
      expect(getPostRouteStackLength(candidateRouter, "/change-password")).toBeGreaterThanOrEqual(4);
      expect(getPostRouteStackLength(employerRouter, "/change-password")).toBeGreaterThanOrEqual(4);
      expect(getPostRouteStackLength(adminRouter, "/change-password")).toBeGreaterThanOrEqual(4);
    });
  });

  describe("7. [LOW #10] AES-256-GCM Encrypted itj_flash Cookie", () => {
    test("encrypts flash cookie payload (no plaintext temp password), sets Cache-Control: no-store, and ignores tampered cookie", async () => {
      const admin = await Admin.create({
        fullName: "Flash Encryption Admin",
        email: "flash.admin@vnitjobs.vn",
        password: await hashPassword("AdminPass123!"),
        role: ADMIN_ROLES.SUPERADMIN,
        status: ADMIN_STATUS.ACTIVE,
      });

      const loginPage = await getCsrfAndCookies(`/${adminPath}/login`);
      const loginRes = await request(app)
        .post(`/${adminPath}/login`)
        .set("Cookie", loginPage.cookies)
        .type("form")
        .send({ _csrf: loginPage.csrfToken, email: admin.email, password: "AdminPass123!" });

      const flashCookie = (loginRes.headers["set-cookie"] || []).find((c) => c.startsWith("itj_flash="));
      expect(flashCookie).toBeDefined();
      const decodedCookie = decodeURIComponent(flashCookie);
      // Must NOT contain plaintext message "Xin chào" or admin name
      expect(decodedCookie).not.toContain("Flash Encryption Admin");
      expect(decodedCookie).not.toContain("Xin chào");
      expect(decodedCookie).toMatch(/itj_flash=s:v1\./);

      // Next request decrypts flash cleanly and sets Cache-Control: no-store
      const merged = mergeCookies(loginPage.cookies, loginRes.headers["set-cookie"] || []);
      const dashRes = await request(app).get(`/${adminPath}`).set("Cookie", merged);
      expect(dashRes.status).toBe(200);
      expect(dashRes.headers["cache-control"]).toContain("no-store");
      expect(dashRes.text).toContain("Flash Encryption Admin");

      // Tampered flash cookie is gracefully ignored without crashing
      const tamperedRes = await request(app)
        .get("/")
        .set("Cookie", ["itj_flash=s:v1.invalid.tampered.data"]);
      expect(tamperedRes.status).toBe(200);
    });
  });

  describe("8. [LOW #11 & #12] SameSite=Strict on Admin Cookies & Trusted OAuth Callback Base", () => {
    test("Admin token & CSRF cookies use SameSite=Strict on set and clear", async () => {
      await Admin.create({
        fullName: "Strict Cookie Admin",
        email: "strict.admin@vnitjobs.vn",
        password: await hashPassword("AdminPass123!"),
        role: ADMIN_ROLES.SUPERADMIN,
        status: ADMIN_STATUS.ACTIVE,
      });

      const loginPage = await getCsrfAndCookies(`/${adminPath}/login`);
      const adminCsrfCookie = (loginPage.res.headers["set-cookie"] || []).find((c) =>
        c.startsWith("itj_admin_csrf=")
      );
      expect(adminCsrfCookie).toBeDefined();
      expect(adminCsrfCookie).toContain("SameSite=Strict");

      const loginRes = await request(app)
        .post(`/${adminPath}/login`)
        .set("Cookie", loginPage.cookies)
        .type("form")
        .send({ _csrf: loginPage.csrfToken, email: "strict.admin@vnitjobs.vn", password: "AdminPass123!" });

      const adminTokenCookie = (loginRes.headers["set-cookie"] || []).find((c) =>
        c.startsWith("itj_admin_token=")
      );
      expect(adminTokenCookie).toBeDefined();
      expect(adminTokenCookie).toContain("SameSite=Strict");

      // Logout clears itj_admin_token with SameSite=Strict
      const authCookies = mergeCookies(loginPage.cookies, loginRes.headers["set-cookie"] || []);
      const dashPage = await getCsrfAndCookies(`/${adminPath}`, authCookies);
      const logoutRes = await request(app)
        .post(`/${adminPath}/logout`)
        .set("Cookie", dashPage.cookies)
        .type("form")
        .send({ _csrf: dashPage.csrfToken });

      const clearedAdminCookie = (logoutRes.headers["set-cookie"] || []).find((c) =>
        c.startsWith("itj_admin_token=;")
      );
      expect(clearedAdminCookie).toBeDefined();
      expect(clearedAdminCookie).toContain("SameSite=Strict");
    });

    test("googleAuthService.getCallbackUrl prefers env.APP_URL in production over untrusted req.get('host')", () => {
      const origNodeEnv = env.NODE_ENV;
      const origCallback = env.GOOGLE_CALLBACK_URL;
      const origAppUrl = env.APP_URL;

      try {
        env.GOOGLE_CALLBACK_URL = "";
        env.APP_URL = "https://trusted.vnitjobs.vn/";
        const spoofedReq = {
          protocol: "https",
          get: (h) => (h === "host" ? "evil.attacker.com" : ""),
          headers: {},
        };

        env.NODE_ENV = "production";
        expect(googleAuthService.getCallbackUrl("candidate", spoofedReq)).toBe(
          "https://trusted.vnitjobs.vn/candidate/auth/google/callback"
        );

        env.NODE_ENV = "development";
        expect(googleAuthService.getCallbackUrl("candidate", spoofedReq)).toBe(
          "https://evil.attacker.com/candidate/auth/google/callback"
        );
      } finally {
        env.NODE_ENV = origNodeEnv;
        env.GOOGLE_CALLBACK_URL = origCallback;
        env.APP_URL = origAppUrl;
      }
    });
  });
});
