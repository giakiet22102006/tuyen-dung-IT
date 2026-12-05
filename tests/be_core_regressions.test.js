// tests/be_core_regressions.test.js
jest.mock("../src/services/mail.service", () => {
  const actual = jest.requireActual("../src/services/mail.service");
  return {
    ...actual,
    sendRegistrationOtpEmail: jest.fn(actual.sendRegistrationOtpEmail),
  };
});

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");

const { Otp, Employer, Candidate, Job, CompanyFollow, SavedJob } = require("../src/models");
const { issueOtp, verifyOtp } = require("../src/services/otp.service");
const mailService = require("../src/services/mail.service");
const employerAuth = require("../src/controllers/employer/employerAuth.controller");
const adminDashboard = require("../src/controllers/admin/adminDashboard.controller");
const followController = require("../src/controllers/candidate/candidateCompanyFollow.controller");
const savedJobController = require("../src/controllers/candidate/candidateSavedJob.controller");
const { EMPLOYER_STATUS, CANDIDATE_STATUS, JOB_MODERATION, WORKING_FORMS } = require("../src/config/constants");

jest.setTimeout(35000);

let mongoServer;

function createMockRes() {
  const res = {
    statusCode: 200,
    rendered: null,
    redirectedTo: null,
    jsonPayload: null,
    cookies: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    render(view, data) {
      this.rendered = { view, data };
      return this;
    },
    redirect(url) {
      this.redirectedTo = url;
      return this;
    },
    json(payload) {
      this.jsonPayload = payload;
      return this;
    },
    cookie(name, val, opts) {
      this.cookies[name] = { val, opts };
      return this;
    },
  };
  return res;
}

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
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

describe("otp.service", () => {
  test("issueOtp generates 6-digit code, hashes it, and replaces only matching (email, userType, type)", async () => {
    await issueOtp({ email: "user@test.vn", userType: "candidate", type: "forgot_password" });
    const { otpCode, record } = await issueOtp({
      email: "User@Test.vn ",
      userType: "candidate",
      type: "register",
    });

    expect(otpCode).toMatch(/^\d{6}$/);
    expect(record.email).toBe("user@test.vn");
    expect(await bcrypt.compare(otpCode, record.otpHash)).toBe(true);

    const forgotCount = await Otp.countDocuments({ email: "user@test.vn", type: "forgot_password" });
    expect(forgotCount).toBe(1);
  });

  test("verifyOtp tracks attempts atomically and deletes record after maxAttempts", async () => {
    const { otpCode } = await issueOtp({
      email: "brute@test.vn",
      userType: "employer",
      type: "register",
    });

    const wrong = await verifyOtp({
      email: "brute@test.vn",
      otp: "000000",
      userType: "employer",
      type: "register",
      maxAttempts: 2,
    });
    expect(wrong).toEqual({ ok: false, reason: "mismatch", remaining: 1 });

    const secondWrong = await verifyOtp({
      email: "brute@test.vn",
      otp: "000000",
      userType: "employer",
      type: "register",
      maxAttempts: 2,
    });
    expect(secondWrong).toEqual({ ok: false, reason: "max_attempts", remaining: 0 });
    expect(await Otp.countDocuments({ email: "brute@test.vn" })).toBe(0);

    await issueOtp({ email: "ok@test.vn", userType: "employer", type: "register" });
    const latest = await Otp.findOne({ email: "ok@test.vn" });
    expect(latest).toBeTruthy();

    // Ensure valid code succeeds and consumes OTP
    const { otpCode: validCode } = await issueOtp({
      email: "ok@test.vn",
      userType: "employer",
      type: "register",
    });
    const okRes = await verifyOtp({
      email: "ok@test.vn",
      otp: validCode,
      userType: "employer",
      type: "register",
    });
    expect(okRes.ok).toBe(true);
    expect(await Otp.countDocuments({ email: "ok@test.vn" })).toBe(0);
    expect(otpCode).toMatch(/^\d{6}$/);
  });
});

