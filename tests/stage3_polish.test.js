// tests/stage3_polish.test.js
// Stage 3 Polish regression tests: RBAC hardening, storage existence check, defaultCv cleanup, CLI fetchJson, metadata & contrast guards
const fs = require("fs");
const path = require("path");
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

const app = require("../src/app");
const { Candidate, Employer, Job, Application, Review, StoredFile } = require("../src/models");
const { EMPLOYER_STATUS, CANDIDATE_STATUS } = require("../src/config/constants");
const { hashPassword, signUserToken } = require("../src/services/auth.service");
const storageService = require("../src/services/storage.service");
const adminCandidateService = require("../src/services/adminCandidate.service");
const { fetchJson } = require("../bin/cli");

let mongoServer;
let seq = 0;
const uniq = (prefix) => `${prefix}-${Date.now()}-${++seq}`;

function mergeCookies(oldCookies = [], newCookies = []) {
  const map = new Map();
  [...oldCookies, ...newCookies].forEach((c) => {
    map.set(c.split("=")[0].trim(), c.split(";")[0]);
  });
  return Array.from(map.values());
}

async function getCsrf(url, cookies) {
  const res = await request(app).get(url).set("Cookie", cookies);
  const match =
    res.text.match(/name="_csrf"[^>]*value="([^"]+)"/) ||
    res.text.match(/name="csrf-token"[^>]*content="([^"]+)"/);
  return {
    token: match ? match[1] : "",
    cookies: mergeCookies(cookies, res.headers["set-cookie"] || []),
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
  await Promise.all([
    Candidate.deleteMany({}),
    Employer.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
    Review.deleteMany({}),
    StoredFile.deleteMany({}),
  ]);
  jest.restoreAllMocks();
});

