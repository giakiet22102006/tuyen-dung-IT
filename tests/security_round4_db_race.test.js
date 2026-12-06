// tests/security_round4_db_race.test.js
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

jest.mock("../src/services/audit.service", () => ({
  logAdminAction: jest.fn().mockResolvedValue(null),
}));

const mailService = require("../src/services/mail.service");
const {
  Employer,
  Candidate,
  Job,
  Application,
  JobAlert,
  Notification,
  Skill,
  CompanyFollow,
  Setting,
  Article,
} = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
  APPLICATION_STATUS,
} = require("../src/config/constants");

const employerJobController = require("../src/controllers/employer/employerJob.controller");
const employerTalentController = require("../src/controllers/employer/employerTalent.controller");
const employerCvActionsController = require("../src/controllers/employer/employerCvActions.controller");
const employerCvListController = require("../src/controllers/employer/employerCvList.controller");
const jobAlertController = require("../src/controllers/client/jobAlert.controller");
const candidateCompanyFollowController = require("../src/controllers/candidate/candidateCompanyFollow.controller");
const adminEmployerController = require("../src/controllers/admin/adminEmployer.controller");
const adminCandidateController = require("../src/controllers/admin/adminCandidate.controller");
const adminArticleController = require("../src/controllers/admin/adminArticle.controller");
const adminSettingController = require("../src/controllers/admin/adminSetting.controller");
const blogService = require("../src/services/blog.service");
const fuzzySearchService = require("../src/services/fuzzySearch.service");
const notificationService = require("../src/services/notification.service");

let mongoServer;
let counter = 0;

