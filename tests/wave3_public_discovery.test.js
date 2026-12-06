// tests/wave3_public_discovery.test.js
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const app = require("../src/app");
const { Employer, Job, Candidate, Application, Review, Skill, Setting } = require("../src/models");
const { EMPLOYER_STATUS, JOB_MODERATION } = require("../src/config/constants");
const { signUserToken, hashPassword } = require("../src/services/auth.service");
const { clearStatsCache } = require("../src/services/job.service");

let mongoServer;
jest.setTimeout(30000);

function mergeCookies(oldCookies = [], newCookies = []) {
  const map = new Map();
  [...oldCookies, ...newCookies].forEach((c) => {
    const pair = c.split(";")[0];
    const name = pair.split("=")[0].trim();
    map.set(name, pair);
  });
  return Array.from(map.values());
}

async function getCsrf(url, cookies = []) {
  const req = request(app).get(url);
  if (cookies.length) req.set("Cookie", cookies);
  const res = await req;
  const merged = mergeCookies(cookies, res.headers["set-cookie"] || []);
  const m =
    res.text.match(/meta name="csrf-token" content="([^"]+)"/) ||
    res.text.match(/name="_csrf"\s+value="([^"]+)"/);
  return { csrfToken: m ? m[1] : "", cookies: merged };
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
  clearStatsCache();
  Setting.clearCache();
  await Promise.all([
    Employer.deleteMany({}),
    Job.deleteMany({}),
    Candidate.deleteMany({}),
    Application.deleteMany({}),
    Review.deleteMany({}),
    Skill.deleteMany({}),
    Setting.deleteMany({}),
  ]);
});

