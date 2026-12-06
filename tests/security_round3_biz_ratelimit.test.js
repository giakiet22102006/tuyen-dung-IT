// tests/security_round3_biz_ratelimit.test.js
const express = require("express");
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("../src/services/mail.service", () => ({
  sendInterviewInvitationEmail: jest.fn().mockResolvedValue({ success: true }),
  sendRejectionEmail: jest.fn().mockResolvedValue({ success: true }),
  sendJobAlertEmail: jest.fn().mockResolvedValue({ success: true }),
  sendRegistrationOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendSecurityAlertEmail: jest.fn().mockResolvedValue({ success: true }),
  sendOtpEmail: jest.fn().mockResolvedValue({ success: true }),
  sendAdmin2faOtpEmail: jest.fn().mockResolvedValue({ success: true }),
}));

const mailService = require("../src/services/mail.service");
const {
  createRateLimiters,
  buildPrincipalRateLimitKey,
  candidateActionRateLimiter,
  pdfExportRateLimiter,
} = require("../src/middlewares/rateLimit.middleware");
const { uploadCvMiddleware } = require("../src/middlewares/upload.middleware");
const { hashPassword, signUserToken } = require("../src/services/auth.service");
const {
  Employer,
  Candidate,
  Job,
  Application,
  Review,
  Notification,
} = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
  APPLICATION_STATUS,
} = require("../src/config/constants");

const employerCvActions = require("../src/controllers/employer/employerCvActions.controller");
const employerTalent = require("../src/controllers/employer/employerTalent.controller");
const employerOps = require("../src/controllers/employer/employerOps.controller");
const candidateApplication = require("../src/controllers/candidate/candidateApplication.controller");
const clientCompany = require("../src/controllers/client/clientCompany.controller");
const clientRouter = require("../src/routes/client.route");
const employerRouter = require("../src/routes/employer.route");
const candidateRouter = require("../src/routes/candidate.route");
const app = require("../src/app");

let mongoServer;

function createMockRes() {
  const res = {
    statusCode: 200,
    redirectedTo: null,
    rendered: null,
    jsonPayload: null,
    headers: {},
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
    json(payload) {
      this.jsonPayload = payload;
      return this;
    },
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
      return this;
    },
    send: jest.fn().mockReturnThis(),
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
    headers: {},
    xhr: false,
    ip: "127.0.0.1",
    flash: jest.fn((type, msg) => flashes.push({ type, msg })),
    _flashes: flashes,
    ...overrides,
  };
}

let seq = 0;
function uniq(prefix) {
  seq += 1;
  return `${prefix}-${Date.now()}-${seq}`;
}

async function createEmployer(overrides = {}) {
  const id = uniq("emp");
  return Employer.create({
    companyName: `Tech Corp ${id}`,
    slug: id,
    email: `${id}@corp.vn`,
    password: await hashPassword("EmployerPass123"),
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    city: "ha-noi",
    ...overrides,
  });
}

async function createCandidate(overrides = {}) {
  const id = uniq("cand");
  return Candidate.create({
    fullName: `Dev Candidate ${id}`,
    email: `${id}@dev.vn`,
    password: await hashPassword("CandidatePass123"),
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    itProfile: {
      openToWork: true,
      title: "Senior Node.js Engineer",
      level: "senior",
      skills: ["Node.js", "MongoDB"],
    },
    ...overrides,
  });
}

async function createJob(employer, overrides = {}) {
  const id = uniq("job");
  return Job.create({
    employerId: employer._id,
    title: `Backend Engineer ${id}`,
    slug: id,
    position: "senior",
    workingForm: "office",
    city: "ha-noi",
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    ...overrides,
  });
}