describe("Stage 3 Polish — RBAC, Storage, CLI, Metadata & A11y Guards", () => {
  test("GET /employer/cvs/export.csv blocks recruiter sub-account and allows employer admin", async () => {
    const pw = await hashPassword("Password123!");
    const emp = await Employer.create({
      companyName: "Least Privilege Corp",
      slug: uniq("least-priv-corp"),
      email: `${uniq("admin")}@corp.vn`,
      password: pw,
      status: EMPLOYER_STATUS.ACTIVE,
      city: "ha-noi",
      teamMembers: [
        {
          fullName: "HR Sub",
          email: `${uniq("rec")}@corp.vn`,
          password: pw,
          role: "recruiter",
        },
      ],
    });
    const recruiter = emp.teamMembers[0];

    const recruiterToken = signUserToken(emp, "employer", {
      memberId: recruiter._id,
      memberRole: "recruiter",
    });
    const adminToken = signUserToken(emp, "employer");

    const recRes = await request(app)
      .get("/employer/cvs/export.csv")
      .set("Cookie", [`itj_token=${recruiterToken}`]);
    expect(recRes.status).toBe(302);
    expect(recRes.headers.location).toBe("/employer/company-profile");
    expect(recRes.headers["content-type"] || "").not.toContain("text/csv");

    const adminRes = await request(app)
      .get("/employer/cvs/export.csv")
      .set("Cookie", [`itj_token=${adminToken}`]);
    expect(adminRes.status).toBe(200);
    expect(adminRes.headers["content-type"]).toContain("text/csv");
  });

  test("POST /companies/:slug/reviews blocks recruiter sub-account from posting company-branded reviews", async () => {
    const pw = await hashPassword("Password123!");
    const targetCompany = await Employer.create({
      companyName: "Target Review Tech",
      slug: uniq("target-review-tech"),
      email: `${uniq("target")}@tech.vn`,
      password: pw,
      status: EMPLOYER_STATUS.ACTIVE,
      city: "ho-chi-minh",
    });
    const authorCompany = await Employer.create({
      companyName: "Author Partner JSC",
      slug: uniq("author-partner-jsc"),
      email: `${uniq("author")}@partner.vn`,
      password: pw,
      status: EMPLOYER_STATUS.ACTIVE,
      city: "ha-noi",
      teamMembers: [
        {
          fullName: "HR Recruiter",
          email: `${uniq("hr")}@partner.vn`,
          password: pw,
          role: "recruiter",
        },
      ],
    });

    const recruiterToken = signUserToken(authorCompany, "employer", {
      memberId: authorCompany.teamMembers[0]._id,
      memberRole: "recruiter",
    });
    const recCsrf = await getCsrf(`/companies/${targetCompany.slug}`, [`itj_token=${recruiterToken}`]);

    const recRes = await request(app)
      .post(`/companies/${targetCompany.slug}/reviews`)
      .set("Cookie", recCsrf.cookies)
      .type("form")
      .send({
        _csrf: recCsrf.token,
        rating: "5",
        title: "Review mạo danh",
        pros: "Môi trường tốt",
        cons: "Không có",
      });

    expect(recRes.status).toBe(302);
    expect(recRes.headers.location).toBe(`/companies/${targetCompany.slug}#review-section`);
    expect(await Review.countDocuments({ employerId: targetCompany._id })).toBe(0);

    // Positive control: Employer admin of another active company CAN post
    const adminToken = signUserToken(authorCompany, "employer");
    const adminCsrf = await getCsrf(`/companies/${targetCompany.slug}`, [`itj_token=${adminToken}`]);
    const adminRes = await request(app)
      .post(`/companies/${targetCompany.slug}/reviews`)
      .set("Cookie", adminCsrf.cookies)
      .type("form")
      .send({
        _csrf: adminCsrf.token,
        rating: "5",
        title: "Đối tác uy tín",
        pros: "Phối hợp tốt",
        cons: "Không có",
      });
    expect(adminRes.status).toBe(302);
    expect(await Review.countDocuments({ employerId: targetCompany._id })).toBe(1);
  });

  test("hardDeleteCandidate cleans up candidate.defaultCv.key and deduplicates application CV keys", async () => {
    const pw = await hashPassword("Password123!");
    const emp = await Employer.create({
      companyName: "Delete Test Co",
      slug: uniq("delete-test-co"),
      email: `${uniq("emp")}@del.vn`,
      password: pw,
      status: EMPLOYER_STATUS.ACTIVE,
      city: "ha-noi",
    });
    const [job1, job2] = await Job.create([
      {
        employerId: emp._id,
        title: "Backend NodeJS Engineer",
        slug: uniq("backend-nodejs-engineer"),
        salaryMin: 1000,
        salaryMax: 2000,
        position: "middle",
        workingForm: "office",
        city: "ha-noi",
        description: "NodeJS backend role",
        skills: [{ name: "NodeJS", slug: "nodejs" }],
        isActive: true,
      },
      {
        employerId: emp._id,
        title: "Senior NodeJS Architect",
        slug: uniq("senior-nodejs-architect"),
        salaryMin: 2000,
        salaryMax: 3500,
        position: "senior",
        workingForm: "remote",
        city: "ho-chi-minh",
        description: "Senior NodeJS role",
        skills: [{ name: "NodeJS", slug: "nodejs" }],
        isActive: true,
      },
    ]);

    const sharedKey = "cv-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf";
    const appOnlyKey = "cv-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.pdf";
    const candidate = await Candidate.create({
      fullName: "Nguyễn Văn Xóa",
      email: `${uniq("cand")}@del.vn`,
      password: pw,
      status: CANDIDATE_STATUS.ACTIVE,
      defaultCv: { key: sharedKey, originalName: "default.pdf", size: 1024 },
    });

    await Application.create([
      {
        jobId: job1._id,
        employerId: emp._id,
        candidateId: candidate._id,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: "0901234567",
        cv: { key: sharedKey, originalName: "default.pdf", size: 1024 },
      },
      {
        jobId: job2._id,
        employerId: emp._id,
        candidateId: candidate._id,
        fullName: candidate.fullName,
        email: candidate.email,
        phone: "0901234567",
        cv: { key: appOnlyKey, originalName: "app.pdf", size: 2048 },
      },
    ]);

    const deleteCvSpy = jest.spyOn(storageService, "deleteCV").mockResolvedValue(undefined);
    const adminId = new mongoose.Types.ObjectId();

    await adminCandidateService.hardDeleteCandidate(candidate._id, {
      adminId,
      ip: "127.0.0.1",
    });

    expect(deleteCvSpy).toHaveBeenCalledTimes(2);
    expect(deleteCvSpy).toHaveBeenCalledWith(sharedKey);
    expect(deleteCvSpy).toHaveBeenCalledWith(appOnlyKey);
    expect(await Candidate.findById(candidate._id)).toBeNull();
  });

  test("hasCVFile checks StoredFile.exists without loading binary buffer and rejects unsafe keys", async () => {
    const validKey = "cv-11112222333344445555666677778888.pdf";
    expect(await storageService.hasCVFile("../secret.pdf")).toBe(false);
    expect(await storageService.hasCVFile("not-a-cv.txt")).toBe(false);
    expect(await storageService.hasCVFile(validKey)).toBe(false);

    await StoredFile.create({
      key: validKey,
      folder: "cv",
      contentType: "application/pdf",
      size: 16,
      data: Buffer.from("%PDF-1.4 sample\n"),
    });

    const existsSpy = jest.spyOn(StoredFile, "exists");
    expect(await storageService.hasCVFile(validKey)).toBe(true);
    expect(existsSpy).toHaveBeenCalledWith({ key: validKey, folder: "cv" });
  });

  test("bin/cli.js fetchJson attaches AbortSignal timeout and throws on non-2xx responses", async () => {
    const origFetch = global.fetch;
    try {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "Backend degraded",
      });
      await expect(fetchJson("https://example.test/health")).rejects.toThrow("HTTP 503");
      expect(global.fetch).toHaveBeenCalledWith(
        "https://example.test/health",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: "ok" }),
      });
      await expect(fetchJson("https://example.test/health")).resolves.toEqual({ status: "ok" });
    } finally {
      global.fetch = origFetch;
    }
  });

  test("Metadata & Hero Carousel contrast guards stay consistent", () => {
    const rootDir = path.resolve(__dirname, "..");
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
    const openapi = JSON.parse(fs.readFileSync(path.join(rootDir, "public/openapi.json"), "utf8"));
    const carousel = fs.readFileSync(path.join(rootDir, "views/partials/hero-carousel.pug"), "utf8");
    const styleCss = fs.readFileSync(path.join(rootDir, "public/assets/css/style.css"), "utf8");

    expect(pkg.license).toBe("MIT");
    expect(pkg.repository && pkg.repository.url).toContain("tuyen-dung-IT");
    expect(openapi.info.license.name).toBe("MIT");

    // Ensure low-contrast border-line classes are not reintroduced into hero carousel
    expect(carousel).not.toContain("bg-[#0B74E5]");
    expect(carousel).not.toContain("text-slate-500");
    expect(carousel).not.toContain("text-emerald-700");
    expect(styleCss).not.toMatch(/\.slide-content-(left|right)\s*\{[^}]*opacity\s*:\s*0\.6/);
  });
});
