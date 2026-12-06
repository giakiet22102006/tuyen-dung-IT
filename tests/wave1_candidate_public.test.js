// tests/wave1_candidate_public.test.js
const fs = require("fs");
const path = require("path");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const app = require("../src/app");
const {
  Candidate,
  Employer,
  Job,
  JobAlert,
  SavedJob,
  CompanyFollow,
  Article,
  Admin,
} = require("../src/models");
const {
  EMPLOYER_STATUS,
  CANDIDATE_STATUS,
  JOB_MODERATION,
  ADMIN_ROLES,
  ADMIN_STATUS,
} = require("../src/config/constants");
const { hashPassword } = require("../src/services/auth.service");
const jobAlertService = require("../src/services/jobAlert.service");
const mailService = require("../src/services/mail.service");
const { buildJobAlertDigestEmailHtml } = require("../src/services/mail/emailTemplates");
const salaryService = require("../src/services/salary.service");
const aiTools = require("../src/services/aiTools.service");
const blogService = require("../src/services/blog.service");
const env = require("../src/config/env");

let mongoServer;

jest.setTimeout(40000);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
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
    Job.deleteMany({}),
    JobAlert.deleteMany({}),
    SavedJob.deleteMany({}),
    CompanyFollow.deleteMany({}),
    Article.deleteMany({}),
    Admin.deleteMany({}),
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
  if (existingCookies.length) req.set("Cookie", existingCookies);
  const res = await req;
  const merged = mergeCookies(existingCookies, res.headers["set-cookie"] || []);
  const csrfMatch =
    res.text.match(/name="_csrf"\s+value="([^"]+)"/) ||
    res.text.match(/<meta[^>]+name="csrf-token"[^>]+content="([^"]+)"/);
  return { cookies: merged, csrfToken: csrfMatch ? csrfMatch[1] : "", res };
}

async function createAndLoginCandidate(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  const cand = await Candidate.create({
    fullName: overrides.fullName || "Nguyen Van Dev",
    email: overrides.email || "wave1.cand@test.com",
    password: passwordHash,
    phone: "0912345678",
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    ...overrides,
  });

  const init = await getCsrfAndCookies("/candidate/login");
  const loginRes = await request(app)
    .post("/candidate/login")
    .set("Cookie", init.cookies)
    .type("form")
    .send({ email: cand.email, password: "Password123", _csrf: init.csrfToken });
  const cookies = mergeCookies(init.cookies, loginRes.headers["set-cookie"] || []);
  return { candidate: cand, cookies };
}