function uniq(prefix) {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}`;
}

function createMockRes() {
  const res = {
    statusCode: 200,
    redirectedTo: null,
    rendered: null,
    jsonPayload: null,
    sentBody: null,
    headers: {},
    locals: { adminPath: "admin" },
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
    send(body) {
      this.sentBody = body;
      return this;
    },
    end(body) {
      this.sentBody = body;
      return this;
    },
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
      return this;
    },
  };
  return res;
}

function createMockReq(overrides = {}) {
  const flashes = [];
  return {
    body: {},
    query: {},
    params: {},
    headers: {},
    xhr: false,
    ip: "127.0.0.1",
    flash(type, msg) {
      flashes.push({ type, msg });
    },
    _flashes: flashes,
    ...overrides,
  };
}

async function createEmployer(overrides = {}) {
  const slug = uniq("emp");
  return Employer.create({
    companyName: "FPT Software",
    slug,
    email: `${slug}@example.com`,
    password: "hashed-password-123",
    city: "ha-noi",
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    ...overrides,
  });
}

async function createCandidate(overrides = {}) {
  const tag = uniq("cand");
  return Candidate.create({
    fullName: `Candidate ${tag}`,
    email: `${tag}@example.com`,
    password: "hashed-password-123",
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    itProfile: {
      openToWork: true,
      title: "Senior NodeJS Developer",
      level: "senior",
      skills: ["NodeJS"],
      preferredCity: "ha-noi",
      ...(overrides.itProfile || {}),
    },
    ...overrides,
  });
}

async function createJob(employer, overrides = {}) {
  const slug = uniq("job");
  return Job.create({
    employerId: employer._id,
    title: "Backend Engineer",
    slug,
    salaryMin: 1500,
    salaryMax: 2500,
    position: "senior",
    workingForm: "office",
    description: "<p>Job description</p>",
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
    phone: "0912345678",
    cv: { key: `${uniq("cv")}.pdf`, originalName: "cv.pdf", size: 1024 },
    status: APPLICATION_STATUS.PENDING,
    ...overrides,
  });
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    Employer.syncIndexes(),
    Candidate.syncIndexes(),
    Job.syncIndexes(),
    Application.syncIndexes(),
    JobAlert.syncIndexes(),
    Notification.syncIndexes(),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  jest.clearAllMocks();
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
});

describe("Round 4 Security Remediation — M3, M4, M5, L6, L7", () => {
  describe("M3 — Talent Pool Privacy Bypass", () => {
    test("postCompanyProfile preserves deduplicated previousCompanyNames capped at 20", async () => {
      const emp = await createEmployer({ companyName: "Alpha Corp" });

      for (let i = 1; i <= 23; i++) {
        const req = createMockReq({
          user: emp,
          body: { companyName: `Renamed Corp ${i}`, city: "ha-noi" },
        });
        await employerJobController.postCompanyProfile(req, createMockRes());
      }

      // Duplicate rename with different casing should not add duplicate alias
      const reqSameCase = createMockReq({
        user: emp,
        body: { companyName: "renamed corp 23", city: "ha-noi" },
      });
      await employerJobController.postCompanyProfile(reqSameCase, createMockRes());

      const updated = await Employer.findById(emp._id).lean();
      expect(updated.companyName).toBe("renamed corp 23");
      expect(updated.previousCompanyNames.length).toBe(20);
      expect(updated.previousCompanyNames).toContain("Renamed Corp 22");
      expect(updated.previousCompanyNames).not.toContain("Alpha Corp");
    });

    test("isHiddenFromEmployer supports both single string and array of employer names", () => {
      expect(employerTalentController.isHiddenFromEmployer("FPT Software", "Công ty Cổ phần FPT")).toBe(true);
      expect(
        employerTalentController.isHiddenFromEmployer("FPT Software", ["Stealth LLC", "fpt-software-xyz", "Old FPT"])
      ).toBe(true);
      expect(
        employerTalentController.isHiddenFromEmployer("VNG", ["Stealth LLC", "Other Corp"])
      ).toBe(false);
    });

    test("renaming company does NOT bypass candidate hideFromCurrentCompany across list, profile, PDF & invite", async () => {
      const emp = await createEmployer({ companyName: "FPT Software", slug: "fpt-software-orig" });
      const hiddenCand = await createCandidate({
        itProfile: {
          openToWork: true,
          title: "Lead Engineer",
          hideFromCurrentCompany: "FPT",
        },
      });
      const visibleCand = await createCandidate({
        itProfile: {
          openToWork: true,
          title: "Lead Engineer",
          hideFromCurrentCompany: "VNG",
        },
      });
      const job = await createJob(emp);

      // Employer renames company to bypass privacy filter
      await employerJobController.postCompanyProfile(
        createMockReq({ user: emp, body: { companyName: "Stealth Ventures", city: "ha-noi" } }),
        createMockRes()
      );
      const renamedEmp = await Employer.findById(emp._id).lean();
      expect(renamedEmp.companyName).toBe("Stealth Ventures");
      expect(renamedEmp.previousCompanyNames).toContain("FPT Software");

      // 1. renderTalentPool must still exclude hiddenCand
      const poolRes = createMockRes();
      await employerTalentController.renderTalentPool(
        createMockReq({ user: renamedEmp }),
        poolRes
      );
      const renderedIds = poolRes.rendered.data.candidates.map((c) => String(c._id));
      expect(renderedIds).not.toContain(String(hiddenCand._id));
      expect(renderedIds).toContain(String(visibleCand._id));

      // 2. renderCandidateProfile must return 404 JSON
      const profileRes = createMockRes();
      await employerTalentController.renderCandidateProfile(
        createMockReq({
          user: renamedEmp,
          params: { id: hiddenCand._id.toString() },
          headers: { accept: "application/json" },
        }),
        profileRes
      );
      expect(profileRes.statusCode).toBe(404);

      // 3. streamCandidateProfilePdf must return 404
      const pdfRes = createMockRes();
      await employerTalentController.streamCandidateProfilePdf(
        createMockReq({
          user: renamedEmp,
          params: { id: hiddenCand._id.toString() },
        }),
        pdfRes
      );
      expect(pdfRes.statusCode).toBe(404);

      // 4. postInviteCandidate must refuse and create no notification
      const inviteReq = createMockReq({
        user: renamedEmp,
        params: { id: hiddenCand._id.toString() },
        body: { jobId: job._id.toString(), message: "Join us!" },
      });
      const inviteRes = createMockRes();
      await employerTalentController.postInviteCandidate(inviteReq, inviteRes);
      expect(await Notification.countDocuments({ recipientId: hiddenCand._id })).toBe(0);
    });

    test("renderTalentPool cursor scan hides candidate #501+ (no fail-open 500 limit)", async () => {
      const emp = await createEmployer({ companyName: "MegaCorp" });
      const docs = [];
      for (let i = 0; i < 515; i++) {
        docs.push({
          fullName: `Hidden Cand ${i}`,
          email: `hidden-${i}-${Date.now()}@example.com`,
          password: "hashed-password-123",
          status: CANDIDATE_STATUS.ACTIVE,
          isEmailVerified: true,
          itProfile: {
            openToWork: true,
            title: "Software Engineer",
            hideFromCurrentCompany: "MegaCorp",
          },
        });
      }
      await Candidate.insertMany(docs);

      const poolRes = createMockRes();
      await employerTalentController.renderTalentPool(
        createMockReq({ user: emp }),
        poolRes
      );
      expect(poolRes.rendered.data.candidates).toHaveLength(0);
      expect(poolRes.rendered.data.pagination.totalItems).toBe(0);
    });
  });

  describe("M4 — Job Alert Unique Index, Cap 10, Unauth Re-Activation & Uniform JSON", () => {
    test("concurrent subscribe requests for same criteria create 1 alert without 500 and omit alertId", async () => {
      const email = `${uniq("alert")}@example.com`;
      const makeReq = () =>
        createMockReq({
          headers: { accept: "application/json" },
          body: { email, keyword: "nodejs", city: "ha-noi", position: "senior" },
        });

      const resList = Array.from({ length: 5 }, () => createMockRes());
      await Promise.all(
        resList.map((res) => jobAlertController.postSubscribeJobAlert(makeReq(), res))
      );

      for (const res of resList) {
        expect(res.statusCode).toBe(200);
        expect(res.jsonPayload).toEqual({
          success: true,
          message: expect.any(String),
        });
        expect(res.jsonPayload.alertId).toBeUndefined();
      }
      expect(await JobAlert.countDocuments({ email })).toBe(1);
    });

    test("enforces MAX_ALERTS_PER_EMAIL = 10 and returns 429 on 11th distinct alert", async () => {
      const email = `${uniq("cap")}@example.com`;
      for (let i = 1; i <= 10; i++) {
        const res = createMockRes();
        await jobAlertController.postSubscribeJobAlert(
          createMockReq({
            headers: { accept: "application/json" },
            body: { email, keyword: `skill-${i}`, city: "ha-noi", position: "junior" },
          }),
          res
        );
        expect(res.statusCode).toBe(200);
      }

      const res11 = createMockRes();
      await jobAlertController.postSubscribeJobAlert(
        createMockReq({
          headers: { accept: "application/json" },
          body: { email, keyword: "skill-11", city: "ha-noi", position: "junior" },
        }),
        res11
      );
      expect(res11.statusCode).toBe(429);
      expect(res11.jsonPayload.success).toBe(false);
      expect(await JobAlert.countDocuments({ email })).toBe(10);
    });

    test("unauthenticated caller cannot reactivate unsubscribed alert; verified candidate owner can", async () => {
      const cand = await createCandidate();
      const alert = await JobAlert.create({
        email: cand.email,
        keyword: "react",
        city: "ho-chi-minh",
        position: "middle",
        candidateId: null,
        isActive: false,
      });

      // Unauthenticated caller attempts to reactivate
      const unauthRes = createMockRes();
      await jobAlertController.postSubscribeJobAlert(
        createMockReq({
          headers: { accept: "application/json" },
          body: { email: cand.email, keyword: "react", city: "ho-chi-minh", position: "middle" },
        }),
        unauthRes
      );
      expect(unauthRes.statusCode).toBe(409);
      expect(unauthRes.jsonPayload.code).toBe("LOGIN_REQUIRED_TO_REACTIVATE");
      expect(unauthRes.jsonPayload.alertId).toBeUndefined();

      let reloaded = await JobAlert.findById(alert._id).lean();
      expect(reloaded.isActive).toBe(false);

      // Authenticated verified candidate owner reactivates
      const authRes = createMockRes();
      await jobAlertController.postSubscribeJobAlert(
        createMockReq({
          user: cand,
          role: "candidate",
          headers: { accept: "application/json" },
          body: { email: cand.email, keyword: "react", city: "ho-chi-minh", position: "middle" },
        }),
        authRes
      );
      expect(authRes.statusCode).toBe(200);
      expect(authRes.jsonPayload.alertId).toBeUndefined();

      reloaded = await JobAlert.findById(alert._id).lean();
      expect(reloaded.isActive).toBe(true);
      expect(String(reloaded.candidateId)).toBe(String(cand._id));
    });
  });

  describe("M5 — Atomic TOCTOU Cooldowns & Dedupe", () => {
    test("postScheduleInterview concurrent calls from PENDING only send 1 SMTP email", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, { status: APPLICATION_STATUS.PENDING });
      const nextYear = new Date().getUTCFullYear() + 1;

      const reqs = Array.from({ length: 4 }, () =>
        createMockReq({
          user: emp,
          params: { id: appDoc._id.toString() },
          body: {
            scheduledDate: `${nextYear}-06-22`,
            scheduledTime: "09:30",
            durationMinutes: "45",
            locationType: "online",
            emailSubject: "Mời phỏng vấn",
            emailContent: "Chào bạn, mời phỏng vấn.",
          },
        })
      );
      await Promise.all(
        reqs.map((req) => employerCvActionsController.postScheduleInterview(req, createMockRes()))
      );

      expect(mailService.sendInterviewInvitationEmail).toHaveBeenCalledTimes(1);
    });

    test("postCvStatus concurrent REJECTED calls only send 1 rejection email", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, { status: APPLICATION_STATUS.PENDING });

      const reqs = Array.from({ length: 4 }, () =>
        createMockReq({
          user: emp,
          params: { id: appDoc._id.toString() },
          body: {
            status: APPLICATION_STATUS.REJECTED,
            rejectionReason: "Chưa phù hợp",
            sendEmail: "true",
          },
        })
      );
      await Promise.all(
        reqs.map((req) => employerCvActionsController.postCvStatus(req, createMockRes()))
      );

      expect(mailService.sendRejectionEmail).toHaveBeenCalledTimes(1);
    });

    test("postScheduleInterview concurrent calls enforce atomic 60s cooldown and send 1 email", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);
      const appDoc = await createApplication(emp, job, cand, { status: APPLICATION_STATUS.APPROVED });
      const nextYear = new Date().getUTCFullYear() + 1;

      const reqs = Array.from({ length: 4 }, () =>
        createMockReq({
          user: emp,
          params: { id: appDoc._id.toString() },
          body: {
            scheduledDate: `${nextYear}-06-20`,
            scheduledTime: "10:00",
            durationMinutes: "60",
            locationType: "online",
            meetingLink: "https://meet.google.com/test-room",
          },
        })
      );
      await Promise.all(
        reqs.map((req) => employerCvActionsController.postScheduleInterview(req, createMockRes()))
      );

      expect(mailService.sendInterviewInvitationEmail).toHaveBeenCalledTimes(1);
      const cooldownFlashes = reqs.filter((r) =>
        r._flashes.some((f) => f.type === "error" && f.msg.includes("60 giây"))
      );
      expect(cooldownFlashes.length).toBe(3);
    });

    test("postInviteCandidate concurrent calls deduplicate via sparse unique dedupeKey", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();
      const job = await createJob(emp);

      const reqs = Array.from({ length: 5 }, () =>
        createMockReq({
          user: emp,
          params: { id: cand._id.toString() },
          body: { jobId: job._id.toString(), message: "Mời bạn ứng tuyển!" },
        })
      );
      await Promise.all(
        reqs.map((req) => employerTalentController.postInviteCandidate(req, createMockRes()))
      );

      expect(await Notification.countDocuments({ recipientId: cand._id, type: "talent_invite" })).toBe(1);

      // Verify notifications without dedupeKey can still be created multiple times (sparse index)
      const n1 = await notificationService.createNotification({
        recipientId: cand._id,
        recipientType: "candidate",
        title: "Sys 1",
        message: "Msg 1",
      });
      const n2 = await notificationService.createNotification({
        recipientId: cand._id,
        recipientType: "candidate",
        title: "Sys 2",
        message: "Msg 2",
      });
      expect(n1).toBeTruthy();
      expect(n2).toBeTruthy();
    });
  });

  describe("L6 — Bounded .find() Queries", () => {
    test("employerCvList, candidateCompanyFollow, adminEmployer, adminCandidate, and fuzzySearch apply .limit()", async () => {
      const emp = await createEmployer();
      const cand = await createCandidate();

      const jobFindSpy = jest.spyOn(Job, "find");
      await employerCvListController.renderManageCv(createMockReq({ user: emp }), createMockRes());
      expect(jobFindSpy).toHaveBeenCalled();
      const cvListLimit = jobFindSpy.mock.results[0].value.getOptions().limit;
      expect(cvListLimit).toBe(200);
      jobFindSpy.mockRestore();

      const followFindSpy = jest.spyOn(CompanyFollow, "find");
      await candidateCompanyFollowController.renderFollowedCompanies(
        createMockReq({ user: cand }),
        createMockRes()
      );
      expect(followFindSpy.mock.results[0].value.getOptions().limit).toBe(200);
      followFindSpy.mockRestore();

      const adminEmpJobSpy = jest.spyOn(Job, "find");
      await adminEmployerController.renderDetail(
        createMockReq({ params: { id: emp._id.toString() } }),
        createMockRes()
      );
      expect(adminEmpJobSpy.mock.results[0].value.getOptions().limit).toBe(200);
      adminEmpJobSpy.mockRestore();

      const adminCandAppSpy = jest.spyOn(Application, "find");
      await adminCandidateController.renderDetail(
        createMockReq({ params: { id: cand._id.toString() } }),
        createMockRes()
      );
      expect(adminCandAppSpy.mock.results[0].value.getOptions().limit).toBe(200);
      adminCandAppSpy.mockRestore();

      fuzzySearchService.clearVocabCache();
      const skillFindSpy = jest.spyOn(Skill, "find");
      await fuzzySearchService.getVocabulary();
      expect(skillFindSpy.mock.results[0].value.getOptions().limit).toBe(500);
      skillFindSpy.mockRestore();
    });
  });

  describe("L7 — Non-String req.body Type Pollution & Field Length Guards", () => {
    test("postCompanyProfile handles object/array payloads without throwing and bounds lengths", async () => {
      const emp = await createEmployer();
      const req = createMockReq({
        user: emp,
        body: {
          companyName: "A".repeat(250),
          city: ["ha-noi"],
          address: { $ne: "" },
          googleMapsUrl: ["https://maps.google.com"],
          companyModel: { bad: true },
          companySize: ["100+"],
          workingTime: 12345,
          overtime: { ot: "no" },
          description: ["<script>alert(1)</script>"],
          phone: { $gt: "" },
        },
      });
      const res = createMockRes();
      await employerJobController.postCompanyProfile(req, res);
      expect(res.redirectedTo).toBe("/employer/company-profile");

      const updated = await Employer.findById(emp._id).lean();
      expect(updated.companyName.length).toBe(150);
      expect(updated.address).toBe("");
      expect(updated.phone).toBe("");
      expect(updated.companyModel).toBe("");
    });

    test("adminArticle postCreate & postEdit reject non-string title/summary/content without 500", async () => {
      const createReq = createMockReq({
        admin: { _id: new mongoose.Types.ObjectId(), email: "admin@test.com" },
        body: {
          title: { $ne: "" },
          summary: ["arr"],
          content: { bad: 1 },
          thumbnail: { bad: 2 },
        },
      });
      const createRes = createMockRes();
      await adminArticleController.postCreate(createReq, createRes);
      expect(createRes.redirectedTo).toBe("/admin/articles/create");
      expect(createReq._flashes.some((f) => f.type === "error")).toBe(true);

      const editReq = createMockReq({
        admin: { _id: new mongoose.Types.ObjectId(), email: "admin@test.com" },
        params: { id: new mongoose.Types.ObjectId().toString() },
        body: {
          title: ["not-a-string"],
          summary: "valid",
          content: "valid",
          thumbnail: ["bad"],
        },
      });
      const editRes = createMockRes();
      await adminArticleController.postEdit(editReq, editRes);
      expect(editRes.redirectedTo).toContain("/edit");
      expect(editReq._flashes.some((f) => f.type === "error")).toBe(true);
    });

    test("adminSetting postAboutSettings handles non-string payloads without throwing", async () => {
      const badTitleReq = createMockReq({
        admin: { _id: new mongoose.Types.ObjectId(), email: "admin@test.com" },
        body: { title: { $ne: "" } },
      });
      const badTitleRes = createMockRes();
      await adminSettingController.postAboutSettings(badTitleReq, badTitleRes);
      expect(badTitleRes.redirectedTo).toBe("/admin/settings/about");
      expect(badTitleReq._flashes.some((f) => f.type === "error")).toBe(true);

      const validTitleMixedReq = createMockReq({
        admin: { _id: new mongoose.Types.ObjectId(), email: "admin@test.com" },
        body: {
          title: "Về chúng tôi",
          subtitle: { $gt: "" },
          vision: ["array"],
          email: 12345,
          hotline: { bad: true },
        },
      });
      const validRes = createMockRes();
      await adminSettingController.postAboutSettings(validTitleMixedReq, validRes);
      expect(validRes.redirectedTo).toBe("/admin/settings/about");
      const saved = await Setting.findOne({ key: "system_settings" }).lean();
      expect(saved.about.title).toBe("Về chúng tôi");
      expect(saved.about.subtitle).toBe("");
      expect(saved.about.email).toBe("");
    });

    test("blogService createArticle & updateArticle guard non-string optional fields", async () => {
      const created = await blogService.createArticle({
        title: "Bài viết test an toàn",
        summary: "Tóm tắt bài viết",
        content: "<p>Nội dung bài viết</p>",
        thumbnail: { bad: true },
        tags: [123, { bad: 1 }, "nodejs", "security"],
        sourceName: { $ne: "" },
        sourceUrl: ["https://example.com"],
        originalAuthor: 999,
      });
      expect(created.title).toBe("Bài viết test an toàn");
      expect(created.sourceName).toBe("");
      expect(created.sourceUrl).toBe("");
      expect(created.originalAuthor).toBe("");
      expect(created.tags).toEqual(["nodejs", "security"]);

      const updated = await blogService.updateArticle(created._id, {
        title: { bad: 1 },
        summary: ["bad"],
        content: { bad: 2 },
        thumbnail: { bad: 3 },
        sourceName: ["bad"],
        sourceUrl: { bad: 4 },
        originalAuthor: { bad: 5 },
      });
      expect(updated.title).toBe("Bài viết test an toàn");
      expect(updated.sourceName).toBe("");
      expect(await Article.countDocuments({ _id: created._id })).toBe(1);
    });
  });
});