describe("Wave 3: Public Discovery, Gross-Net VN & ITviec-style Company Reviews", () => {
  async function seedBaseData() {
    const pw = await hashPassword("Secret123!");
    await Skill.create([
      { name: "ReactJS", slug: "reactjs" },
      { name: "NodeJS", slug: "nodejs" },
      { name: "Golang", slug: "golang" },
    ]);

    const emp1 = await Employer.create({
      companyName: "Alpha Tech Product",
      slug: "alpha-tech-product",
      email: "alpha@example.com",
      password: pw,
      city: "ho-chi-minh",
      companyModel: "Sản phẩm",
      companySize: "100 - 500 nhân viên",
      status: EMPLOYER_STATUS.ACTIVE,
      teamMembers: [
        {
          fullName: "Recruiter Member",
          email: "recruiter@alpha.example.com",
          password: pw,
          role: "recruiter",
        },
      ],
    });

    const emp2 = await Employer.create({
      companyName: "Beta Cloud Services",
      slug: "beta-cloud-services",
      email: "beta@example.com",
      password: pw,
      city: "ha-noi",
      companyModel: "Dịch vụ",
      companySize: "500 - 1000 nhân viên",
      status: EMPLOYER_STATUS.ACTIVE,
    });

    const now = Date.now();
    const recentJob = await Job.create({
      employerId: emp1._id,
      title: "Senior ReactJS Frontend Engineer",
      slug: "senior-reactjs-frontend-engineer",
      salaryMin: 2000,
      salaryMax: 3000,
      position: "senior",
      workingForm: "office",
      skills: [{ name: "ReactJS", slug: "reactjs" }],
      city: "ho-chi-minh",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      createdAt: new Date(now - 2 * 60 * 60 * 1000), // 2h ago
    });

    const weekOldJob = await Job.create({
      employerId: emp2._id,
      title: "Backend NodeJS Architect",
      slug: "backend-nodejs-architect",
      salaryMin: 2500,
      salaryMax: 4000,
      position: "senior",
      workingForm: "remote",
      skills: [{ name: "NodeJS", slug: "nodejs" }],
      city: "ha-noi",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      createdAt: new Date(now - 4 * 24 * 60 * 60 * 1000), // 4 days ago
    });

    const oldJob = await Job.create({
      employerId: emp2._id,
      title: "Legacy Golang Maintainer",
      slug: "legacy-golang-maintainer",
      salaryMin: 1800,
      salaryMax: 2400,
      position: "middle",
      workingForm: "office",
      skills: [{ name: "Golang", slug: "golang" }],
      city: "ha-noi",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      createdAt: new Date(now - 45 * 24 * 60 * 60 * 1000), // 45 days ago
    });

    // Draft job must NEVER appear in public latest jobs or live counts
    await Job.create({
      employerId: emp1._id,
      title: "Secret Draft Job",
      slug: "secret-draft-job",
      position: "junior",
      workingForm: "office",
      city: "ho-chi-minh",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      isDraft: true,
    });

    const candidate = await Candidate.create({
      fullName: "Nguyen Van Dev",
      email: "dev@example.com",
      password: pw,
      status: "active",
    });

    return { emp1, emp2, recentJob, weekOldJob, oldJob, candidate };
  }

  test("1. Homepage renders latest public IT jobs for guests and excludes drafts", async () => {
    await seedBaseData();
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Việc làm IT mới nhất");
    expect(res.text).toContain("Xem tất cả việc làm");
    expect(res.text).toContain("Senior ReactJS Frontend Engineer");
    expect(res.text).toContain("Backend NodeJS Architect");
    expect(res.text).not.toContain("Secret Draft Job");
  });

  test("2. /about displays live DB counts by default and respects Admin custom override", async () => {
    await seedBaseData();
    // 3 active jobs, 2 active employers, 1 candidate
    const resLive = await request(app).get("/about");
    expect(resLive.status).toBe(200);
    expect(resLive.text).toContain('data-live-jobs="3"');
    expect(resLive.text).toContain('data-live-employers="2"');
    expect(resLive.text).toContain('data-live-candidates="1"');

    // Admin custom override takes priority
    await Setting.findOneAndUpdate(
      { key: "system_settings" },
      { $set: { "about.statsJobs": "9.999+" } },
      { upsert: true }
    );
    Setting.clearCache();

    const resOverride = await request(app).get("/about");
    expect(resOverride.status).toBe(200);
    expect(resOverride.text).toContain("9.999+");
  });

  test("3. /companies filters by keyword, city, companyModel, and companySize", async () => {
    await seedBaseData();

    const extractMain = (html) => (html.split("<main")[1] || "").split("</main>")[0] || "";

    const byKeyword = await request(app).get("/companies?keyword=Alpha");
    expect(byKeyword.status).toBe(200);
    const mainKeyword = extractMain(byKeyword.text);
    expect(mainKeyword).toContain("Alpha Tech Product");
    expect(mainKeyword).not.toContain("Beta Cloud Services");

    const byCityAndModel = await request(app).get(
      `/companies?city=ha-noi&companyModel=${encodeURIComponent("Dịch vụ")}&companySize=500`
    );
    expect(byCityAndModel.status).toBe(200);
    const mainCityModel = extractMain(byCityAndModel.text);
    expect(mainCityModel).toContain("Beta Cloud Services");
    expect(mainCityModel).not.toContain("Alpha Tech Product");
  });

  test("4. /search supports postedWithin, multi-select skills (array & CSV), and candidate hideApplied=1", async () => {
    const { recentJob, emp1, candidate } = await seedBaseData();

    // postedWithin=24h should only include recentJob (2h ago)
    const res24h = await request(app).get("/search?postedWithin=24h");
    expect(res24h.status).toBe(200);
    expect(res24h.text).toContain("Senior ReactJS Frontend Engineer");
    expect(res24h.text).not.toContain("Backend NodeJS Architect");
    expect(res24h.text).not.toContain("Legacy Golang Maintainer");

    // postedWithin=7d includes 2h + 4d, excludes 45d
    const res7d = await request(app).get("/search?postedWithin=7d");
    expect(res7d.status).toBe(200);
    expect(res7d.text).toContain("Senior ReactJS Frontend Engineer");
    expect(res7d.text).toContain("Backend NodeJS Architect");
    expect(res7d.text).not.toContain("Legacy Golang Maintainer");

    // Multi-skill CSV: reactjs,nodejs returns both ReactJS and NodeJS, excludes Golang
    const resMultiSkill = await request(app).get("/search?skill=reactjs,nodejs");
    expect(resMultiSkill.status).toBe(200);
    expect(resMultiSkill.text).toContain("Senior ReactJS Frontend Engineer");
    expect(resMultiSkill.text).toContain("Backend NodeJS Architect");
    expect(resMultiSkill.text).not.toContain("Legacy Golang Maintainer");

    // Guest should NOT see hideApplied toggle
    expect(res24h.text).not.toContain('data-testid="toggle-hide-applied"');

    // Candidate applies to recentJob, then searches with hideApplied=1
    await Application.create({
      jobId: recentJob._id,
      employerId: emp1._id,
      candidateId: candidate._id,
      fullName: candidate.fullName,
      email: candidate.email,
      phone: "0901234567",
      cv: { key: "cv-test.pdf", originalName: "cv.pdf", size: 1024 },
    });

    const candToken = signUserToken(candidate, "candidate");
    const resHide = await request(app)
      .get("/search?hideApplied=1")
      .set("Cookie", [`itj_token=${candToken}`]);
    expect(resHide.status).toBe(200);
    expect(resHide.text).toContain('data-testid="toggle-hide-applied"');
    expect(resHide.text).not.toContain("Senior ReactJS Frontend Engineer");
    expect(resHide.text).toContain("Backend NodeJS Architect");
  });

  test("5. GET /api/salary/gross-net calculates Gross<->Net and /salary renders calculator UI", async () => {
    const resG2N = await request(app).get(
      "/api/salary/gross-net?amount=30000000&direction=gross_to_net&dependents=1&region=1"
    );
    expect(resG2N.status).toBe(200);
    expect(resG2N.body.success).toBe(true);
    expect(resG2N.body.result.grossVnd).toBe(30_000_000);
    expect(resG2N.body.result.dependentDeduction).toBe(4_400_000);
    expect(resG2N.body.result.netVnd).toBeGreaterThan(25_000_000);

    const resN2G = await request(app).get(
      `/api/v1/salary/gross-net?amount=${resG2N.body.result.netVnd}&direction=net_to_gross&dependents=1&region=1`
    );
    expect(resN2G.status).toBe(200);
    expect(Math.abs(resN2G.body.result.grossVnd - 30_000_000)).toBeLessThanOrEqual(10);

    const resBad = await request(app).get("/api/salary/gross-net?amount=-1000");
    expect(resBad.status).toBe(400);
    expect(resBad.body.success).toBe(false);

    const resPage = await request(app).get("/salary");
    expect(resPage.status).toBe(200);
    expect(resPage.text).toContain("grossNetCalculatorSection");
    expect(resPage.text).toContain("/assets/js/salary-calculator.js");
  });

  test("6. ITviec-style Company Reviews: subRatings, verified badge, helpful toggle, and employerReply RBAC", async () => {
    const { emp1, emp2, recentJob, candidate } = await seedBaseData();

    // Candidate has applied to emp1 => should get isVerifiedApplicant: true
    await Application.create({
      jobId: recentJob._id,
      employerId: emp1._id,
      candidateId: candidate._id,
      fullName: candidate.fullName,
      email: candidate.email,
      phone: "0901234567",
      cv: { key: "cv-test.pdf", originalName: "cv.pdf", size: 1024 },
    });

    const candCookie = [`itj_token=${signUserToken(candidate, "candidate")}`];
    const { csrfToken, cookies } = await getCsrf(`/companies/${emp1.slug}`, candCookie);

    // Submit review with subRatings + recommendToFriends
    const postRev = await request(app)
      .post(`/companies/${emp1.slug}/reviews`)
      .set("Cookie", cookies)
      .send({
        _csrf: csrfToken,
        rating: 5,
        title: "Môi trường kỹ thuật rất chuyên nghiệp",
        pros: "Code review kỹ, lương thưởng rõ ràng",
        cons: "Bãi gửi xe hơi đông giờ cao điểm",
        subRating_salary: 5,
        subRating_training: 4,
        subRating_management: 5,
        subRating_culture: 5,
        subRating_workspace: 4,
        recommendToFriends: "true",
      });
    expect(postRev.status).toBe(302);

    const savedReview = await Review.findOne({ employerId: emp1._id }).lean();
    expect(savedReview).toBeTruthy();
    expect(savedReview.isVerifiedApplicant).toBe(true);
    expect(savedReview.recommendToFriends).toBe(true);
    expect(savedReview.subRatings.salary).toBe(5);
    expect(savedReview.subRatings.training).toBe(4);

    // Page displays verified badge, recommend %, and sub-ratings
    const detailsRes = await request(app).get(`/companies/${emp1.slug}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.text).toContain("Ứng viên đã ứng tuyển");
    expect(detailsRes.text).toContain("100% Khuyên bạn bè làm việc tại đây");
    expect(detailsRes.text).toContain("Lương &amp; Phúc lợi");

    // Atomic helpful upvote toggle (add -> 1, remove -> 0)
    const helpfulOn = await request(app)
      .post(`/companies/${emp1.slug}/reviews/${savedReview._id}/helpful`)
      .set("Cookie", cookies)
      .set("Accept", "application/json")
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(helpfulOn.status).toBe(200);
    expect(helpfulOn.body.helpful).toBe(true);
    expect(helpfulOn.body.helpfulCount).toBe(1);

    const helpfulOff = await request(app)
      .post(`/companies/${emp1.slug}/reviews/${savedReview._id}/helpful`)
      .set("Cookie", cookies)
      .set("Accept", "application/json")
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(helpfulOff.status).toBe(200);
    expect(helpfulOff.body.helpful).toBe(false);
    expect(helpfulOff.body.helpfulCount).toBe(0);

    // RBAC 1: Recruiter team member of emp1 is blocked by requireEmployerAdmin (403)
    const recruiterId = emp1.teamMembers[0]._id.toString();
    const recruiterToken = signUserToken(emp1, "employer", { memberId: recruiterId, tv: 0 });
    const recCsrf = await getCsrf(`/companies/${emp1.slug}`, [`itj_token=${recruiterToken}`]);
    const recReply = await request(app)
      .post(`/companies/${emp1.slug}/reviews/${savedReview._id}/reply`)
      .set("Cookie", recCsrf.cookies)
      .set("Accept", "application/json")
      .set("x-csrf-token", recCsrf.csrfToken)
      .send({ content: "Recruiter trying to reply" });
    expect(recReply.status).toBe(403);

    // RBAC 2: Different employer (emp2) is blocked by ownership check (403)
    const emp2Token = signUserToken(emp2, "employer");
    const emp2Csrf = await getCsrf(`/companies/${emp1.slug}`, [`itj_token=${emp2Token}`]);
    const otherEmpReply = await request(app)
      .post(`/companies/${emp1.slug}/reviews/${savedReview._id}/reply`)
      .set("Cookie", emp2Csrf.cookies)
      .set("Accept", "application/json")
      .set("x-csrf-token", emp2Csrf.csrfToken)
      .send({ content: "Other company trying to reply" });
    expect(otherEmpReply.status).toBe(403);

    // RBAC 3: Owning employer admin (emp1) succeeds (200)
    const emp1Token = signUserToken(emp1, "employer");
    const emp1Csrf = await getCsrf(`/companies/${emp1.slug}`, [`itj_token=${emp1Token}`]);
    const ownerReply = await request(app)
      .post(`/companies/${emp1.slug}/reviews/${savedReview._id}/reply`)
      .set("Cookie", emp1Csrf.cookies)
      .set("Accept", "application/json")
      .set("x-csrf-token", emp1Csrf.csrfToken)
      .send({ content: "Cảm ơn bạn đã chia sẻ đánh giá chân thực về Alpha Tech!" });
    expect(ownerReply.status).toBe(200);
    expect(ownerReply.body.success).toBe(true);
    expect(ownerReply.body.employerReply.content).toContain("Alpha Tech");

    const detailsAfterReply = await request(app).get(`/companies/${emp1.slug}`);
    expect(detailsAfterReply.text).toContain("Phản hồi chính thức từ Alpha Tech Product");
    expect(detailsAfterReply.text).toContain("Cảm ơn bạn đã chia sẻ đánh giá chân thực về Alpha Tech!");
  });
});