async function createActiveEmployer(overrides = {}) {
  const passwordHash = await hashPassword("Password123");
  return Employer.create({
    companyName: overrides.companyName || "Wave1 Tech Corp",
    slug: overrides.slug || `wave1-tech-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    email: overrides.email || `hr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@wave1.test`,
    phone: overrides.phone || "028-9999-8888",
    password: passwordHash,
    city: overrides.city || "ho-chi-minh",
    address: overrides.address || "District 1, Ho Chi Minh City",
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    ...overrides,
  });
}

async function loginAdminUser() {
  const passwordHash = await hashPassword("AdminPass123!");
  const admin = await Admin.create({
    fullName: "Wave1 Admin",
    email: "wave1.admin@vn-itjobs.com",
    password: passwordHash,
    role: ADMIN_ROLES.SUPERADMIN,
    status: ADMIN_STATUS.ACTIVE,
  });

  const init = await getCsrfAndCookies("/admin/login");
  const loginRes = await request(app)
    .post("/admin/login")
    .set("Cookie", init.cookies)
    .type("form")
    .send({ email: admin.email, password: "AdminPass123!", _csrf: init.csrfToken });
  const cookies = mergeCookies(init.cookies, loginRes.headers["set-cookie"] || []);
  return { admin, cookies };
}

describe("Wave 1+2 Regression — Candidate, Public, Job Alerts, Salary, AI & SEO", () => {
  describe("1. Candidate IT Profile workExperience dates & Profile UX", () => {
    test("POST /candidate/it-profile preserves startDate/endDate/isCurrent and clears endDate when isCurrent=true", async () => {
      const { candidate, cookies } = await createAndLoginCandidate();
      const page = await getCsrfAndCookies("/candidate/it-profile", cookies);

      const workExperience = [
        {
          company: "FPT Software",
          position: "Backend Developer",
          startDate: "2022-01",
          endDate: "2024-06",
          isCurrent: false,
          description: "Built Node.js APIs",
        },
        {
          company: "VNG Corp",
          position: "Senior Engineer",
          startDate: "2024-07",
          endDate: "2026-01",
          isCurrent: true,
          description: "Leading payment services",
        },
      ];

      const res = await request(app)
        .post("/candidate/it-profile")
        .set("Cookie", page.cookies)
        .type("form")
        .send({
          _csrf: page.csrfToken,
          title: "Senior Backend Developer",
          level: "senior",
          yearsOfExperience: "5",
          skills: "NodeJS, MongoDB",
          workExperience: JSON.stringify(workExperience),
        });

      expect(res.status).toBe(302);
      const updated = await Candidate.findById(candidate._id).lean();
      expect(updated.itProfile.workExperience).toHaveLength(2);
      expect(updated.itProfile.workExperience[0]).toMatchObject({
        company: "FPT Software",
        position: "Backend Developer",
        startDate: "2022-01",
        endDate: "2024-06",
        isCurrent: false,
      });
      expect(updated.itProfile.workExperience[1]).toMatchObject({
        company: "VNG Corp",
        position: "Senior Engineer",
        startDate: "2024-07",
        endDate: "",
        isCurrent: true,
      });

      const pdfRes = await request(app)
        .get("/candidate/it-profile/pdf")
        .set("Cookie", cookies);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers["content-type"]).toContain("application/pdf");
      expect(pdfRes.body.slice(0, 5).toString("utf8")).toBe("%PDF-");
    });

    test("GET /candidate/profile includes data-confirm on delete default CV form", async () => {
      const { cookies } = await createAndLoginCandidate({
        defaultCv: {
          key: "cv-demo.pdf",
          originalName: "My_CV.pdf",
          size: 20480,
          uploadedAt: new Date(),
        },
      });
      const res = await request(app).get("/candidate/profile").set("Cookie", cookies);
      expect(res.status).toBe(200);
      expect(res.text).toContain('action="/candidate/profile/default-cv/delete"');
      expect(res.text).toContain('data-confirm="Bạn có chắc chắn muốn xóa CV PDF mặc định này không?"');
    });
  });

  describe("2. Job Alerts & Vercel Cron (P0 #2, P1 #10)", () => {
    test("notifyMatchingSubscribers only sends to frequency='instant' and never spams daily/weekly", async () => {
      const instantAlert = await JobAlert.create({
        email: "instant@test.com",
        keyword: "ReactJS",
        frequency: "instant",
        isActive: true,
      });
      const dailyAlert = await JobAlert.create({
        email: "daily@test.com",
        keyword: "ReactJS",
        frequency: "daily",
        isActive: true,
        lastSentAt: null,
      });
      const weeklyAlert = await JobAlert.create({
        email: "weekly@test.com",
        keyword: "ReactJS",
        frequency: "weekly",
        isActive: true,
        lastSentAt: null,
      });

      const sendSpy = jest.spyOn(mailService, "sendJobAlertEmail").mockResolvedValue({ success: true });

      await jobAlertService.notifyMatchingSubscribers(
        {
          title: "Senior ReactJS Engineer",
          slug: "senior-reactjs-eng",
          city: "ho-chi-minh",
          position: "senior",
          skills: [{ name: "ReactJS", slug: "reactjs" }],
        },
        { companyName: "Wave1 Tech" }
      );

      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy.mock.calls[0][0].toEmail).toBe("instant@test.com");

      const [reInstant, reDaily, reWeekly] = await Promise.all([
        JobAlert.findById(instantAlert._id),
        JobAlert.findById(dailyAlert._id),
        JobAlert.findById(weeklyAlert._id),
      ]);
      expect(reInstant.lastSentAt).not.toBeNull();
      expect(reDaily.lastSentAt).toBeNull();
      expect(reWeekly.lastSentAt).toBeNull();
    });

    test("runScheduledJobAlerts sends multi-job digest (excluding expired) and supports frequency='all'", async () => {
      const emp = await createActiveEmployer();
      const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const pastDeadline = new Date(Date.now() - 24 * 60 * 60 * 1000);

      await Job.create([
        {
          employerId: emp._id,
          title: "NodeJS Engineer #1",
          slug: "nodejs-eng-1",
          city: "ho-chi-minh",
          position: "senior",
          workingForm: "office",
          skills: [{ name: "NodeJS", slug: "nodejs" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: futureDeadline,
        },
        {
          employerId: emp._id,
          title: "NodeJS Engineer #2",
          slug: "nodejs-eng-2",
          city: "ho-chi-minh",
          position: "senior",
          workingForm: "remote",
          skills: [{ name: "NodeJS", slug: "nodejs" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: futureDeadline,
        },
        {
          employerId: emp._id,
          title: "NodeJS Expired Job",
          slug: "nodejs-expired",
          city: "ho-chi-minh",
          position: "senior",
          workingForm: "office",
          skills: [{ name: "NodeJS", slug: "nodejs" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: pastDeadline,
        },
      ]);

      await JobAlert.create([
        { email: "digest-daily@test.com", keyword: "NodeJS", frequency: "daily", isActive: true },
        { email: "digest-weekly@test.com", keyword: "NodeJS", frequency: "weekly", isActive: true },
      ]);

      const digestSpy = jest
        .spyOn(mailService, "sendJobAlertDigestEmail")
        .mockResolvedValue({ success: true });

      const summary = await jobAlertService.runScheduledJobAlerts("all");
      expect(summary.frequency).toBe("all");
      expect(summary.daily.emailsSent).toBe(1);
      expect(summary.weekly.emailsSent).toBe(1);
      expect(summary.emailsSent).toBe(2);
      expect(digestSpy).toHaveBeenCalledTimes(2);
      expect(digestSpy.mock.calls[0][0].jobs).toHaveLength(2);
      expect(digestSpy.mock.calls[0][0].jobs.some((j) => j.slug === "nodejs-expired")).toBe(false);

      // Verify digest HTML escapes untrusted input cleanly once
      const html = buildJobAlertDigestEmailHtml({
        jobs: [{ title: "<script>alert(1)</script> & Dev", companyName: "A & B", jobUrl: "https://example.com/j" }],
        frequency: "weekly",
        alert: { keyword: "<b>Node</b>" },
        unsubUrl: "https://example.com/unsub",
      });
      expect(html).not.toContain("<script>alert(1)</script>");
      expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; Dev");
      expect(html).not.toContain("&amp;amp;");
    });

    test("GET /api/cron/job-alerts?frequency=all succeeds with Bearer CRON_SECRET", async () => {
      const prevSecret = env.CRON_SECRET;
      env.CRON_SECRET = "wave1-cron-secret";
      try {
        const res = await request(app)
          .get("/api/cron/job-alerts?frequency=all")
          .set("Authorization", "Bearer wave1-cron-secret");
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.frequency).toBe("all");
        expect(res.body.daily).toBeDefined();
        expect(res.body.weekly).toBeDefined();
      } finally {
        env.CRON_SECRET = prevSecret;
      }
    });

    test("Guest re-subscribe to unsubscribed alert returns 409 LOGIN_REQUIRED_TO_REACTIVATE; verified owner reactivates", async () => {
      const alert = await JobAlert.create({
        email: "resub@test.com",
        keyword: "Golang",
        city: "ha-noi",
        position: "middle",
        frequency: "daily",
        isActive: false,
      });

      const guestInit = await getCsrfAndCookies("/search");
      const guestRes = await request(app)
        .post("/job-alerts")
        .set("Cookie", guestInit.cookies)
        .set("Accept", "application/json")
        .send({
          _csrf: guestInit.csrfToken,
          email: "resub@test.com",
          keyword: "Golang",
          city: "ha-noi",
          position: "middle",
        });

      expect(guestRes.status).toBe(409);
      expect(guestRes.body.success).toBe(false);
      expect(guestRes.body.code).toBe("LOGIN_REQUIRED_TO_REACTIVATE");
      expect((await JobAlert.findById(alert._id)).isActive).toBe(false);

      const { cookies } = await createAndLoginCandidate({ email: "resub@test.com" });
      const ownerInit = await getCsrfAndCookies("/search", cookies);
      const ownerRes = await request(app)
        .post("/job-alerts")
        .set("Cookie", ownerInit.cookies)
        .set("Accept", "application/json")
        .send({
          _csrf: ownerInit.csrfToken,
          email: "resub@test.com",
          keyword: "Golang",
          city: "ha-noi",
          position: "middle",
        });
      expect(ownerRes.status).toBe(200);
      expect(ownerRes.body.success).toBe(true);
      expect((await JobAlert.findById(alert._id)).isActive).toBe(true);
    });

    test("/search pre-fills selectedSkill in Job Alert keyword and /search + /salary expose frequency select", async () => {
      const searchRes = await request(app).get("/search?skill=reactjs&salaryRange=2000_3000&sort=salary_desc");
      expect(searchRes.status).toBe(200);
      expect(searchRes.text).toContain('name="keyword" value="reactjs"');
      expect(searchRes.text).toContain('name="frequency"');
      expect(searchRes.text).toContain('value="weekly"');
      expect(searchRes.text).toContain('name="salaryRange" value="2000_3000"');
      expect(searchRes.text).toContain('name="sort" value="salary_desc"');

      const salaryRes = await request(app).get("/salary?position=senior&city=da-nang&salary=45000000");
      expect(salaryRes.status).toBe(200);
      expect(salaryRes.text).toContain('name="frequency"');
      expect(salaryRes.text).toContain("city=da-nang&amp;salary=45000000");
    });
  });

  describe("3. Salary Benchmark (P1 #8) & Markdown Support (Wave 2)", () => {
    test("Tailwind, Rails, Blockchain, Mainframe, Email do NOT trigger 1.25x AI multiplier; AI/ML do", async () => {
      for (const nonAiSkill of ["Tailwind", "Rails", "Blockchain", "Mainframe", "Email"]) {
        const stats = await salaryService.getSalaryStats({ position: "junior", skill: nonAiSkill });
        expect(stats.multiplier).toBe(1.0);
        expect(stats.dataSource).toBe("market_benchmark");
      }

      const aiStats = await salaryService.getSalaryStats({ position: "junior", skill: "AI Engineer" });
      expect(aiStats.multiplier).toBe(1.25);

      const mlStats = await salaryService.getSalaryStats({ position: "junior", skill: "Machine Learning" });
      expect(mlStats.multiplier).toBe(1.25);
    });

    test("Excludes expired jobs and reflects DB salary stats when >= 3 matching active jobs exist", async () => {
      const emp = await createActiveEmployer();
      const future = new Date(Date.now() + 7 * 86400000);
      const past = new Date(Date.now() - 86400000);

      await Job.create([
        {
          employerId: emp._id,
          title: "Senior Rust #1",
          slug: "senior-rust-1",
          position: "senior",
          workingForm: "office",
          city: "ha-noi",
          salaryMin: 3000,
          salaryMax: 4000,
          skills: [{ name: "Rust", slug: "rust" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: future,
        },
        {
          employerId: emp._id,
          title: "Senior Rust #2",
          slug: "senior-rust-2",
          position: "senior",
          workingForm: "flexible",
          city: "ha-noi",
          salaryMin: 3500,
          salaryMax: 4500,
          skills: [{ name: "Rust", slug: "rust" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: future,
        },
        {
          employerId: emp._id,
          title: "Senior Rust #3",
          slug: "senior-rust-3",
          position: "senior",
          workingForm: "remote",
          city: "ha-noi",
          salaryMin: 4000,
          salaryMax: 5000,
          skills: [{ name: "Rust", slug: "rust" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: future,
        },
        {
          employerId: emp._id,
          title: "Senior Rust Expired",
          slug: "senior-rust-expired",
          position: "senior",
          workingForm: "office",
          city: "ha-noi",
          salaryMin: 9000,
          salaryMax: 12000,
          skills: [{ name: "Rust", slug: "rust" }],
          employerActive: true,
          moderation: JOB_MODERATION.VISIBLE,
          deadline: past,
        },
      ]);

      const stats = await salaryService.getSalaryStats({
        position: "senior",
        skill: "rust",
        city: "ha-noi",
      });
      expect(stats.dataSource).toBe("database");
      expect(stats.matchedJobCount).toBe(3);
      expect(stats.usdToVndRate).toBe(25500);
      expect(stats.sampleJobs.some((j) => j.slug === "senior-rust-expired")).toBe(false);
    });

    test("GET /salary with Accept: text/markdown returns Markdown report", async () => {
      const res = await request(app)
        .get("/salary?position=senior&skill=golang")
        .set("Accept", "text/markdown");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("text/markdown");
      expect(res.headers["vary"]).toContain("Accept");
      expect(res.text).toContain("# VN.ITJobs Salary Benchmarking");
      expect(res.text).toContain("Senior");
    });
  });

  describe("4. AI Chatbot Dedupe, Tools & Feedback Widget (P1 #9, P2)", () => {
    test("aiChat deduplicates trailing identical user turn before calling Gemini", async () => {
      let capturedContents = null;
      jest.isolateModules(() => {
        jest.doMock("../src/services/ai/aiClient", () => ({
          callGeminiWithTools: jest.fn(async ({ contents }) => {
            capturedContents = contents;
            return "Mocked reply";
          }),
        }));
      });

      let reply;
      await jest.isolateModulesAsync(async () => {
        jest.doMock("../src/services/ai/aiClient", () => ({
          callGeminiWithTools: jest.fn(async ({ contents }) => {
            capturedContents = contents;
            return "Mocked reply";
          }),
        }));
        const { chatWithSupportAssistant } = require("../src/services/ai/aiChat");
        reply = await chatWithSupportAssistant({
          message: "Tìm việc NodeJS",
          history: [
            { role: "assistant", text: "Xin chào" },
            { role: "user", text: "Tìm việc NodeJS" },
          ],
        });
      });

      expect(reply).toBe("Mocked reply");
      expect(capturedContents).toHaveLength(2);
      expect(capturedContents[0].role).toBe("model");
      expect(capturedContents[1].role).toBe("user");
    });

    test("aiTools.get_platform_info lists salaryRange & sort and search_jobs supports limit > 9", async () => {
      const emp = await createActiveEmployer();
      const jobs = Array.from({ length: 12 }, (_, idx) => ({
        employerId: emp._id,
        title: `Cloud DevOps Job ${idx + 1}`,
        slug: `cloud-devops-job-${idx + 1}`,
        position: "middle",
        workingForm: "office",
        city: "ha-noi",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
      }));
      await Job.create(jobs);

      const searchRes = await aiTools.executeTool("search_jobs", { limit: 15 });
      expect(searchRes.totalItems).toBe(12);
      expect(searchRes.jobs).toHaveLength(12);

      const info = await aiTools.executeTool("get_platform_info");
      expect(info.supportedSearchFilters.join(" ")).toContain("salaryRange");
      expect(info.supportedSearchFilters.join(" ")).toContain("sort");
      expect(info.unsupportedFilters).toBeUndefined();
    });

    test("feedback-widget.js snapshots compactHistory before appendHistory and updates rating placeholders", () => {
      const jsSrc = fs.readFileSync(
        path.join(__dirname, "../public/assets/js/feedback-widget.js"),
        "utf8"
      );
      const snapshotIdx = jsSrc.indexOf("const compactHistory = chatHistory.slice(-6)");
      const appendIdx = jsSrc.indexOf('appendHistory("user", text)');
      expect(snapshotIdx).toBeGreaterThan(-1);
      expect(appendIdx).toBeGreaterThan(snapshotIdx);
      expect(jsSrc).toContain("data-rating-placeholder");
    });
  });

  describe("5. Saved Jobs & Followed Companies Active Filter (P1 #15)", () => {
    test("toggleSaveJob blocks saving expired/draft jobs, allows unsaving existing expired bookmark, and followed-companies excludes draft/expired", async () => {
      const { candidate, cookies } = await createAndLoginCandidate();
      const emp = await createActiveEmployer({ companyName: "FollowFilter Co" });

      const activeJob = await Job.create({
        employerId: emp._id,
        title: "Active Job",
        slug: "active-job-save",
        position: "middle",
        workingForm: "office",
        city: "ho-chi-minh",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        deadline: new Date(Date.now() + 86400000),
      });
      const draftJob = await Job.create({
        employerId: emp._id,
        title: "Draft Job",
        slug: "draft-job-save",
        position: "middle",
        workingForm: "office",
        city: "ho-chi-minh",
        employerActive: true,
        isDraft: true,
        moderation: JOB_MODERATION.VISIBLE,
      });
      const expiredJob = await Job.create({
        employerId: emp._id,
        title: "Expired Job",
        slug: "expired-job-save",
        position: "middle",
        workingForm: "office",
        city: "ho-chi-minh",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        deadline: new Date(Date.now() - 86400000),
      });

      const page = await getCsrfAndCookies("/", cookies);

      const draftSaveRes = await request(app)
        .post(`/candidate/saved-jobs/${draftJob._id}/toggle`)
        .set("Cookie", page.cookies)
        .set("x-csrf-token", page.csrfToken);
      expect(draftSaveRes.status).toBe(404);

      const expiredSaveRes = await request(app)
        .post(`/candidate/saved-jobs/${expiredJob._id}/toggle`)
        .set("Cookie", page.cookies)
        .set("x-csrf-token", page.csrfToken);
      expect(expiredSaveRes.status).toBe(404);

      // Existing bookmark on a later-expired job can still be unsaved
      await SavedJob.create({ candidateId: candidate._id, jobId: expiredJob._id });
      const unsaveRes = await request(app)
        .post(`/candidate/saved-jobs/${expiredJob._id}/toggle`)
        .set("Cookie", page.cookies)
        .set("x-csrf-token", page.csrfToken);
      expect(unsaveRes.status).toBe(200);
      expect(unsaveRes.body.saved).toBe(false);

      // Followed companies counts only activeJob (1), not draftJob or expiredJob
      await CompanyFollow.create({ candidateId: candidate._id, employerId: emp._id });
      const followRes = await request(app)
        .get("/candidate/followed-companies")
        .set("Cookie", cookies);
      expect(followRes.status).toBe(200);
      expect(followRes.text).toContain("FollowFilter Co");
      expect(followRes.text).toContain("1 việc làm");
      expect(activeJob._id).toBeDefined();
    });
  });

  describe("6. Public UI, SEO, Blog Draft Preview & Header/Footer Cleanup", () => {
    test("GET /jobs/:slug awaits viewsCount increment and outputs Google Jobs JSON-LD JobPosting", async () => {
      const emp = await createActiveEmployer({ companyName: "SEO Tech Co", slug: "seo-tech-co" });
      const job = await Job.create({
        employerId: emp._id,
        title: "Principal TypeScript Engineer",
        slug: "principal-ts-engineer",
        salaryMin: 3000,
        salaryMax: 4500,
        position: "senior",
        workingForm: "remote",
        city: "ho-chi-minh",
        description: "<p>Build scalable TypeScript systems.</p>",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        viewsCount: 0,
      });

      const res = await request(app).get(`/jobs/${job.slug}`);
      expect(res.status).toBe(200);

      const reloaded = await Job.findById(job._id).lean();
      expect(reloaded.viewsCount).toBe(1);

      const scripts = [...res.text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      const parsedSchemas = scripts.map((m) => JSON.parse(m[1]));
      const jobPosting = parsedSchemas.find((s) => s["@type"] === "JobPosting");
      expect(jobPosting).toBeDefined();
      expect(jobPosting.title).toBe("Principal TypeScript Engineer");
      expect(jobPosting.hiringOrganization.name).toBe("SEO Tech Co");
      expect(jobPosting.baseSalary.currency).toBe("USD");
      expect(jobPosting.baseSalary.value.minValue).toBe(3000);
      expect(jobPosting.jobLocationType).toBe("TELECOMMUTE");
    });

    test("GET /companies/:slug uses <h1> for company name, <h2> for job count, and removes duplicate email/phone", async () => {
      const emp = await createActiveEmployer({
        companyName: "Semantic Heading Corp",
        slug: "semantic-heading-corp",
        email: "unique-hr@semantic.test",
        phone: "028-1111-2222",
      });
      const res = await request(app).get(`/companies/${emp.slug}`);
      expect(res.status).toBe(200);
      expect(res.text).toMatch(/<h1[^>]*>Semantic Heading Corp<\/h1>/);
      expect(res.text).toMatch(/<h2[^>]*>Công ty có 0 việc làm<\/h2>/);
      expect(res.text.split("unique-hr@semantic.test").length - 1).toBe(2); // href="mailto:..." + visible text (only 1 block)
      expect(res.text.split("028-1111-2222").length - 1).toBe(2); // href="tel:..." + visible text (only 1 block)
    });

    test("Homepage cleans MCP/OpenAPI promo, duplicate header submenu, footer links, and adds mobile aria-expanded", async () => {
      const res = await request(app).get("/");
      expect(res.status).toBe(200);
      expect(res.text).not.toContain("Việc làm IT theo công ty");
      expect(res.text).toContain('id="mobileMenuBtn"');
      expect(res.text).toContain('aria-expanded="false"');
      expect(res.text).not.toContain("Sẵn sàng tích hợp AI Agent &amp; MCP Protocol");
      expect(res.text).toContain("Hỗ trợ &amp; Nhà phát triển");
      expect(res.text).not.toContain('href="/openapi.json"');
      expect(res.text).not.toContain('href="/llms.txt"');
    });

    test("Blog does not auto-seed on request, preserves audience param without ?&search=, and supports admin ?preview=1 without incrementing views", async () => {
      const emptyList = await blogService.getArticles({});
      expect(emptyList.total).toBe(0);
      expect(await Article.countDocuments()).toBe(0);

      const listRes = await request(app).get("/blog?audience=candidate&search=react");
      expect(listRes.status).toBe(200);
      expect(listRes.text).toContain('name="audience" value="candidate"');
      expect(listRes.text).not.toContain("/blog?&amp;search=");
      expect(listRes.text).not.toContain("/blog?&search=");

      const draft = await Article.create({
        title: "Unpublished Draft Guide",
        slug: "unpublished-draft-guide",
        category: "career_roadmap",
        targetAudience: "all",
        summary: "Draft summary",
        content: "<p>Secret draft content</p>",
        isPublished: false,
        views: 5,
      });

      const guestPreview = await request(app).get(`/blog/${draft.slug}?preview=1`);
      expect(guestPreview.status).toBe(302);

      const { cookies: adminCookies } = await loginAdminUser();
      const adminPreview = await request(app)
        .get(`/blog/${draft.slug}?preview=1`)
        .set("Cookie", adminCookies);
      expect(adminPreview.status).toBe(200);
      expect(adminPreview.text).toContain("Unpublished Draft Guide");
      expect(adminPreview.text).toContain("xem trước (chưa xuất bản)");

      const reloadedDraft = await Article.findById(draft._id).lean();
      expect(reloadedDraft.views).toBe(5);
    });
  });
});
