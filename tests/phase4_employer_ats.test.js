// tests/phase4_employer_ats.test.js
// Phase 4 — Employer ATS Power Tools: Bulk Status, Safe CSV Export, Cover Letter, Job Deadline/Draft/Duplicate, Talent Pool Shortlist
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const app = require("../src/app");
const { Candidate, Employer, Job, Application, Notification, CompanyFollow } = require("../src/models");
const { EMPLOYER_STATUS, CANDIDATE_STATUS, JOB_MODERATION, APPLICATION_STATUS } = require("../src/config/constants");
const { hashPassword, signUserToken } = require("../src/services/auth.service");
const { escapeCsvCell } = require("../src/controllers/employer/employerCv.controller");

let mongoServer;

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
    Candidate.deleteMany({}),
    Employer.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
    Notification.deleteMany({}),
    CompanyFollow.deleteMany({}),
  ]);
  jest.restoreAllMocks();
});

let seq = 0;
const uniq = (p) => `${p}-${Date.now()}-${++seq}`;

function mergeCookies(oldCookies = [], newCookies = []) {
  const map = new Map();
  [...oldCookies, ...newCookies].forEach((c) => map.set(c.split("=")[0].trim(), c.split(";")[0]));
  return Array.from(map.values());
}

async function getCsrf(url, cookies) {
  const res = await request(app).get(url).set("Cookie", cookies);
  const merged = mergeCookies(cookies, res.headers["set-cookie"] || []);
  const m = res.text.match(/name="_csrf"\s+value="([^"]+)"/) || res.text.match(/name="csrf-token"\s+content="([^"]+)"/);
  return { cookies: merged, csrfToken: m ? m[1] : "", res };
}

async function createEmployer(overrides = {}) {
  return Employer.create({
    companyName: overrides.companyName || "Công ty ATS Pro",
    slug: uniq("cong-ty-ats"),
    email: overrides.email || `${uniq("emp")}@ats.vn`,
    password: await hashPassword("Password123"),
    status: overrides.status || EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    authProvider: "local",
    savedCandidateIds: overrides.savedCandidateIds || [],
  });
}

function employerCookies(emp) {
  return [`itj_token=${signUserToken(emp, "employer")}`];
}

async function createCandidate(overrides = {}) {
  return Candidate.create({
    fullName: overrides.fullName || "Nguyễn Văn Dev",
    email: overrides.email || `${uniq("cand")}@dev.vn`,
    password: await hashPassword("Password123"),
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    itProfile: {
      title: "Backend Engineer",
      level: "middle",
      yearsOfExperience: 3,
      skills: overrides.skills || ["NodeJS", "MongoDB"],
      openToWork: true,
      hideFromCurrentCompany: overrides.hide || "",
      preferredCity: "ha-noi",
      ...(overrides.itProfile || {}),
    },
  });
}

async function createJob(emp, overrides = {}) {
  return Job.create({
    employerId: emp._id,
    title: overrides.title || "Senior NodeJS Developer",
    slug: uniq("job"),
    salaryMin: overrides.salaryMin !== undefined ? overrides.salaryMin : 1500,
    salaryMax: overrides.salaryMax !== undefined ? overrides.salaryMax : 2500,
    position: overrides.position || "senior",
    workingForm: overrides.workingForm || "office",
    city: "ha-noi",
    skills: overrides.skills || [{ name: "NodeJS", slug: "nodejs" }],
    images: overrides.images || [{ url: "/assets/images/demo/demo1.png", key: "jobs/orig-key.png" }],
    description: overrides.description || "<p>Backend role</p>",
    isDraft: overrides.isDraft !== undefined ? overrides.isDraft : false,
    employerActive: overrides.employerActive !== undefined ? overrides.employerActive : true,
    moderation: JOB_MODERATION.VISIBLE,
    deadline: overrides.deadline !== undefined ? overrides.deadline : null,
    deletedAt: null,
  });
}

async function createApplication(emp, job, cand, overrides = {}) {
  return Application.create({
    jobId: job._id,
    employerId: emp._id,
    candidateId: cand._id,
    fullName: overrides.fullName || cand.fullName,
    email: overrides.email || cand.email,
    phone: overrides.phone || "0912345678",
    cv: { key: `cv-${"b".repeat(32)}.pdf`, originalName: "CV.pdf" },
    status: overrides.status || APPLICATION_STATUS.PENDING,
    rating: overrides.rating || 0,
    coverLetter: overrides.coverLetter || "",
    viewed: overrides.viewed !== undefined ? overrides.viewed : false,
  });
}

