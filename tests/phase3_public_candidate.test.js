// tests/phase3_public_candidate.test.js
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const app = require("../src/app");
const { Candidate, Employer, Job, Application, Feedback } = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
} = require("../src/config/constants");
const { hashPassword } = require("../src/services/auth.service");
const { clearStatsCache } = require("../src/services/job.service");
const { ensureCVBuffer, deleteCV } = require("../src/services/storage.service");

let mongoServer;
const createdCvKeys = [];

jest.setTimeout(30000);

const validPdfBuffer = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  createdCvKeys.forEach((k) => deleteCV(k));
  await mongoose.connection.close();
  await mongoServer.stop();
});

beforeEach(async () => {
  clearStatsCache();
  await Candidate.deleteMany({});
  await Employer.deleteMany({});
  await Job.deleteMany({});
  await Application.deleteMany({});
  await Feedback.deleteMany({});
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
  const csrfMatch =
    res.text.match(/name="_csrf"\s+value="([^"]+)"/) ||
    res.text.match(/name="csrf-token"\s+content="([^"]+)"/);
  const csrfToken = csrfMatch ? csrfMatch[1] : "";
  return { cookies: merged, csrfToken, res };
}

async function createEmployer(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  return Employer.create({
    companyName: overrides.companyName || "TechViet Corp",
    slug: overrides.slug || `techviet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    email: overrides.email || `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.com`,
    password: passwordHash,
    city: overrides.city || "ha-noi",
    address: overrides.address || "Hà Nội",
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
  });
}

async function createAndLoginCandidate(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  const cand = await Candidate.create({
    fullName: overrides.fullName || "Trần Văn Candidate",
    email: overrides.email || `cand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.com`,
    password: passwordHash,
    phone: overrides.phone || "0912345678",
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    ...(overrides.itProfile ? { itProfile: overrides.itProfile } : {}),
  });

  const init = await getCsrfAndCookies("/candidate/login");
  const loginRes = await request(app)
    .post("/candidate/login")
    .set("Cookie", init.cookies)
    .type("form")
    .send({
      email: cand.email,
      password: "Password123",
      _csrf: init.csrfToken,
    });

  const authCookies = mergeCookies(init.cookies, loginRes.headers["set-cookie"] || []);
  return { candidate: cand, cookies: authCookies };
}

async function createJob(employerId, overrides = {}) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return Job.create({
    employerId,
    title: overrides.title || `Job ${suffix}`,
    slug: overrides.slug || `job-${suffix}`,
    salaryMin: overrides.salaryMin !== undefined ? overrides.salaryMin : 1500,
    salaryMax: overrides.salaryMax !== undefined ? overrides.salaryMax : 2500,
    position: overrides.position || "senior",
    workingForm: overrides.workingForm || "office",
    city: overrides.city || "ha-noi",
    skills: overrides.skills || [{ name: "NodeJS", slug: "nodejs" }],
    description: overrides.description || "Mô tả công việc IT chi tiết",
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
    isDraft: overrides.isDraft || false,
    deadline: overrides.deadline !== undefined ? overrides.deadline : null,
    viewsCount: overrides.viewsCount || 0,
    createdAt: overrides.createdAt || new Date(),
  });
}

describe("Phase 3: Public Search, Discovery & Candidate Experience", () => {
  describe("1. Search Salary Range, Sort & Deadline/Draft Filtering", () => {
    test("lọc đúng theo salaryRange và sắp xếp theo salary_desc, popular, newest", async () => {
      const emp = await createEmployer();

      const now = Date.now();
      await createJob(emp._id, {
        title: "Junior Under 1K",
        slug: "junior-under-1k",
        salaryMin: 500,
        salaryMax: 900,
        viewsCount: 10,
        createdAt: new Date(now - 30000),
      });
      await createJob(emp._id, {
        title: "Mid Range 1K5",
        slug: "mid-range-1k5",
        salaryMin: 1200,
        salaryMax: 1800,
        viewsCount: 500,
        createdAt: new Date(now - 20000),
      });
      await createJob(emp._id, {
        title: "Staff Over 3K",
        slug: "staff-over-3k",
        salaryMin: 3500,
        salaryMax: 5000,
        viewsCount: 100,
        createdAt: new Date(now - 10000),
      });
      await createJob(emp._id, {
        title: "Negotiable Role",
        slug: "negotiable-role",
        salaryMin: null,
        salaryMax: null,
        viewsCount: 5,
        createdAt: new Date(now - 5000),
      });

      // under_1000
      const resUnder = await request(app).get("/search?salaryRange=under_1000");
      expect(resUnder.status).toBe(200);
      expect(resUnder.text).toContain("Junior Under 1K");
      expect(resUnder.text).not.toContain("Staff Over 3K");
      expect(resUnder.text).not.toContain("Negotiable Role");

      // 1000_2000
      const resMid = await request(app).get("/search?salaryRange=1000_2000");
      expect(resMid.status).toBe(200);
      expect(resMid.text).toContain("Mid Range 1K5");
      expect(resMid.text).not.toContain("Junior Under 1K");
      expect(resMid.text).not.toContain("Staff Over 3K");

      // over_3000
      const resOver = await request(app).get("/search?salaryRange=over_3000");
      expect(resOver.status).toBe(200);
      expect(resOver.text).toContain("Staff Over 3K");
      expect(resOver.text).not.toContain("Mid Range 1K5");

      // negotiable
      const resNeg = await request(app).get("/search?salaryRange=negotiable");
      expect(resNeg.status).toBe(200);
      expect(resNeg.text).toContain("Negotiable Role");
      expect(resNeg.text).not.toContain("Staff Over 3K");

      // sort=salary_desc -> Staff Over 3K before Mid Range 1K5 before Junior Under 1K
      const resSalarySort = await request(app).get("/search?sort=salary_desc");
      expect(resSalarySort.status).toBe(200);
      expect(resSalarySort.text.indexOf("Staff Over 3K")).toBeLessThan(
        resSalarySort.text.indexOf("Mid Range 1K5")
      );
      expect(resSalarySort.text.indexOf("Mid Range 1K5")).toBeLessThan(
        resSalarySort.text.indexOf("Junior Under 1K")
      );

      // sort=popular -> Mid Range 1K5 (500 views) before Staff Over 3K (100 views)
      const resPopular = await request(app).get("/search?sort=popular");
      expect(resPopular.status).toBe(200);
      expect(resPopular.text.indexOf("Mid Range 1K5")).toBeLessThan(
        resPopular.text.indexOf("Staff Over 3K")
      );

      // sort=newest -> Negotiable Role (most recent) before Staff Over 3K
      const resNewest = await request(app).get("/search?sort=newest");
      expect(resNewest.status).toBe(200);
      expect(resNewest.text.indexOf("Negotiable Role")).toBeLessThan(
        resNewest.text.indexOf("Staff Over 3K")
      );
    });

    test("ẩn tin hết hạn & tin nháp khỏi /search; tin hết hạn vẫn xem được chi tiết nhưng bị chặn apply", async () => {
      const emp = await createEmployer();
      const { cookies } = await createAndLoginCandidate();

      const pastDeadline = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await createJob(emp._id, {
        title: "Active Future Job",
        slug: "active-future-job",
        deadline: futureDeadline,
      });
      await createJob(emp._id, {
        title: "Expired Past Job",
        slug: "expired-past-job",
        deadline: pastDeadline,
      });
      await createJob(emp._id, {
        title: "Hidden Draft Job",
        slug: "hidden-draft-job",
        isDraft: true,
      });

      // /search only shows Active Future Job
      const searchRes = await request(app).get("/search");
      expect(searchRes.status).toBe(200);
      expect(searchRes.text).toContain("Active Future Job");
      expect(searchRes.text).not.toContain("Expired Past Job");
      expect(searchRes.text).not.toContain("Hidden Draft Job");

      // Draft job returns 404 on /jobs/:slug
      const draftRes = await request(app).get("/jobs/hidden-draft-job");
      expect(draftRes.status).toBe(404);

      // Expired job still renders 200 with expired badge
      const expiredGet = await getCsrfAndCookies("/jobs/expired-past-job", cookies);
      expect(expiredGet.res.status).toBe(200);
      expect(expiredGet.res.text).toContain("Expired Past Job");
      expect(expiredGet.res.text).toContain("Đã hết hạn nộp hồ sơ");

      // Applying to expired job is blocked
      const applyRes = await request(app)
        .post("/jobs/expired-past-job/apply")
        .set("Cookie", expiredGet.cookies)
        .field("_csrf", expiredGet.csrfToken)
        .field("fullName", "Trần Văn Candidate")
        .field("email", "cand@test.com")
        .field("phone", "0912345678")
        .field("applyType", "file")
        .attach("cv", validPdfBuffer, { filename: "resume.pdf", contentType: "application/pdf" });

      expect(applyRes.status).toBe(302);
      expect(applyRes.headers.location).toBe("/jobs/expired-past-job");

      const appCount = await Application.countDocuments({});
      expect(appCount).toBe(0);
    });
  });

  describe("2. Report Job (POST /jobs/:slug/report)", () => {
    test("tạo bản ghi Feedback type='job_report' kèm targetJobId và chặn reason không hợp lệ", async () => {
      const emp = await createEmployer();
      const job = await createJob(emp._id, {
        title: "Suspicious High Pay Job",
        slug: "suspicious-job",
      });

      const page = await getCsrfAndCookies(`/jobs/${job.slug}`);
      expect(page.res.status).toBe(200);

      // Invalid reason -> 400
      const badRes = await request(app)
        .post(`/jobs/${job.slug}/report`)
        .set("Cookie", page.cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", page.csrfToken)
        .send({ reason: "not_a_real_reason", details: "test" });
      expect(badRes.status).toBe(400);
      expect(badRes.body.success).toBe(false);

      // Valid report -> 200 & Feedback saved
      const okRes = await request(app)
        .post(`/jobs/${job.slug}/report`)
        .set("Cookie", page.cookies)
        .set("Accept", "application/json")
        .set("x-csrf-token", page.csrfToken)
        .send({
          reason: "fake_salary",
          details: "Tin đăng ghi lương 5000$ nhưng phỏng vấn báo 500$",
        });
      expect(okRes.status).toBe(200);
      expect(okRes.body.success).toBe(true);

      const fb = await Feedback.findOne({ type: "job_report", targetJobId: job._id }).lean();
      expect(fb).toBeTruthy();
      expect(fb.type).toBe("job_report");
      expect(fb.targetJobId.toString()).toBe(job._id.toString());
      expect(fb.url).toBe(`/jobs/${job.slug}`);
      expect(fb.content).toContain("5000$");
    });
  });

  describe("3. Default CV (1-Click Apply) & Cover Letter", () => {
    test("upload CV mặc định -> apply bằng saved_cv + coverLetter (bản sao độc lập) -> xóa CV mặc định không hỏng CV đã nộp", async () => {
      const emp = await createEmployer();
      const job = await createJob(emp._id, {
        title: "Backend NodeJS Engineer",
        slug: "backend-nodejs-eng",
      });
      const { candidate, cookies } = await createAndLoginCandidate();

      // 1. Upload Default CV
      const profPage = await getCsrfAndCookies("/candidate/profile", cookies);
      expect(profPage.res.status).toBe(200);

      const uploadRes = await request(app)
        .post("/candidate/profile/default-cv")
        .set("Cookie", profPage.cookies)
        .field("_csrf", profPage.csrfToken)
        .attach("cv", validPdfBuffer, { filename: "My_Default_CV.pdf", contentType: "application/pdf" });

      expect(uploadRes.status).toBe(302);
      expect(uploadRes.headers.location).toBe("/candidate/profile");

      const updatedCand = await Candidate.findById(candidate._id).lean();
      expect(updatedCand.defaultCv).toBeTruthy();
      expect(updatedCand.defaultCv.key).toMatch(/^cv-.*\.pdf$/);
      expect(updatedCand.defaultCv.originalName).toBe("My_Default_CV.pdf");
      const defaultCvKey = updatedCand.defaultCv.key;
      createdCvKeys.push(defaultCvKey);

      // 2. Preview Default CV PDF
      const pdfRes = await request(app)
        .get("/candidate/profile/default-cv/pdf")
        .set("Cookie", cookies);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers["content-type"]).toContain("application/pdf");

      // 3. Apply using saved_cv + coverLetter
      const jobPage = await getCsrfAndCookies(`/jobs/${job.slug}`, cookies);
      expect(jobPage.res.status).toBe(200);
      expect(jobPage.res.text).toContain('value="saved_cv"');
      expect(jobPage.res.text).toContain('name="coverLetter"');

      const coverText = "Tôi có 4 năm kinh nghiệm Node.js & MongoDB, rất mong được đóng góp cho team.";
      const applyRes = await request(app)
        .post(`/jobs/${job.slug}/apply`)
        .set("Cookie", jobPage.cookies)
        .field("_csrf", jobPage.csrfToken)
        .field("fullName", candidate.fullName)
        .field("email", candidate.email)
        .field("phone", "0912345678")
        .field("applyType", "saved_cv")
        .field("coverLetter", coverText);

      expect(applyRes.status).toBe(302);
      expect(applyRes.headers.location).toBe(`/jobs/${job.slug}`);

      const createdApp = await Application.findOne({ jobId: job._id, candidateId: candidate._id }).lean();
      expect(createdApp).toBeTruthy();
      expect(createdApp.coverLetter).toBe(coverText);
      expect(createdApp.cv.key).toMatch(/^cv-.*\.pdf$/);
      expect(createdApp.cv.key).not.toBe(defaultCvKey);
      createdCvKeys.push(createdApp.cv.key);

      // 4. Delete Default CV
      const delPage = await getCsrfAndCookies("/candidate/profile", cookies);
      const delRes = await request(app)
        .post("/candidate/profile/default-cv/delete")
        .set("Cookie", delPage.cookies)
        .type("form")
        .send({ _csrf: delPage.csrfToken });

      expect(delRes.status).toBe(302);
      expect(delRes.headers.location).toBe("/candidate/profile");

      const afterDeleteCand = await Candidate.findById(candidate._id).lean();
      expect(afterDeleteCand.defaultCv.key).toBe("");

      // 5. Submitted application CV is still intact!
      const appPdfBuf = await ensureCVBuffer(createdApp.cv.key);
      expect(appPdfBuf).toBeTruthy();
      expect(appPdfBuf.toString("latin1")).toContain("%PDF-1.4");
    });
  });

  describe("4. Similar Jobs & Recommended Jobs", () => {
    test("hiển thị Việc làm tương tự trên /jobs/:slug (loại trừ chính nó, tin nháp và tin hết hạn)", async () => {
      const emp = await createEmployer();
      const mainJob = await createJob(emp._id, {
        title: "Main ReactJS Job",
        slug: "main-reactjs-job",
        city: "ho-chi-minh",
        skills: [{ name: "ReactJS", slug: "reactjs" }],
      });
      await createJob(emp._id, {
        title: "Similar ReactJS Active Job",
        slug: "similar-reactjs-active",
        city: "ha-noi",
        skills: [{ name: "ReactJS", slug: "reactjs" }],
      });
      await createJob(emp._id, {
        title: "Expired Similar Job",
        slug: "expired-similar-job",
        city: "ho-chi-minh",
        skills: [{ name: "ReactJS", slug: "reactjs" }],
        deadline: new Date(Date.now() - 86400000),
      });

      const res = await request(app).get(`/jobs/${mainJob.slug}`);
      expect(res.status).toBe(200);
      expect(res.text).toContain("Việc làm tương tự");
      expect(res.text).toContain("Similar ReactJS Active Job");
      expect(res.text).not.toContain("Expired Similar Job");
    });

    test("hiển thị Việc làm gợi ý dành riêng cho bạn trên / khi ứng viên có IT Profile, ẩn khi chưa có tín hiệu", async () => {
      const emp = await createEmployer();
      await createJob(emp._id, {
        title: "Golang Cloud Architect",
        slug: "golang-cloud-architect",
        city: "da-nang",
        position: "senior",
        skills: [{ name: "Golang", slug: "golang" }],
      });

      // Candidate WITHOUT IT Profile signals -> clean homepage
      const bareCand = await createAndLoginCandidate({ email: "bare@test.com" });
      const bareRes = await request(app).get("/").set("Cookie", bareCand.cookies);
      expect(bareRes.status).toBe(200);
      expect(bareRes.text).not.toContain("Việc làm gợi ý dành riêng cho bạn");

      // Candidate WITH IT Profile matching Golang -> shows Recommended Jobs
      const skilledCand = await createAndLoginCandidate({
        email: "skilled@test.com",
        itProfile: {
          title: "Senior Go Engineer",
          level: "senior",
          preferredCity: "da-nang",
          skills: ["Golang", "Docker"],
          updatedAt: new Date(),
        },
      });
      const skilledRes = await request(app).get("/").set("Cookie", skilledCand.cookies);
      expect(skilledRes.status).toBe(200);
      expect(skilledRes.text).toContain("Việc làm gợi ý dành riêng cho bạn");
      expect(skilledRes.text).toContain("Golang Cloud Architect");
    });
  });
});