async function createApplication(employer, job, candidate, overrides = {}) {
  return Application.create({
    jobId: job._id,
    employerId: employer._id,
    candidateId: candidate._id,
    fullName: candidate.fullName,
    email: candidate.email,
    phone: "0901234567",
    cv: { key: "mock-cv.pdf", originalName: "cv.pdf" },
    status: APPLICATION_STATUS.PENDING,
    hiddenByEmployer: false,
    hiddenByCandidate: false,
    ...overrides,
  });
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Employer.syncIndexes();
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await Promise.all([
    Employer.deleteMany({}),
    Candidate.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
    Review.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

describe("Round 3 Option A — Security Remediation (H1, H2, M1, M2, M8)", () => {
  // =========================================================================
  // H1: SSR Rate Limiting & Notification/Email Deduplication
  // =========================================================================
  describe("H1: SSR Rate Limiters & Route Wiring", () => {
    test("employerActionRateLimiter, candidateActionRateLimiter, pdfExportRateLimiter enforce limits with JSON 429 & SSR redirect", async () => {
      const limiters = createRateLimiters({
        enforceLimits: true,
        maxOverrides: {
          employerAction: 2,
          candidateAction: 2,
          pdfExport: 2,
        },
      });

      const miniApp = express();
      miniApp.use((req, _res, next) => {
        req.user = { _id: req.headers["x-test-user"] || "user-1" };
        req.flash = jest.fn();
        next();
      });

      miniApp.post("/emp-action", limiters.employerActionRateLimiter, (_req, res) =>
        res.status(200).json({ ok: true })
      );
      miniApp.post("/cand-action", limiters.candidateActionRateLimiter, (_req, res) =>
        res.status(200).json({ ok: true })
      );
      miniApp.get("/pdf-export", limiters.pdfExportRateLimiter, (_req, res) =>
        res.status(200).send("PDF")
      );

      // Employer action: 2 allowed, 3rd returns 429 JSON when Accept: application/json
      expect((await request(miniApp).post("/emp-action").set("Accept", "application/json")).status).toBe(200);
      expect((await request(miniApp).post("/emp-action").set("Accept", "application/json")).status).toBe(200);
      const empBlockedJson = await request(miniApp).post("/emp-action").set("Accept", "application/json");
      expect(empBlockedJson.status).toBe(429);
      expect(empBlockedJson.body.code).toBe("RATE_LIMITED");

      // Form POST redirects to safe fallback /employer/cvs
      const empBlockedForm = await request(miniApp).post("/emp-action").set("Accept", "text/html");
      expect(empBlockedForm.status).toBe(302);
      expect(empBlockedForm.headers.location).toBe("/employer/cvs");

      // Different authenticated principal gets its own bucket (keyed by req.user._id, never raw cookies)
      const otherUser = await request(miniApp)
        .post("/emp-action")
        .set("x-test-user", "user-2")
        .set("Accept", "application/json");
      expect(otherUser.status).toBe(200);

      // Candidate action: 2 allowed, 3rd returns 429 JSON / 302 to /
      expect((await request(miniApp).post("/cand-action").set("Accept", "application/json")).status).toBe(200);
      expect((await request(miniApp).post("/cand-action").set("Accept", "application/json")).status).toBe(200);
      expect((await request(miniApp).post("/cand-action").set("Accept", "application/json")).status).toBe(429);
      const candBlockedForm = await request(miniApp).post("/cand-action").set("Accept", "text/html");
      expect(candBlockedForm.status).toBe(302);
      expect(candBlockedForm.headers.location).toBe("/");

      // PDF export: 2 allowed, 3rd returns 429 JSON / 302 to /
      expect((await request(miniApp).get("/pdf-export").set("Accept", "application/json")).status).toBe(200);
      expect((await request(miniApp).get("/pdf-export").set("Accept", "application/json")).status).toBe(200);
      expect((await request(miniApp).get("/pdf-export").set("Accept", "application/json")).status).toBe(429);
      const pdfBlockedForm = await request(miniApp).get("/pdf-export").set("Accept", "text/html");
      expect(pdfBlockedForm.status).toBe(302);
      expect(pdfBlockedForm.headers.location).toBe("/");
    });

    test("buildPrincipalRateLimitKey ignores raw cookies and keys only on IP + authenticated req.user._id", () => {
      const k1 = buildPrincipalRateLimitKey("emp_action", {
        ip: "203.0.113.10",
        cookies: { itj_token: "fake-cookie-A" },
        user: { _id: "65f000000000000000000001" },
      });
      const k2 = buildPrincipalRateLimitKey("emp_action", {
        ip: "203.0.113.10",
        cookies: { itj_token: "rotated-fake-cookie-B" },
        user: { _id: "65f000000000000000000001" },
      });
      expect(k1).toBe(k2);
      expect(k1).not.toContain("fake-cookie");
    });

    test("POST /jobs/:slug/apply mounts candidateActionRateLimiter BEFORE uploadCvMiddleware", () => {
      const applyLayer = clientRouter.stack.find(
        (layer) => layer.route && layer.route.path === "/jobs/:slug/apply" && layer.route.methods.post
      );
      expect(applyLayer).toBeTruthy();
      const rateLimitIdx = applyLayer.route.stack.findIndex((s) => s.handle === candidateActionRateLimiter);
      const uploadIdx = applyLayer.route.stack.findIndex((s) => s.handle === uploadCvMiddleware);
      expect(rateLimitIdx).toBeGreaterThan(-1);
      expect(uploadIdx).toBeGreaterThan(rateLimitIdx);
    });

    test("PDF export routes mount pdfExportRateLimiter on candidate and employer routers", () => {
      const candPdfLayer = candidateRouter.stack.find(
        (l) => l.route && l.route.path === "/it-profile/pdf" && l.route.methods.get
      );
      const empPdfLayer = employerRouter.stack.find(
        (l) => l.route && l.route.path === "/candidates/:id/pdf" && l.route.methods.get
      );
      expect(candPdfLayer.route.stack.some((s) => s.handle === pdfExportRateLimiter)).toBe(true);
      expect(empPdfLayer.route.stack.some((s) => s.handle === pdfExportRateLimiter)).toBe(true);
    });
  });

  describe("H1: Email & Notification Flood Deduplication", () => {
    test("postCvStatus skips duplicate rejection email when status is already REJECTED", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, { status: APPLICATION_STATUS.PENDING });

      // 1st rejection: sends email
      const req1 = createMockReq({
        user: emp,
        params: { id: appDoc._id.toString() },
        body: { status: APPLICATION_STATUS.REJECTED, rejectionReason: "Chưa phù hợp", sendEmail: "true" },
      });
      await employerCvActions.postCvStatus(req1, createMockRes());
      expect(mailService.sendRejectionEmail).toHaveBeenCalledTimes(1);

      // 2nd rejection (already rejected): updates note/reason but skips sending email again
      const req2 = createMockReq({
        user: emp,
        params: { id: appDoc._id.toString() },
        body: { status: APPLICATION_STATUS.REJECTED, rejectionReason: "Cập nhật lý do", sendEmail: "true" },
      });
      await employerCvActions.postCvStatus(req2, createMockRes());
      expect(mailService.sendRejectionEmail).toHaveBeenCalledTimes(1);
    });

    test("postScheduleInterview enforces 60s resend cooldown without sending duplicate SMTP email", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, { status: APPLICATION_STATUS.PENDING });
      const nextYear = new Date().getUTCFullYear() + 1;

      const req1 = createMockReq({
        user: emp,
        params: { id: appDoc._id.toString() },
        body: {
          scheduledDate: `${nextYear}-06-15`,
          scheduledTime: "10:00",
          durationMinutes: "60",
          locationType: "online",
          emailSubject: "Mời phỏng vấn",
          emailContent: "Mời bạn tham gia vòng 1.",
        },
      });
      await employerCvActions.postScheduleInterview(req1, createMockRes());
      expect(mailService.sendInterviewInvitationEmail).toHaveBeenCalledTimes(1);

      const req2 = createMockReq({
        user: emp,
        params: { id: appDoc._id.toString() },
        body: {
          scheduledDate: `${nextYear}-06-16`,
          scheduledTime: "11:00",
          durationMinutes: "60",
          locationType: "online",
          emailSubject: "Mời phỏng vấn lại",
          emailContent: "Spam email",
        },
      });
      const res2 = createMockRes();
      await employerCvActions.postScheduleInterview(req2, res2);
      expect(mailService.sendInterviewInvitationEmail).toHaveBeenCalledTimes(1);
      expect(req2._flashes.some((f) => f.type === "error" && f.msg.includes("60 giây"))).toBe(true);
      expect(res2.redirectedTo).toBe(`/employer/cvs/${appDoc._id}`);
    });

    test("postInviteCandidate deduplicates talent_invite notifications for same candidate + job link within 24h", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);

      const req1 = createMockReq({
        user: emp,
        params: { id: cand._id.toString() },
        body: { jobId: job._id.toString(), message: "Mời bạn ứng tuyển!" },
      });
      await employerTalent.postInviteCandidate(req1, createMockRes());
      expect(await Notification.countDocuments({ recipientId: cand._id, type: "talent_invite" })).toBe(1);

      const req2 = createMockReq({
        user: emp,
        params: { id: cand._id.toString() },
        body: { jobId: job._id.toString(), message: "Mời lại lần 2!" },
      });
      await employerTalent.postInviteCandidate(req2, createMockRes());
      expect(await Notification.countDocuments({ recipientId: cand._id, type: "talent_invite" })).toBe(1);
      expect(req2._flashes.some((f) => f.type === "error" && f.msg.includes("24 giờ"))).toBe(true);
    });

    test("postRespondInterview skips duplicate interview_response notification for identical response within 60s", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, {
        status: APPLICATION_STATUS.INTERVIEWING,
        interviewSchedule: {
          scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          durationMinutes: 60,
          locationType: "online",
          status: "pending",
        },
      });

      const req1 = createMockReq({
        user: cand,
        params: { id: appDoc._id.toString() },
        body: { responseStatus: "confirmed", note: "Em xác nhận" },
      });
      await candidateApplication.postRespondInterview(req1, createMockRes());
      await new Promise((r) => setTimeout(r, 80));
      expect(await Notification.countDocuments({ recipientId: emp._id, type: "interview_response" })).toBe(1);

      // Repeat same status within 60s -> no new notification
      const req2 = createMockReq({
        user: cand,
        params: { id: appDoc._id.toString() },
        body: { responseStatus: "confirmed", note: "Em xác nhận lại" },
      });
      await candidateApplication.postRespondInterview(req2, createMockRes());
      await new Promise((r) => setTimeout(r, 80));
      expect(await Notification.countDocuments({ recipientId: emp._id, type: "interview_response" })).toBe(1);

      // Change to a different status -> emits new notification
      const req3 = createMockReq({
        user: cand,
        params: { id: appDoc._id.toString() },
        body: { responseStatus: "rescheduled", note: "Xin dời sang chiều" },
      });
      await candidateApplication.postRespondInterview(req3, createMockRes());
      await new Promise((r) => setTimeout(r, 80));
      expect(await Notification.countDocuments({ recipientId: emp._id, type: "interview_response" })).toBe(2);
    });
  });

  // =========================================================================
  // H2: TOCTOU Race Condition in postAddTeamMember
  // =========================================================================
  describe("H2: Sparse Unique teamMembers.email Index & Atomic Cap Guard", () => {
    test("multiple Employers with empty teamMembers: [] save cleanly, while duplicate teamMembers.email across two Employers throws E11000", async () => {
      const emp1 = await createEmployer({ teamMembers: [] });
      const emp2 = await createEmployer({ teamMembers: [] });
      expect(emp1._id).toBeTruthy();
      expect(emp2._id).toBeTruthy();

      const pwHash = await hashPassword("MemberPass123");
      await Employer.updateOne(
        { _id: emp1._id },
        { $push: { teamMembers: { fullName: "HR Shared", email: "shared-hr@corp.vn", password: pwHash } } }
      );

      let dupErr = null;
      try {
        await Employer.updateOne(
          { _id: emp2._id },
          { $push: { teamMembers: { fullName: "HR Shared 2", email: "shared-hr@corp.vn", password: pwHash } } }
        );
      } catch (err) {
        dupErr = err;
      }
      expect(dupErr).toBeTruthy();
      expect(dupErr.code).toBe(11000);
    });

    test("postAddTeamMember enforces atomic 50-member cap and handles E11000 cleanly", async () => {
      const pwHash = await hashPassword("MemberPass123");
      const fiftyMembers = Array.from({ length: 50 }, (_, idx) => ({
        fullName: `HR ${idx + 1}`,
        email: `hr-${idx + 1}@cap50.vn`,
        password: pwHash,
        role: "recruiter",
      }));
      const emp = await createEmployer({ teamMembers: fiftyMembers });

      const reqCap = createMockReq({
        user: emp,
        body: { fullName: "HR 51", email: "hr-51@cap50.vn", password: "Password123", role: "recruiter" },
      });
      const resCap = createMockRes();
      await employerOps.postAddTeamMember(reqCap, resCap);
      expect(resCap.redirectedTo).toBe("/employer/team");
      expect(reqCap._flashes.some((f) => f.type === "error" && f.msg.includes("50"))).toBe(true);
      const reloaded = await Employer.findById(emp._id).lean();
      expect(reloaded.teamMembers).toHaveLength(50);

      // Simulate concurrent E11000 race during updateOne
      const empRace = await createEmployer();
      const updateSpy = jest
        .spyOn(Employer, "updateOne")
        .mockRejectedValueOnce(Object.assign(new Error("E11000 duplicate key"), { code: 11000 }));
      try {
        const reqRace = createMockReq({
          user: empRace,
          body: { fullName: "Race HR", email: "race-hr@corp.vn", password: "Password123", role: "recruiter" },
        });
        const resRace = createMockRes();
        await employerOps.postAddTeamMember(reqRace, resRace);
        expect(resRace.redirectedTo).toBe("/employer/team");
        expect(reqRace._flashes.some((f) => f.type === "error")).toBe(true);
      } finally {
        updateSpy.mockRestore();
      }
    });
  });

  // =========================================================================
  // M1: Pending Employer Access Control
  // =========================================================================
  describe("M1: Pending Employer Access Control", () => {
    test("postCompanyReview rejects pending employer with flash error and does not create Review", async () => {
      const targetCompany = await createEmployer({ status: EMPLOYER_STATUS.ACTIVE });
      const pendingEmp = await createEmployer({ status: EMPLOYER_STATUS.PENDING });

      const req = createMockReq({
        user: pendingEmp,
        role: "employer",
        params: { slug: targetCompany.slug },
        body: { rating: 5, title: "Great company", pros: "Good", cons: "None" },
      });
      const res = createMockRes();
      await clientCompany.postCompanyReview(req, res);

      expect(res.redirectedTo).toBe(`/companies/${targetCompany.slug}#review-section`);
      expect(
        req._flashes.some(
          (f) => f.type === "error" && f.msg === "Tài khoản doanh nghiệp đang chờ phê duyệt nên chưa thể gửi đánh giá."
        )
      ).toBe(true);
      expect(await Review.countDocuments({ employerId: targetCompany._id })).toBe(0);
    });

    test("pending employer is blocked by requireActiveEmployer on /employer/team, AI draft, and /api/ai/screen-cv", async () => {
      const pendingEmp = await createEmployer({ status: EMPLOYER_STATUS.PENDING });
      const token = signUserToken(pendingEmp, "employer");
      const cookie = `itj_token=${token}`;
      const fakeId = new mongoose.Types.ObjectId().toString();

      // GET /employer/team -> 302 redirect to /employer/jobs (requireActiveEmployer)
      const teamGet = await request(app).get("/employer/team").set("Cookie", cookie);
      expect(teamGet.status).toBe(302);
      expect(teamGet.headers.location).toBe("/employer/jobs");

      // POST /employer/cvs/:id/ai-draft-invite -> 403 JSON (requireActiveEmployer runs before CSRF)
      const draftInvite = await request(app)
        .post(`/employer/cvs/${fakeId}/ai-draft-invite`)
        .set("Cookie", cookie)
        .set("Accept", "application/json")
        .send({});
      expect(draftInvite.status).toBe(403);

      // POST /employer/cvs/:id/ai-draft-rejection -> 403 JSON
      const draftReject = await request(app)
        .post(`/employer/cvs/${fakeId}/ai-draft-rejection`)
        .set("Cookie", cookie)
        .set("Accept", "application/json")
        .send({});
      expect(draftReject.status).toBe(403);

      // POST /api/ai/screen-cv/:applicationId -> 403 JSON
      const screenCv = await request(app)
        .post(`/api/ai/screen-cv/${fakeId}`)
        .set("Cookie", cookie)
        .set("Accept", "application/json")
        .send({});
      expect(screenCv.status).toBe(403);
    });
  });

  // =========================================================================
  // M2: ATS State Machine & Terminal-State Guards
  // =========================================================================
  describe("M2: ATS State Machine & Terminal-State Guards", () => {
    test("postCvStatus strictly blocks transitions OUT of terminal hired (400 JSON & flash+redirect)", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, { status: APPLICATION_STATUS.HIRED });

      // AJAX JSON request -> 400
      const reqJson = createMockReq({
        user: emp,
        xhr: true,
        headers: { accept: "application/json" },
        params: { id: appDoc._id.toString() },
        body: { status: APPLICATION_STATUS.REJECTED },
      });
      const resJson = createMockRes();
      await employerCvActions.postCvStatus(reqJson, resJson);
      expect(resJson.statusCode).toBe(400);
      expect(resJson.jsonPayload.success).toBe(false);

      // Form POST -> flash error + 302 redirect
      const reqForm = createMockReq({
        user: emp,
        params: { id: appDoc._id.toString() },
        body: { status: APPLICATION_STATUS.PENDING },
      });
      const resForm = createMockRes();
      await employerCvActions.postCvStatus(reqForm, resForm);
      expect(resForm.redirectedTo).toBe(`/employer/cvs/${appDoc._id}`);
      expect(reqForm._flashes.some((f) => f.type === "error")).toBe(true);

      const unchanged = await Application.findById(appDoc._id).lean();
      expect(unchanged.status).toBe(APPLICATION_STATUS.HIRED);
    });

    test("postScheduleInterview blocks hired and rejected applications without sending SMTP email", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();

      for (const terminalStatus of [APPLICATION_STATUS.HIRED, APPLICATION_STATUS.REJECTED]) {
        const job = await createJob(emp);
        const appDoc = await createApplication(emp, job, cand, { status: terminalStatus });

        const nextYear = new Date().getUTCFullYear() + 1;
        const reqSched = createMockReq({
          user: emp,
          params: { id: appDoc._id.toString() },
          body: {
            scheduledDate: `${nextYear}-06-15`,
            scheduledTime: "10:00",
            locationType: "online",
            emailSubject: "Mời PV",
            emailContent: "Nội dung mời phỏng vấn",
          },
        });
        const resSched = createMockRes();
        await employerCvActions.postScheduleInterview(reqSched, resSched);
        expect(resSched.redirectedTo).toBe(`/employer/cvs/${appDoc._id}`);
        expect(reqSched._flashes.some((f) => f.type === "error")).toBe(true);
        expect(mailService.sendInterviewInvitationEmail).not.toHaveBeenCalled();

        const reloaded = await Application.findById(appDoc._id).lean();
        expect(reloaded.status).toBe(terminalStatus);
      }
    });

    test("postRespondInterview requires hiddenByEmployer: false AND status: interviewing", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job1 = await createJob(emp);
      const job2 = await createJob(emp);

      const rejectedApp = await createApplication(emp, job1, cand, {
        status: APPLICATION_STATUS.REJECTED,
        interviewSchedule: {
          scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          status: "pending",
        },
      });
      const hiddenApp = await createApplication(emp, job2, cand, {
        status: APPLICATION_STATUS.INTERVIEWING,
        hiddenByEmployer: true,
        interviewSchedule: {
          scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          status: "pending",
        },
      });

      for (const blockedApp of [rejectedApp, hiddenApp]) {
        const req = createMockReq({
          user: cand,
          params: { id: blockedApp._id.toString() },
          body: { responseStatus: "confirmed", note: "Test" },
        });
        const res = createMockRes();
        await candidateApplication.postRespondInterview(req, res);
        expect(res.redirectedTo).toBe("/candidate/applied-jobs");
        expect(
          req._flashes.some(
            (f) => f.type === "error" && f.msg === "Hồ sơ hiện không ở vòng phỏng vấn hoặc lịch phỏng vấn không còn hiệu lực."
          )
        ).toBe(true);
      }
    });
  });

  // =========================================================================
  // M8: Bounded Queries & internalNotes Cap
  // =========================================================================
  describe("M8: Bounded Queries & Atomic internalNotes Cap", () => {
    test("postAddInternalNote enforces atomic cap of 100 entries and distinguishes 400 cap vs 404 not found", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const hundredNotes = Array.from({ length: 100 }, (_, i) => ({
        author: emp.companyName,
        content: `Note #${i + 1}`,
        createdAt: new Date(),
      }));
      const appDoc = await createApplication(emp, job, cand, { internalNotes: hundredNotes });

      // 101st note via JSON -> 400 cap reached
      const reqCap = createMockReq({
        user: emp,
        xhr: true,
        headers: { accept: "application/json" },
        params: { id: appDoc._id.toString() },
        body: { content: "Note #101" },
      });
      const resCap = createMockRes();
      await employerCvActions.postAddInternalNote(reqCap, resCap);
      expect(resCap.statusCode).toBe(400);
      expect(resCap.jsonPayload.message).toBe("Hồ sơ đã đạt giới hạn tối đa 100 ghi chú nội bộ.");

      const reloaded = await Application.findById(appDoc._id).lean();
      expect(reloaded.internalNotes).toHaveLength(100);

      // Non-existent application -> 404
      const req404 = createMockReq({
        user: emp,
        xhr: true,
        headers: { accept: "application/json" },
        params: { id: new mongoose.Types.ObjectId().toString() },
        body: { content: "Note for missing app" },
      });
      const res404 = createMockRes();
      await employerCvActions.postAddInternalNote(req404, res404);
      expect(res404.statusCode).toBe(404);
    });

    test("renderCompanyDetails computes accurate aggregate rating stats while bounding reviews to 100", async () => {
      const company = await createEmployer({ status: EMPLOYER_STATUS.ACTIVE });
      const reviewDocs = [];
      for (let i = 0; i < 105; i++) {
        reviewDocs.push({
          employerId: company._id,
          authorRole: "candidate",
          authorName: `Reviewer ${i + 1}`,
          rating: i < 55 ? 5 : 4,
          title: `Review ${i + 1}`,
          pros: "Good culture",
          cons: "None",
          isApproved: true,
        });
      }
      await Review.insertMany(reviewDocs);

      const req = createMockReq({ params: { slug: company.slug } });
      const res = createMockRes();
      await clientCompany.renderCompanyDetails(req, res);

      expect(res.rendered).toBeTruthy();
      expect(res.rendered.data.reviews).toHaveLength(100);
      expect(res.rendered.data.totalReviews).toBe(105);
      expect(res.rendered.data.ratingCounts[5]).toBe(55);
      expect(res.rendered.data.ratingCounts[4]).toBe(50);
      expect(res.rendered.data.avgRating).toBe(((55 * 5 + 50 * 4) / 105).toFixed(1));
    });
  });
});