describe("Phase 4 — Employer ATS Power Tools", () => {
  test("escapeCsvCell neutralizes CSV Formula Injection payloads", () => {
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe(`"'=CMD|'/C calc'!A0"`);
    expect(escapeCsvCell("+1+1")).toBe(`"'+1+1"`);
    expect(escapeCsvCell("-2+3")).toBe(`"'-2+3"`);
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe(`"'@SUM(A1:A2)"`);
    expect(escapeCsvCell("   =HYPERLINK(\"http://evil\")")).toBe(`"'   =HYPERLINK(""http://evil"")"`);
    expect(escapeCsvCell("Normal\nLine")).toBe(`"Normal Line"`);
  });

  test("POST /employer/cvs/bulk-status updates valid transitions, skips hired->rejected, and blocks IDOR", async () => {
    const emp1 = await createEmployer({ companyName: "Company One" });
    const emp2 = await createEmployer({ companyName: "Company Two" });
    const job1 = await createJob(emp1);
    const job2 = await createJob(emp2);
    const cand1 = await createCandidate({ fullName: "Candidate 1" });
    const cand2 = await createCandidate({ fullName: "Candidate 2" });
    const cand3 = await createCandidate({ fullName: "Candidate 3" });

    const pendingApp = await createApplication(emp1, job1, cand1, { status: APPLICATION_STATUS.PENDING });
    const hiredApp = await createApplication(emp1, job1, cand2, { status: APPLICATION_STATUS.HIRED });
    const otherEmpApp = await createApplication(emp2, job2, cand3, { status: APPLICATION_STATUS.PENDING });

    const { cookies, csrfToken } = await getCsrf("/employer/cvs", employerCookies(emp1));

    const res = await request(app)
      .post("/employer/cvs/bulk-status")
      .set("Cookie", cookies)
      .set("Accept", "application/json")
      .set("X-CSRF-Token", csrfToken)
      .send({
        applicationIds: [pendingApp._id.toString(), hiredApp._id.toString(), otherEmpApp._id.toString()],
        status: APPLICATION_STATUS.REJECTED,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.updatedCount).toBe(1);
    expect(res.body.skippedCount).toBe(1);

    const [freshPending, freshHired, freshOther] = await Promise.all([
      Application.findById(pendingApp._id).lean(),
      Application.findById(hiredApp._id).lean(),
      Application.findById(otherEmpApp._id).lean(),
    ]);

    expect(freshPending.status).toBe(APPLICATION_STATUS.REJECTED);
    expect(freshPending.viewed).toBe(true);
    expect(freshPending.reviewedAt).toBeTruthy();
    expect(freshHired.status).toBe(APPLICATION_STATUS.HIRED);
    expect(freshOther.status).toBe(APPLICATION_STATUS.PENDING);
  });

  test("GET /employer/cvs/export.csv returns UTF-8 BOM, headers, and neutralizes formula cells", async () => {
    const emp = await createEmployer();
    const job = await createJob(emp, { title: "DevSecOps Engineer" });
    const cand = await createCandidate({ fullName: "=CMD|'/C calc'!A0" });

    await createApplication(emp, job, cand, {
      fullName: "=CMD|'/C calc'!A0",
      phone: "+1+1",
      rating: 4,
      coverLetter: "Xin chào nhà tuyển dụng,\nTôi có 3 năm kinh nghiệm.",
    });

    const res = await request(app)
      .get("/employer/cvs/export.csv")
      .set("Cookie", employerCookies(emp));

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/i);
    expect(res.headers["content-disposition"]).toContain('attachment; filename="ung-vien-ats.csv"');
    expect(res.text.startsWith("\uFEFF")).toBe(true);
    expect(res.text).toContain('"Họ tên","Email","SĐT","Vị trí ứng tuyển","Trạng thái","Đánh giá (Sao)","Ngày nộp","Thư giới thiệu"');
    expect(res.text).toContain(`"'=CMD|'/C calc'!A0"`);
    expect(res.text).toContain(`"'+1+1"`);
    expect(res.text).toContain("Xin chào nhà tuyển dụng, Tôi có 3 năm kinh nghiệm.");
  });

  test("GET /employer/cvs/:id displays escaped coverLetter when present", async () => {
    const emp = await createEmployer();
    const job = await createJob(emp);
    const cand = await createCandidate();
    const application = await createApplication(emp, job, cand, {
      coverLetter: "Kính gửi HR,\nEm rất yêu thích <script>alert(1)</script> sản phẩm của công ty.",
    });

    const res = await request(app)
      .get(`/employer/cvs/${application._id}`)
      .set("Cookie", employerCookies(emp));

    expect(res.status).toBe(200);
    expect(res.text).toContain("Thư giới thiệu (Cover Letter)");
    expect(res.text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(res.text).not.toContain("<script>alert(1)</script>");
  });

  test("Job Draft mode, Deadline persistence, and Duplicate Job creating draft copy", async () => {
    const emp = await createEmployer();
    const { cookies, csrfToken } = await getCsrf("/employer/jobs/create", employerCookies(emp));

    const createRes = await request(app)
      .post("/employer/jobs/create")
      .set("Cookie", cookies)
      .set("X-CSRF-Token", csrfToken)
      .type("form")
      .send({
        _csrf: csrfToken,
        title: "Staff Platform Engineer",
        salaryMin: "2000",
        salaryMax: "3500",
        position: "senior",
        workingForm: "remote",
        skills: "Kubernetes, Go",
        deadline: "2027-06-30",
        description: "Build cloud platform",
        saveMode: "draft",
      });

    expect(createRes.status).toBe(302);
    expect(createRes.headers.location).toBe("/employer/jobs");

    const draftJob = await Job.findOne({ employerId: emp._id, title: "Staff Platform Engineer" }).lean();
    expect(draftJob).toBeTruthy();
    expect(draftJob.isDraft).toBe(true);
    expect(draftJob.employerActive).toBe(false);
    expect(draftJob.deadline).toBeTruthy();
    expect(new Date(draftJob.deadline).toISOString().slice(0, 10)).toBe("2027-06-30");

    // Draft job must not appear on public job detail page
    const publicRes = await request(app).get(`/jobs/${draftJob.slug}`);
    expect(publicRes.status).toBe(404);

    // Duplicate an active job -> creates a draft copy with cleared image keys & null deadline
    const origJob = await createJob(emp, {
      title: "Frontend Architect",
      deadline: new Date("2027-05-01"),
      images: [{ url: "/uploads/jobs/pic.png", key: "pic.png" }],
    });

    const dupCsrf = await getCsrf("/employer/jobs", cookies);
    const dupRes = await request(app)
      .post(`/employer/jobs/${origJob._id}/duplicate`)
      .set("Cookie", dupCsrf.cookies)
      .set("X-CSRF-Token", dupCsrf.csrfToken)
      .type("form")
      .send({ _csrf: dupCsrf.csrfToken });

    expect(dupRes.status).toBe(302);
    expect(dupRes.headers.location).toMatch(/^\/employer\/jobs\/[a-f0-9]{24}\/edit$/);

    const copyId = dupRes.headers.location.split("/")[3];
    const copiedJob = await Job.findById(copyId).lean();
    expect(copiedJob).toBeTruthy();
    expect(copiedJob.title).toBe("Frontend Architect (Bản sao)");
    expect(copiedJob.slug).not.toBe(origJob.slug);
    expect(copiedJob.isDraft).toBe(true);
    expect(copiedJob.employerActive).toBe(false);
    expect(copiedJob.deadline).toBeNull();
    expect(copiedJob.viewsCount).toBe(0);
    expect(copiedJob.images[0].key).toBe("");
  });

  test("POST /employer/candidates/:id/shortlist toggles shortlist and GET /employer/candidates?shortlisted=1 respects privacy block", async () => {
    const emp = await createEmployer({ companyName: "FPT Software" });
    const candA = await createCandidate({ fullName: "Trần Shortlist A" });
    const candB = await createCandidate({ fullName: "Lê Không Lưu B" });
    const hiddenCand = await createCandidate({ fullName: "Phạm Ẩn Công Ty", hide: "FPT" });

    const { cookies, csrfToken } = await getCsrf("/employer/candidates", employerCookies(emp));

    // Toggle ON for candA
    const addRes = await request(app)
      .post(`/employer/candidates/${candA._id}/shortlist`)
      .set("Cookie", cookies)
      .set("Accept", "application/json")
      .set("X-CSRF-Token", csrfToken)
      .send({});

    expect(addRes.status).toBe(200);
    expect(addRes.body.success).toBe(true);
    expect(addRes.body.shortlisted).toBe(true);
    expect(addRes.body.count).toBe(1);

    // Manually seed hiddenCand into savedCandidateIds to verify privacy block ALWAYS wins
    await Employer.updateOne({ _id: emp._id }, { $addToSet: { savedCandidateIds: hiddenCand._id } });

    const listRes = await request(app)
      .get("/employer/candidates?shortlisted=1")
      .set("Cookie", cookies);

    expect(listRes.status).toBe(200);
    expect(listRes.text).toContain("Trần Shortlist A");
    expect(listRes.text).not.toContain("Lê Không Lưu B");
    expect(listRes.text).not.toContain("Phạm Ẩn Công Ty");

    // Toggle OFF for candA
    const removeRes = await request(app)
      .post(`/employer/candidates/${candA._id}/shortlist`)
      .set("Cookie", cookies)
      .set("Accept", "application/json")
      .set("X-CSRF-Token", csrfToken)
      .send({});

    expect(removeRes.status).toBe(200);
    expect(removeRes.body.success).toBe(true);
    expect(removeRes.body.shortlisted).toBe(false);
  });
});
