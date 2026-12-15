// tests/phase2_admin_cms.test.js
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const {
  Admin,
  Employer,
  Candidate,
  Job,
  Skill,
  Application,
  AuditLog,
  Feedback,
} = require("../src/models");
const {
  ADMIN_ROLES,
  ADMIN_STATUS,
  EMPLOYER_STATUS,
  JOB_MODERATION,
} = require("../src/config/constants");
const env = require("../src/config/env");

let mongoServer;
const adminPath = env.ADMIN_PATH || "admin";

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    Admin.deleteMany({}),
    Employer.deleteMany({}),
    Candidate.deleteMany({}),
    Job.deleteMany({}),
    Skill.deleteMany({}),
    Application.deleteMany({}),
    AuditLog.deleteMany({}),
    Feedback.deleteMany({}),
  ]);
});

describe("Phase 2: Admin CMS Gaps (Jobs, Skills, Job Report Feedbacks)", () => {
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

  async function createAndLoginAdmin() {
    const passwordHash = await bcrypt.hash("AdminPass123", 10);
    const admin = await Admin.create({
      fullName: "Phase2 Admin",
      email: "phase2@admin.vn",
      password: passwordHash,
      role: ADMIN_ROLES.SUPERADMIN,
      status: ADMIN_STATUS.ACTIVE,
    });

    const init = await getCsrfAndCookies(`/${adminPath}/login`);
    const loginRes = await request(app)
      .post(`/${adminPath}/login`)
      .set("Cookie", init.cookies)
      .type("form")
      .send({
        email: admin.email,
        password: "AdminPass123",
        _csrf: init.csrfToken,
      });

    const authCookies = mergeCookies(init.cookies, loginRes.headers["set-cookie"] || []);
    return { admin, cookies: authCookies };
  }

  async function createEmployer(overrides = {}) {
    const passwordHash = await bcrypt.hash("EmpPass123", 10);
    return Employer.create({
      companyName: "Acme Tech Corp",
      slug: `acme-tech-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      email: `hr-${Date.now()}-${Math.floor(Math.random() * 10000)}@acme.vn`,
      password: passwordHash,
      city: "ha-noi",
      status: EMPLOYER_STATUS.ACTIVE,
      isEmailVerified: true,
      ...overrides,
    });
  }

  async function createJob(employerId, overrides = {}) {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    return Job.create({
      employerId,
      title: `Senior NodeJS Engineer ${suffix}`,
      slug: `senior-nodejs-${suffix}`,
      salaryMin: 1500,
      salaryMax: 3000,
      position: "senior",
      workingForm: "office",
      city: "ha-noi",
      skills: [{ name: "NodeJS", slug: "nodejs" }],
      moderation: JOB_MODERATION.VISIBLE,
      employerActive: true,
      isDraft: false,
      ...overrides,
    });
  }

  describe("1. Centralized /admin/jobs & Bulk Actions", () => {
    test("GET /admin/jobs lists jobs with filters (moderation, expired, keyword, isDraft) and sidebar links", async () => {
      const { cookies } = await createAndLoginAdmin();
      const employer = await createEmployer({ companyName: "FPT Software" });
      const pastDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

      const visibleJob = await createJob(employer._id, {
        title: "Backend Golang Developer",
        moderation: JOB_MODERATION.VISIBLE,
        deadline: futureDate,
      });
      const hiddenJob = await createJob(employer._id, {
        title: "Hidden Scam Offer",
        moderation: JOB_MODERATION.HIDDEN,
        deadline: futureDate,
      });
      const expiredJob = await createJob(employer._id, {
        title: "Expired Legacy PHP Job",
        moderation: JOB_MODERATION.VISIBLE,
        deadline: pastDate,
      });
      const draftJob = await createJob(employer._id, {
        title: "Unpublished Draft Position",
        isDraft: true,
      });

      // Add an application and a job_report feedback to visibleJob
      const candidate = await Candidate.create({
        fullName: "Nguyen Van A",
        email: "a@cand.vn",
        password: await bcrypt.hash("CandPass123", 10),
      });
      await Application.create({
        jobId: visibleJob._id,
        employerId: employer._id,
        candidateId: candidate._id,
        fullName: "Nguyen Van A",
        email: "a@cand.vn",
        phone: "0901234567",
        cv: { key: "test-cv-key", originalName: "cv.pdf", size: 1024 },
      });
      await Feedback.create({
        type: "job_report",
        targetJobId: visibleJob._id,
        content: "Nghi vấn tin tuyển dụng sai mức lương",
        contactName: "Người dùng test",
      });

      // Default list renders all non-deleted jobs + sidebar links
      const listRes = await request(app).get(`/${adminPath}/jobs`).set("Cookie", cookies);
      expect(listRes.status).toBe(200);
      expect(listRes.text).toContain("Backend Golang Developer");
      expect(listRes.text).toContain("Hidden Scam Offer");
      expect(listRes.text).toContain("Expired Legacy PHP Job");
      expect(listRes.text).toContain("Unpublished Draft Position");
      expect(listRes.text).toContain(`/${adminPath}/jobs`);
      expect(listRes.text).toContain(`/${adminPath}/skills`);
      expect(listRes.text).toMatch(/admin-jobs\.js\?v=[^"'\s]+/);

      // Filter by moderation=hidden
      const hiddenRes = await request(app)
        .get(`/${adminPath}/jobs?moderation=hidden`)
        .set("Cookie", cookies);
      expect(hiddenRes.status).toBe(200);
      expect(hiddenRes.text).toContain(hiddenJob.title);
      expect(hiddenRes.text).not.toContain(visibleJob.title);

      // Filter by expired=1
      const expiredRes = await request(app)
        .get(`/${adminPath}/jobs?expired=1`)
        .set("Cookie", cookies);
      expect(expiredRes.status).toBe(200);
      expect(expiredRes.text).toContain(expiredJob.title);
      expect(expiredRes.text).not.toContain(visibleJob.title);

      // Filter by keyword
      const keywordRes = await request(app)
        .get(`/${adminPath}/jobs?keyword=Golang`)
        .set("Cookie", cookies);
      expect(keywordRes.status).toBe(200);
      expect(keywordRes.text).toContain(visibleJob.title);
      expect(keywordRes.text).not.toContain(hiddenJob.title);

      // Filter by isDraft=1
      const draftRes = await request(app)
        .get(`/${adminPath}/jobs?isDraft=1`)
        .set("Cookie", cookies);
      expect(draftRes.status).toBe(200);
      expect(draftRes.text).toContain(draftJob.title);
      expect(draftRes.text).not.toContain(visibleJob.title);
    });

    test("POST /admin/jobs/bulk supports hide, show, delete and writes AuditLog entries", async () => {
      const { cookies } = await createAndLoginAdmin();
      const employer = await createEmployer();
      const job1 = await createJob(employer._id, { title: "Bulk Job 1", moderation: JOB_MODERATION.VISIBLE });
      const job2 = await createJob(employer._id, { title: "Bulk Job 2", moderation: JOB_MODERATION.VISIBLE });

      const page = await getCsrfAndCookies(`/${adminPath}/jobs`, cookies);

      // 1. Bulk hide (comma-separated jobIds)
      const hideRes = await request(app)
        .post(`/${adminPath}/jobs/bulk`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({
          _csrf: page.csrfToken,
          action: "hide",
          jobIds: `${job1._id},${job2._id}`,
        });
      expect(hideRes.status).toBe(302);

      const afterHide = await Job.find({ _id: { $in: [job1._id, job2._id] } }).lean();
      expect(afterHide.every((j) => j.moderation === JOB_MODERATION.HIDDEN)).toBe(true);

      const hideLog = await AuditLog.findOne({ action: "job.bulkHide", targetType: "Job" }).lean();
      expect(hideLog).toBeTruthy();
      expect(hideLog.meta.modifiedCount).toBe(2);

      // 2. Bulk show (array jobIds)
      const showRes = await request(app)
        .post(`/${adminPath}/jobs/bulk`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({
          _csrf: page.csrfToken,
          action: "show",
          jobIds: [String(job1._id), String(job2._id)],
        });
      expect(showRes.status).toBe(302);

      const afterShow = await Job.find({ _id: { $in: [job1._id, job2._id] } }).lean();
      expect(afterShow.every((j) => j.moderation === JOB_MODERATION.VISIBLE)).toBe(true);

      const showLog = await AuditLog.findOne({ action: "job.bulkShow", targetType: "Job" }).lean();
      expect(showLog).toBeTruthy();

      // 3. Bulk delete (soft delete)
      const delRes = await request(app)
        .post(`/${adminPath}/jobs/bulk`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({
          _csrf: page.csrfToken,
          action: "delete",
          jobIds: String(job1._id),
        });
      expect(delRes.status).toBe(302);

      const deletedJob1 = await Job.findById(job1._id).lean();
      const untouchedJob2 = await Job.findById(job2._id).lean();
      expect(deletedJob1.deletedAt).not.toBeNull();
      expect(untouchedJob2.deletedAt).toBeNull();

      const delLog = await AuditLog.findOne({ action: "job.bulkDelete", targetType: "Job" }).lean();
      expect(delLog).toBeTruthy();
      expect(delLog.meta.modifiedCount).toBe(1);
    });
  });

  describe("2. Skill Taxonomy /admin/skills (CRUD + Merge Deduplication)", () => {
    test("Create, Rename (syncs Jobs), and Merge (deduplicates Jobs & deletes source Skill)", async () => {
      const { cookies } = await createAndLoginAdmin();
      const employer = await createEmployer();

      const page = await getCsrfAndCookies(`/${adminPath}/skills`, cookies);
      expect(page.res.status).toBe(200);

      // 1. Create two skills: "ReactJS" and "React"
      const create1 = await request(app)
        .post(`/${adminPath}/skills`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({ _csrf: page.csrfToken, name: "ReactJS" });
      expect(create1.status).toBe(302);

      const create2 = await request(app)
        .post(`/${adminPath}/skills`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({ _csrf: page.csrfToken, name: "React" });
      expect(create2.status).toBe(302);

      const reactJsSkill = await Skill.findOne({ slug: "reactjs" }).lean();
      const reactSkill = await Skill.findOne({ slug: "react" }).lean();
      expect(reactJsSkill).toBeTruthy();
      expect(reactSkill).toBeTruthy();

      // Create jobs:
      // jobWithBoth has BOTH React & ReactJS (tests deduplication!)
      // jobWithSourceOnly has ONLY ReactJS
      const jobWithBoth = await createJob(employer._id, {
        title: "Frontend Architect",
        skills: [
          { name: "React", slug: "react" },
          { name: "ReactJS", slug: "reactjs" },
          { name: "TypeScript", slug: "typescript" },
        ],
      });
      const jobWithSourceOnly = await createJob(employer._id, {
        title: "UI Engineer",
        skills: [{ name: "ReactJS", slug: "reactjs" }],
      });

      // 2. Rename "ReactJS" -> "React.js" (slug: "reactjs" -> "reactjs"? Let's rename to "React Lib" so slug changes!)
      const editRes = await request(app)
        .post(`/${adminPath}/skills/${reactJsSkill._id}/edit`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({ _csrf: page.csrfToken, name: "React Lib" });
      expect(editRes.status).toBe(302);

      const renamedSkill = await Skill.findById(reactJsSkill._id).lean();
      expect(renamedSkill.name).toBe("React Lib");
      expect(renamedSkill.slug).toBe("react-lib");

      const jobAfterRename = await Job.findById(jobWithSourceOnly._id).lean();
      expect(jobAfterRename.skills).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: "React Lib", slug: "react-lib" })])
      );

      // 3. Merge "React Lib" (source) -> "React" (target)
      const mergeRes = await request(app)
        .post(`/${adminPath}/skills/${reactJsSkill._id}/merge`)
        .set("Cookie", page.cookies)
        .type("form")
        .send({ _csrf: page.csrfToken, targetSkillId: String(reactSkill._id) });
      expect(mergeRes.status).toBe(302);

      // Source skill must be deleted
      const deletedSource = await Skill.findById(reactJsSkill._id).lean();
      expect(deletedSource).toBeNull();

      // Target skill still exists
      const remainingTarget = await Skill.findById(reactSkill._id).lean();
      expect(remainingTarget).toBeTruthy();

      // Job that had BOTH must NOT have duplicate "react" entries
      const mergedJobBoth = await Job.findById(jobWithBoth._id).lean();
      const reactEntries = mergedJobBoth.skills.filter((s) => s.slug === "react");
      expect(reactEntries).toHaveLength(1);
      expect(mergedJobBoth.skills.map((s) => s.slug)).toEqual(["react", "typescript"]);

      // Job that had ONLY source now has target
      const mergedJobOnly = await Job.findById(jobWithSourceOnly._id).lean();
      expect(mergedJobOnly.skills.map((s) => s.slug)).toEqual(["react"]);

      // Audit logs written
      const mergeLog = await AuditLog.findOne({ action: "skill.merge", targetType: "Skill" }).lean();
      expect(mergeLog).toBeTruthy();
      expect(mergeLog.meta.migratedJobsCount).toBe(2);
    });
  });

  describe("3. Feedback job_report Integration", () => {
    test("GET /admin/feedbacks?type=job_report renders populated job title, link, and quick-hide action", async () => {
      const { cookies } = await createAndLoginAdmin();
      const employer = await createEmployer();
      const reportedJob = await createJob(employer._id, {
        title: "Suspicious Crypto Job 5000 USD",
        slug: "suspicious-crypto-job-5000",
        moderation: JOB_MODERATION.VISIBLE,
      });

      await Feedback.create({
        type: "job_report",
        targetJobId: reportedJob._id,
        title: "Báo cáo tin lừa đảo",
        content: "Yêu cầu nộp phí phỏng vấn trước khi nhận việc.",
        contactName: "Ứng viên cảnh giác",
      });

      await Feedback.create({
        type: "bug",
        title: "Lỗi giao diện mobile",
        content: "Nút đăng nhập bị lệch.",
      });

      const res = await request(app)
        .get(`/${adminPath}/feedbacks?type=job_report`)
        .set("Cookie", cookies);

      expect(res.status).toBe(200);
      expect(res.text).toContain("🚩 Báo cáo tin tuyển dụng");
      expect(res.text).toContain("Suspicious Crypto Job 5000 USD");
      expect(res.text).toContain(`/jobs/${reportedJob.slug}`);
      expect(res.text).toContain(`/${adminPath}/jobs/${reportedJob._id}/moderation`);
      expect(res.text).toContain("Ẩn tin ngay");
      expect(res.text).not.toContain("Lỗi giao diện mobile");
    });
  });
});
