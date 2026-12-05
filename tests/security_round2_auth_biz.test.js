// tests/security_round2_auth_biz.test.js
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

jest.mock("../src/services/mail.service", () => ({
  sendRegistrationOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendSecurityAlertEmail: jest.fn().mockResolvedValue({ success: true }),
  sendOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendAdmin2faOtpEmail: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock("../src/services/storage.service", () => ({
  ensureCVBuffer: jest.fn(),
  setPdfInlineHeaders: jest.fn(),
  deleteCV: jest.fn(),
  deleteFile: jest.fn(),
}));

jest.mock("../src/utils/authFlowHelpers", () => {
  const actual = jest.requireActual("../src/utils/authFlowHelpers");
  return {
    ...actual,
    verifyAndFetchGoogleProfile: jest.fn(),
  };
});

const authFlowHelpers = require("../src/utils/authFlowHelpers");
const storageService = require("../src/services/storage.service");
const mailService = require("../src/services/mail.service");
const { issueOtp } = require("../src/services/otp.service");
const { hashPassword, comparePassword } = require("../src/services/auth.service");
const env = require("../src/config/env");

const {
  Candidate,
  Employer,
  Admin,
  Otp,
  Job,
  Application,
  Feedback,
  AuditLog,
  Notification,
} = require("../src/models");
const {
  CANDIDATE_STATUS,
  EMPLOYER_STATUS,
  ADMIN_STATUS,
  ADMIN_ROLES,
  APPLICATION_STATUS,
  JOB_MODERATION,
} = require("../src/config/constants");

const candidateAuth = require("../src/controllers/candidate/candidateAuth.controller");
const employerAuth = require("../src/controllers/employer/employerAuth.controller");
const employerOps = require("../src/controllers/employer/employerOps.controller");
const adminAuth = require("../src/controllers/admin/adminAuth.controller");
const passwordReset = require("../src/controllers/auth/passwordReset.controller");
const adminCandidate = require("../src/controllers/admin/adminCandidate.controller");
const adminEmployer = require("../src/controllers/admin/adminEmployer.controller");
const candidateApp = require("../src/controllers/candidate/candidateApplication.controller");
const adminFeedback = require("../src/controllers/admin/adminFeedback.controller");
const employerTalent = require("../src/controllers/employer/employerTalent.controller");

let mongoServer;

function createMockRes() {
  const res = {
    statusCode: 200,
    redirectedTo: null,
    rendered: null,
    cookies: {},
    clearedCookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    redirect(url) {
      this.redirectedTo = url;
      return this;
    },
    render(view, data) {
      this.rendered = { view, data };
      return this;
    },
    cookie(name, val, opts) {
      this.cookies[name] = { val, opts };
      return this;
    },
    clearCookie(name, opts) {
      this.clearedCookies.push({ name, opts });
      return this;
    },
    set: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  return res;
}

function createMockReq(overrides = {}) {
  const flashes = [];
  return {
    body: {},
    query: {},
    params: {},
    cookies: {},
    signedCookies: {},
    headers: {},
    ip: "127.0.0.1",
    flash: jest.fn((type, msg) => flashes.push({ type, msg })),
    _flashes: flashes,
    ...overrides,
  };
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await Promise.all([
    Candidate.deleteMany({}),
    Employer.deleteMany({}),
    Admin.deleteMany({}),
    Otp.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
    Feedback.deleteMany({}),
    AuditLog.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe("Round 2 Security Remediation — Auth & Business Logic", () => {
  describe("H1: Pre-Account Takeover via Unverified Local Signup + Google OAuth", () => {
    test("Candidate handleGoogleCallback overwrites attacker password/name, sets authProvider=google, and clears register OTPs when account was unverified", async () => {
      const attackerPassword = "AttackerPassword123";
      await Candidate.create({
        fullName: "Attacker Name",
        email: "victim@gmail.com",
        password: await hashPassword(attackerPassword),
        authProvider: "local",
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: false,
      });
      await issueOtp({ email: "victim@gmail.com", userType: "candidate", type: "register" });

      authFlowHelpers.verifyAndFetchGoogleProfile.mockResolvedValueOnce({
        ok: true,
        profile: { sub: "google-sub-victim", name: "Real Victim", picture: "https://example.com/p.png" },
        cleanEmail: "victim@gmail.com",
        nextUrl: "/",
      });

      const req = createMockReq();
      const res = createMockRes();
      await candidateAuth.handleGoogleCallback(req, res);

      const updated = await Candidate.findOne({ email: "victim@gmail.com" }).select("+password");
      expect(updated.isEmailVerified).toBe(true);
      expect(updated.authProvider).toBe("google");
      expect(updated.fullName).toBe("Real Victim");
      expect(updated.googleId).toBe("google-sub-victim");
      // Attacker's pre-planted password must no longer match
      expect(await comparePassword(attackerPassword, updated.password)).toBe(false);
      // Pending register OTPs must be purged
      expect(await Otp.countDocuments({ email: "victim@gmail.com", userType: "candidate", type: "register" })).toBe(0);
    });

    test("Employer handleGoogleCallback overwrites attacker password/companyName, sets authProvider=google, and clears register OTPs when account was unverified", async () => {
      const attackerPassword = "AttackerPassword123";
      await Employer.create({
        companyName: "Attacker Fake Corp",
        slug: "attacker-fake-corp",
        email: "ceo@victimcorp.vn",
        password: await hashPassword(attackerPassword),
        authProvider: "local",
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: false,
      });
      await issueOtp({ email: "ceo@victimcorp.vn", userType: "employer", type: "register" });

      authFlowHelpers.verifyAndFetchGoogleProfile.mockResolvedValueOnce({
        ok: true,
        profile: { sub: "google-sub-ceo", name: "Real CEO", picture: "https://example.com/logo.png" },
        cleanEmail: "ceo@victimcorp.vn",
        nextUrl: "/employer/company-profile",
      });

      const req = createMockReq();
      const res = createMockRes();
      await employerAuth.handleGoogleCallback(req, res);

      const updated = await Employer.findOne({ email: "ceo@victimcorp.vn" }).select("+password");
      expect(updated.isEmailVerified).toBe(true);
      expect(updated.authProvider).toBe("google");
      expect(updated.companyName).toBe("Công ty Real CEO");
      expect(updated.googleId).toBe("google-sub-ceo");
      expect(await comparePassword(attackerPassword, updated.password)).toBe(false);
      expect(await Otp.countDocuments({ email: "ceo@victimcorp.vn", userType: "employer", type: "register" })).toBe(0);
    });
  });

  describe("M4: Team-Member Addition & Revocation with 2+ HR Members + Bcrypt 72-byte Cap", () => {
    test("postAddTeamMember adds 2nd & 3rd member atomically and postRemoveTeamMember revokes cleanly without Mongoose unselected-password ValidationError", async () => {
      const employer = await Employer.create({
        companyName: "Team Corp",
        slug: "team-corp",
        email: "owner@teamcorp.vn",
        password: await hashPassword("OwnerPass123"),
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      // Add 1st member
      const req1 = createMockReq({
        user: employer,
        body: { fullName: "HR One", email: "hr1@teamcorp.vn", password: "HrPassword1", role: "recruiter" },
      });
      await employerOps.postAddTeamMember(req1, createMockRes());

      // Add 2nd member (previously crashed with ValidationError on 1st member's unselected password)
      const req2 = createMockReq({
        user: employer,
        body: { fullName: "HR Two", email: "hr2@teamcorp.vn", password: "HrPassword2", role: "recruiter" },
      });
      await employerOps.postAddTeamMember(req2, createMockRes());

      // Add 3rd member
      const req3 = createMockReq({
        user: employer,
        body: { fullName: "HR Three", email: "hr3@teamcorp.vn", password: "HrPassword3", role: "admin" },
      });
      await employerOps.postAddTeamMember(req3, createMockRes());

      let fresh = await Employer.findById(employer._id);
      expect(fresh.teamMembers).toHaveLength(3);

      // Remove 2nd member (previously crashed with ValidationError on remaining members' unselected passwords)
      const targetId = fresh.teamMembers[1]._id.toString();
      const removeReq = createMockReq({
        user: employer,
        params: { memberId: targetId },
      });
      const removeRes = createMockRes();
      await employerOps.postRemoveTeamMember(removeReq, removeRes);

      expect(removeRes.redirectedTo).toBe("/employer/team");
      fresh = await Employer.findById(employer._id);
      expect(fresh.teamMembers).toHaveLength(2);
      expect(fresh.teamMembers.map((m) => m.email)).toEqual(["hr1@teamcorp.vn", "hr3@teamcorp.vn"]);
    });

    test("postAddTeamMember rejects password > 72 characters", async () => {
      const employer = await Employer.create({
        companyName: "Cap Corp",
        slug: "cap-corp",
        email: "owner@capcorp.vn",
        password: await hashPassword("OwnerPass123"),
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      const req = createMockReq({
        user: employer,
        body: {
          fullName: "Long Pass HR",
          email: "longpass@capcorp.vn",
          password: `${"A".repeat(70)}123`,
          role: "recruiter",
        },
      });
      const res = createMockRes();
      await employerOps.postAddTeamMember(req, res);

      expect(res.redirectedTo).toBe("/employer/team");
      expect(req._flashes.some((f) => f.type === "error")).toBe(true);
      const fresh = await Employer.findById(employer._id);
      expect(fresh.teamMembers).toHaveLength(0);
    });
  });

  describe("M5: Admin 2FA Challenge Cookie Bound to tokenVersion", () => {
    test("postVerify2Fa and postResend2Fa reject stale challenge cookie after admin.tokenVersion increments", async () => {
      const admin = await Admin.create({
        fullName: "Super Admin",
        email: "super@vnitjobs.vn",
        password: await bcrypt.hash("AdminPass123", 12),
        role: ADMIN_ROLES.SUPERADMIN,
        status: ADMIN_STATUS.ACTIVE,
        tokenVersion: 1,
      });

      // Trigger 2FA login to obtain signed challenge cookie with tv=1
      const loginReq = createMockReq({
        body: { email: admin.email, password: "AdminPass123", require2fa: "1" },
      });
      const loginRes = createMockRes();
      await adminAuth.postLogin(loginReq, loginRes);

      const challengeCookie = loginRes.cookies.itj_admin_2fa_challenge?.val;
      expect(challengeCookie).toBeTruthy();
      const decoded = jwt.verify(challengeCookie, env.ADMIN_JWT_SECRET);
      expect(decoded.tv).toBe(1);

      // Simulate password change / logout / another login bumping tokenVersion
      await Admin.updateOne({ _id: admin._id }, { $inc: { tokenVersion: 1 } });

      // 1. postVerify2Fa with stale challenge must clear cookie & redirect to login
      const verifyReq = createMockReq({
        cookies: { itj_admin_2fa_challenge: challengeCookie },
        body: { otp: "123456" },
      });
      const verifyRes = createMockRes();
      await adminAuth.postVerify2Fa(verifyReq, verifyRes);

      expect(verifyRes.redirectedTo).toBe(`/${env.ADMIN_PATH || "admin"}/login`);
      expect(verifyRes.clearedCookies.some((c) => c.name === "itj_admin_2fa_challenge")).toBe(true);
      expect(verifyRes.cookies.itj_admin_token).toBeUndefined();

      // 2. postResend2Fa with stale challenge must also clear cookie & redirect to login
      const resendReq = createMockReq({
        cookies: { itj_admin_2fa_challenge: challengeCookie },
      });
      const resendRes = createMockRes();
      await adminAuth.postResend2Fa(resendReq, resendRes);

      expect(resendRes.redirectedTo).toBe(`/${env.ADMIN_PATH || "admin"}/login`);
      expect(resendRes.clearedCookies.some((c) => c.name === "itj_admin_2fa_challenge")).toBe(true);
    });
  });

  describe("M6: authProvider Updated to 'local' After Password Reset + 72-char Cap", () => {
    test("passwordReset sets authProvider='local' and rejects > 72 char password", async () => {
      const candidate = await Candidate.create({
        fullName: "Google Candidate",
        email: "guser@gmail.com",
        password: await hashPassword("RandomOAuthPass123"),
        googleId: "g-id-1",
        authProvider: "google",
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      const crypto = require("crypto");
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      await Otp.create({
        email: candidate.email,
        userType: "candidate",
        type: "forgot_password",
        otpHash: "hashed",
        isVerified: true,
        resetToken: tokenHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });

      const signedCookieVal = JSON.stringify({
        email: candidate.email,
        userType: "candidate",
        token: rawToken,
      });

      // > 72 chars must be rejected with 400
      const longPwd = `${"P".repeat(71)}12`;
      const badReq = createMockReq({
        signedCookies: { itj_pwd_reset: signedCookieVal },
        body: { newPassword: longPwd, confirmPassword: longPwd },
      });
      const badRes = createMockRes();
      await passwordReset.postResetPassword("candidate")(badReq, badRes);
      expect(badRes.statusCode).toBe(400);

      // Valid password must succeed and switch authProvider to "local"
      const okReq = createMockReq({
        signedCookies: { itj_pwd_reset: signedCookieVal },
        body: { newPassword: "NewPassword123", confirmPassword: "NewPassword123" },
      });
      const okRes = createMockRes();
      await passwordReset.postResetPassword("candidate")(okReq, okRes);
      expect(okRes.redirectedTo).toBe("/candidate/login");

      const updated = await Candidate.findById(candidate._id);
      expect(updated.authProvider).toBe("local");
    });

    test("adminCandidate.postResetPassword and adminEmployer.postResetPassword set authProvider='local'", async () => {
      const admin = await Admin.create({
        fullName: "Ops Admin",
        email: "ops@vnitjobs.vn",
        password: await bcrypt.hash("AdminPass123", 12),
        role: ADMIN_ROLES.SUPERADMIN,
        status: ADMIN_STATUS.ACTIVE,
      });

      const cand = await Candidate.create({
        fullName: "Google Cand",
        email: "gcand@gmail.com",
        password: await hashPassword("RandomOAuth123"),
        googleId: "g-cand-2",
        authProvider: "google",
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      const emp = await Employer.create({
        companyName: "Google Emp",
        slug: "google-emp",
        email: "gemp@gmail.com",
        password: await hashPassword("RandomOAuth123"),
        googleId: "g-emp-2",
        authProvider: "google",
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: true,
      });

      await adminCandidate.postResetPassword(
        createMockReq({ admin, params: { id: cand._id.toString() } }),
        createMockRes()
      );
      await adminEmployer.postResetPassword(
        createMockReq({ admin, params: { id: emp._id.toString() } }),
        createMockRes()
      );

      const updatedCand = await Candidate.findById(cand._id);
      const updatedEmp = await Employer.findById(emp._id);
      expect(updatedCand.authProvider).toBe("local");
      expect(updatedEmp.authProvider).toBe("local");
    });
  });

  describe("M7: Atomic Candidate Application Withdrawal (TOCTOU)", () => {
    test("rejects invalid ObjectId, refuses non-PENDING without deleting CV, and atomically deletes PENDING", async () => {
      const cand = await Candidate.create({
        fullName: "Applicant",
        email: "app@gmail.com",
        password: await hashPassword("Pass12345"),
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
      });
      const emp = await Employer.create({
        companyName: "Hiring Corp",
        slug: "hiring-corp",
        email: "hr@hiring.vn",
        password: await hashPassword("Pass12345"),
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: true,
      });
      const job = await Job.create({
        employerId: emp._id,
        title: "Backend Engineer",
        slug: "backend-engineer",
        description: "Desc",
        requirements: "Req",
        city: "ha-noi",
        position: "junior",
        workingForm: "office",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
      });

      // 1. Invalid ObjectId
      const badReq = createMockReq({ user: cand, params: { id: "not-an-objectid" } });
      const badRes = createMockRes();
      await candidateApp.postWithdrawApplication(badReq, badRes);
      expect(badRes.redirectedTo).toBe("/candidate/applied-jobs");
      expect(storageService.deleteCV).not.toHaveBeenCalled();

      // 2. Non-PENDING application must NOT be deleted and deleteCV must NOT be called
      const approvedApp = await Application.create({
        jobId: job._id,
        employerId: emp._id,
        candidateId: cand._id,
        fullName: cand.fullName,
        email: cand.email,
        phone: "0901234567",
        status: APPLICATION_STATUS.APPROVED,
        cv: { key: "cv-approved.pdf", originalName: "cv.pdf" },
      });

      const nonPendingReq = createMockReq({ user: cand, params: { id: approvedApp._id.toString() } });
      const nonPendingRes = createMockRes();
      await candidateApp.postWithdrawApplication(nonPendingReq, nonPendingRes);
      expect(nonPendingRes.redirectedTo).toBe("/candidate/applied-jobs");
      expect(nonPendingReq._flashes[0].msg).toContain("đã được nhà tuyển dụng xem xét");
      expect(await Application.findById(approvedApp._id)).not.toBeNull();
      expect(storageService.deleteCV).not.toHaveBeenCalled();

      // 3. PENDING application IS atomically deleted and deleteCV called once
      const job2 = await Job.create({
        employerId: emp._id,
        title: "Frontend Engineer",
        slug: "frontend-engineer",
        description: "Desc",
        requirements: "Req",
        city: "ha-noi",
        position: "junior",
        workingForm: "office",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
      });
      const pendingApp = await Application.create({
        jobId: job2._id,
        employerId: emp._id,
        candidateId: cand._id,
        fullName: cand.fullName,
        email: cand.email,
        phone: "0901234567",
        status: APPLICATION_STATUS.PENDING,
        cv: { key: "cv-pending.pdf", originalName: "cv.pdf" },
      });

      const okReq = createMockReq({ user: cand, params: { id: pendingApp._id.toString() } });
      const okRes = createMockRes();
      await candidateApp.postWithdrawApplication(okReq, okRes);
      expect(okRes.redirectedTo).toBe("/candidate/applied-jobs");
      expect(await Application.findById(pendingApp._id)).toBeNull();
      expect(storageService.deleteCV).toHaveBeenCalledTimes(1);
      expect(storageService.deleteCV).toHaveBeenCalledWith("cv-pending.pdf");
    });
  });

  describe("L14: BANNED Check in postVerifyRegistration", () => {
    test("blocks BANNED candidate and employer from completing OTP verification and issuing auth cookie", async () => {
      await Candidate.create({
        fullName: "Banned Cand",
        email: "banned.cand@gmail.com",
        password: await hashPassword("Pass12345"),
        status: CANDIDATE_STATUS.BANNED,
        banReason: "Spam",
        isEmailVerified: false,
      });
      const { otpCode: candOtp } = await issueOtp({
        email: "banned.cand@gmail.com",
        userType: "candidate",
        type: "register",
      });

      const candReq = createMockReq({ body: { email: "banned.cand@gmail.com", otp: candOtp } });
      const candRes = createMockRes();
      await candidateAuth.postVerifyRegistration(candReq, candRes);

      expect(candRes.redirectedTo).toBe("/candidate/login");
      expect(candRes.cookies.itj_token).toBeUndefined();
      expect(candReq._flashes[0].msg).toContain("Spam");
      const candAfter = await Candidate.findOne({ email: "banned.cand@gmail.com" });
      expect(candAfter.isEmailVerified).toBe(false);

      await Employer.create({
        companyName: "Banned Corp",
        slug: "banned-corp",
        email: "banned.emp@corp.vn",
        password: await hashPassword("Pass12345"),
        status: EMPLOYER_STATUS.BANNED,
        banReason: "Fraud",
        isEmailVerified: false,
      });
      const { otpCode: empOtp } = await issueOtp({
        email: "banned.emp@corp.vn",
        userType: "employer",
        type: "register",
      });

      const empReq = createMockReq({ body: { email: "banned.emp@corp.vn", otp: empOtp } });
      const empRes = createMockRes();
      await employerAuth.postVerifyRegistration(empReq, empRes);

      expect(empRes.redirectedTo).toBe("/employer/login");
      expect(empRes.cookies.itj_token).toBeUndefined();
      expect(empReq._flashes[0].msg).toContain("Fraud");
      const empAfter = await Employer.findOne({ email: "banned.emp@corp.vn" });
      expect(empAfter.isEmailVerified).toBe(false);
    });
  });

  describe("L15: Audit Logging & ObjectId Guard on Admin Feedback Actions", () => {
    test("guards invalid ObjectIds and logs admin.feedback_update_status & admin.feedback_delete", async () => {
      const admin = await Admin.create({
        fullName: "Feedback Admin",
        email: "fbadmin@vnitjobs.vn",
        password: await bcrypt.hash("AdminPass123", 12),
        role: ADMIN_ROLES.SUPERADMIN,
        status: ADMIN_STATUS.ACTIVE,
      });

      // Invalid ObjectId should redirect cleanly without CastError
      const badRes = createMockRes();
      await adminFeedback.postUpdateStatus(
        createMockReq({ admin, params: { id: "bad-id" }, body: { status: "resolved" } }),
        badRes
      );
      expect(badRes.redirectedTo).toBe(`/${env.ADMIN_PATH || "admin"}/feedbacks`);

      const badDelRes = createMockRes();
      await adminFeedback.postDeleteFeedback(
        createMockReq({ admin, params: { id: "bad-id" } }),
        badDelRes
      );
      expect(badDelRes.redirectedTo).toBe(`/${env.ADMIN_PATH || "admin"}/feedbacks`);

      const fb = await Feedback.create({
        type: "bug",
        title: "Login bug",
        content: "Button misaligned",
        status: "new",
      });

      await adminFeedback.postUpdateStatus(
        createMockReq({
          admin,
          params: { id: fb._id.toString() },
          body: { status: "resolved", adminNote: "Fixed in v2" },
        }),
        createMockRes()
      );

      const updateLog = await AuditLog.findOne({ action: "admin.feedback_update_status" });
      expect(updateLog).not.toBeNull();
      expect(updateLog.targetType).toBe("Feedback");
      expect(String(updateLog.targetId)).toBe(fb._id.toString());

      await adminFeedback.postDeleteFeedback(
        createMockReq({ admin, params: { id: fb._id.toString() } }),
        createMockRes()
      );

      const deleteLog = await AuditLog.findOne({ action: "admin.feedback_delete" });
      expect(deleteLog).not.toBeNull();
      expect(deleteLog.targetType).toBe("Feedback");
      expect(String(deleteLog.targetId)).toBe(fb._id.toString());
    });
  });

  describe("L16: Admin Login Timing Equalization", () => {
    test("postLogin still invokes bcrypt.compare when admin email does not exist", async () => {
      const compareSpy = jest.spyOn(bcrypt, "compare");

      const req = createMockReq({
        body: { email: "nonexistent@vnitjobs.vn", password: "SomePassword123" },
      });
      const res = createMockRes();
      await adminAuth.postLogin(req, res);

      expect(res.statusCode).toBe(400);
      expect(compareSpy).toHaveBeenCalledTimes(1);
      expect(compareSpy.mock.calls[0][0]).toBe("SomePassword123");
      expect(typeof compareSpy.mock.calls[0][1]).toBe("string");
      expect(compareSpy.mock.calls[0][1].length).toBe(60);
      compareSpy.mockRestore();
    });
  });

  describe("L17: Pending Account Enumeration on postResendRegistrationOtp", () => {
    test("returns uniform neutral flash & verify-registration redirect for unknown, verified, and banned accounts without issuing OTP", async () => {
      await Candidate.create({
        fullName: "Verified Cand",
        email: "verified@gmail.com",
        password: await hashPassword("Pass12345"),
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
      });
      await Employer.create({
        companyName: "Banned Emp",
        slug: "banned-emp-l17",
        email: "banned@emp.vn",
        password: await hashPassword("Pass12345"),
        status: EMPLOYER_STATUS.BANNED,
        isEmailVerified: false,
      });

      for (const email of ["unknown@gmail.com", "verified@gmail.com"]) {
        const req = createMockReq({ body: { email } });
        const res = createMockRes();
        await candidateAuth.postResendRegistrationOtp(req, res);
        expect(res.redirectedTo).toBe(`/candidate/verify-registration?email=${encodeURIComponent(email)}`);
        expect(req._flashes[0].type).toBe("success");
        expect(req._flashes[0].msg).toContain("Nếu email này đang chờ xác thực");
      }

      for (const email of ["unknown@emp.vn", "banned@emp.vn"]) {
        const req = createMockReq({ body: { email } });
        const res = createMockRes();
        await employerAuth.postResendRegistrationOtp(req, res);
        expect(res.redirectedTo).toBe(`/employer/verify-registration?email=${encodeURIComponent(email)}`);
        expect(req._flashes[0].type).toBe("success");
        expect(req._flashes[0].msg).toContain("Nếu email này đang chờ xác thực");
      }

      expect(await Otp.countDocuments({})).toBe(0);
      expect(mailService.sendRegistrationOtpEmail).not.toHaveBeenCalled();
    });
  });

  describe("L18: postInviteCandidate Visibility Parity", () => {
    test("blocks inviting an active candidate whose itProfile.title is empty, and allows when itProfile.title is set", async () => {
      const emp = await Employer.create({
        companyName: "Alpha Tech",
        slug: "alpha-tech",
        email: "hr@alphatech.vn",
        password: await hashPassword("Pass12345"),
        status: EMPLOYER_STATUS.ACTIVE,
        isEmailVerified: true,
      });
      const job = await Job.create({
        employerId: emp._id,
        title: "Senior NodeJS",
        slug: "senior-nodejs",
        description: "Desc",
        requirements: "Req",
        city: "ha-noi",
        position: "senior",
        workingForm: "office",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
      });

      const incompleteCand = await Candidate.create({
        fullName: "Incomplete Profile",
        email: "incomplete@gmail.com",
        password: await hashPassword("Pass12345"),
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
        itProfile: { openToWork: true, title: "" },
      });

      const resBlocked = createMockRes();
      const reqBlocked = createMockReq({
        user: emp,
        params: { id: incompleteCand._id.toString() },
        body: { jobId: job._id.toString(), message: "Join us!" },
      });
      await employerTalent.postInviteCandidate(reqBlocked, resBlocked);

      expect(reqBlocked._flashes[0].type).toBe("error");
      expect(await Notification.countDocuments({ recipientId: incompleteCand._id })).toBe(0);

      // Now with a valid itProfile.title -> invite succeeds
      const visibleCand = await Candidate.create({
        fullName: "Visible Dev",
        email: "visible@gmail.com",
        password: await hashPassword("Pass12345"),
        status: CANDIDATE_STATUS.ACTIVE,
        isEmailVerified: true,
        itProfile: { openToWork: true, title: "Backend Developer" },
      });

      const resOk = createMockRes();
      const reqOk = createMockReq({
        user: emp,
        params: { id: visibleCand._id.toString() },
        body: { jobId: job._id.toString(), message: "Join us!" },
      });
      await employerTalent.postInviteCandidate(reqOk, resOk);

      expect(reqOk._flashes[0].type).toBe("success");
      expect(await Notification.countDocuments({ recipientId: visibleCand._id, type: "talent_invite" })).toBe(1);
    });
  });
});