describe("employerAuth regressions", () => {
  test("postSignup does NOT overwrite companyName or password on unverified existing account", async () => {
    const originalHash = await bcrypt.hash("OriginalPass123", 10);
    await Employer.create({
      companyName: "Original Company",
      slug: "original-company",
      email: "unverified@emp.vn",
      password: originalHash,
      status: EMPLOYER_STATUS.PENDING,
      isEmailVerified: false,
    });

    const req = {
      body: {
        companyName: "Hijacked Company",
        email: "unverified@emp.vn",
        password: "NewPassword123",
        confirmPassword: "NewPassword123",
      },
      query: {},
      flash: jest.fn(),
    };
    const res = createMockRes();

    await employerAuth.postSignup(req, res);

    expect(res.redirectedTo).toContain("/employer/verify-registration?email=unverified%40emp.vn");
    const emp = await Employer.findOne({ email: "unverified@emp.vn" }).select("+password");
    expect(emp.companyName).toBe("Original Company");
    expect(emp.password).toBe(originalHash);
  });

  test("postSignup rolls back Employer and Otp and returns 503 when SMTP fails", async () => {
    mailService.sendRegistrationOtpEmail.mockRejectedValueOnce(new Error("SMTP timeout"));

    const req = {
      body: {
        companyName: "SMTP Fail Corp",
        email: "smtpfail@emp.vn",
        password: "Password123",
        confirmPassword: "Password123",
      },
      query: {},
      flash: jest.fn(),
    };
    const res = createMockRes();

    await employerAuth.postSignup(req, res);

    expect(res.statusCode).toBe(503);
    expect(res.rendered.view).toBe("pages/employer-signup");
    expect(res.rendered.data.errors.general).toBeTruthy();
    expect(await Employer.countDocuments({ email: "smtpfail@emp.vn" })).toBe(0);
    expect(await Otp.countDocuments({ email: "smtpfail@emp.vn" })).toBe(0);
  });

  test("postResendRegistrationOtp ignores soft-deleted employer", async () => {
    await Employer.create({
      companyName: "Deleted Corp",
      slug: "deleted-corp",
      email: "deleted@emp.vn",
      password: "Password123",
      status: EMPLOYER_STATUS.PENDING,
      isEmailVerified: false,
      deletedAt: new Date(),
    });

    const req = {
      body: { email: "deleted@emp.vn" },
      query: {},
      flash: jest.fn(),
    };
    const res = createMockRes();

    await employerAuth.postResendRegistrationOtp(req, res);

    expect(res.redirectedTo).toBe("/employer/verify-registration?email=deleted%40emp.vn");
    expect(await Otp.countDocuments({ email: "deleted@emp.vn" })).toBe(0);
  });
});

describe("adminDashboard +07:00 date alignment", () => {
  test("matches MongoDB $dateToString timezone +07:00 across UTC midnight boundary", async () => {
    // 2026-12-01T18:30:00.000Z === 2026-12-02 01:30:00 +07:00
    const createdAtUtc = new Date("2026-12-01T18:30:00.000Z");
    const nowUtc = new Date("2026-12-01T19:00:00.000Z").getTime();
    jest.spyOn(Date, "now").mockReturnValue(nowUtc);

    await Candidate.create({
      fullName: "VN Timezone Candidate",
      email: "vntz@cand.vn",
      password: "Password123",
      status: CANDIDATE_STATUS.ACTIVE,
      isEmailVerified: true,
      createdAt: createdAtUtc,
      updatedAt: createdAtUtc,
    });

    const res = createMockRes();
    await adminDashboard.renderDashboard({}, res);

    expect(res.rendered.view).toBe("admin/dashboard");
    const { chartData } = res.rendered.data;
    expect(chartData.labels[chartData.labels.length - 1]).toBe("2/12");
    expect(chartData.todayCandidates).toBe(1);
    expect(chartData.candidates[chartData.candidates.length - 1]).toBe(1);
  });
});

describe("Follow & SavedJob E11000 idempotency", () => {
  test("postToggleFollowCompany handles E11000 idempotently", async () => {
    const candidate = await Candidate.create({
      fullName: "Follow Candidate",
      email: "follow@cand.vn",
      password: "Password123",
      status: CANDIDATE_STATUS.ACTIVE,
      isEmailVerified: true,
    });
    const employer = await Employer.create({
      companyName: "Follow Corp",
      slug: "follow-corp",
      email: "follow@emp.vn",
      password: "Password123",
      status: EMPLOYER_STATUS.ACTIVE,
      isEmailVerified: true,
    });

    const dupErr = Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    jest.spyOn(CompanyFollow, "create").mockRejectedValueOnce(dupErr);

    const req = { params: { id: employer._id.toString() }, user: { _id: candidate._id } };
    const res = createMockRes();

    await followController.postToggleFollowCompany(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.jsonPayload.success).toBe(true);
    expect(res.jsonPayload.followed).toBe(true);
  });

  test("toggleSaveJob handles E11000 idempotently", async () => {
    const candidate = await Candidate.create({
      fullName: "Save Candidate",
      email: "save@cand.vn",
      password: "Password123",
      status: CANDIDATE_STATUS.ACTIVE,
      isEmailVerified: true,
    });
    const employer = await Employer.create({
      companyName: "Save Corp",
      slug: "save-corp",
      email: "save@emp.vn",
      password: "Password123",
      status: EMPLOYER_STATUS.ACTIVE,
      isEmailVerified: true,
    });
    const job = await Job.create({
      title: "Backend Node.js",
      slug: "backend-nodejs",
      employerId: employer._id,
      position: "junior",
      workingForm: WORKING_FORMS[0].value,
      city: "ha-noi",
      moderation: JOB_MODERATION.VISIBLE,
      employerActive: true,
    });

    const dupErr = Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    jest.spyOn(SavedJob, "create").mockRejectedValueOnce(dupErr);

    const req = { params: { jobId: job._id.toString() }, user: { _id: candidate._id } };
    const res = createMockRes();

    await savedJobController.toggleSaveJob(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.jsonPayload.success).toBe(true);
    expect(res.jsonPayload.saved).toBe(true);
  });
});
