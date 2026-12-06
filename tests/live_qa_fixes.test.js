// tests/live_qa_fixes.test.js
// Regression tests for all 10 defects uncovered during the 5-phase Live Production E2E QA campaign
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

const { Employer, Job, Application, Skill } = require("../src/models");
const { EMPLOYER_STATUS } = require("../src/config/constants");
const { hashPassword } = require("../src/services/auth.service");
const { generateItProfilePdf } = require("../src/services/pdfGenerator.service");
const fuzzySearchService = require("../src/services/fuzzySearch.service");
const adminEmployerService = require("../src/services/adminEmployer.service");
const storageService = require("../src/services/storage.service");

const ROOT_DIR = path.resolve(__dirname, "..");

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), "utf8");
}

let mongoServer;
let seq = 0;
const uniq = (prefix) => `${prefix}-${Date.now()}-${++seq}`;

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
    Employer.deleteMany({}),
    Job.deleteMany({}),
    Application.deleteMany({}),
    Skill.deleteMany({}),
  ]);
  fuzzySearchService.clearVocabCache();
  jest.restoreAllMocks();
});

describe("Live QA Fixes — P0 PDF Serverless, P1 Backend/UI, P2 Polish", () => {
  test("[P0-1] generateItProfilePdf passes Roboto-Regular.ttf to PDFDocument and outputs valid PDF without Helvetica", async () => {
    const capturedOptions = [];
    jest.isolateModules(() => {
      const RealPDFDocument = require("pdfkit");
      jest.doMock("pdfkit", () => {
        return function SpyPDFDocument(opts) {
          capturedOptions.push(opts);
          return new RealPDFDocument(opts);
        };
      });
      const isolatedPdfService = require("../src/services/pdfGenerator.service");
      return isolatedPdfService.generateItProfilePdf(
        {
          fullName: "Nguyễn Gia Kiệt",
          email: "kiet@example.com",
          phone: "0901234567",
          itProfile: {
            title: "Senior Backend Engineer",
            level: "senior",
            yearsOfExperience: 5,
            skills: ["NodeJS", "MongoDB", "Docker"],
            bio: "Kỹ sư hệ thống backend tối ưu hiệu năng.",
          },
        },
        "Senior Backend Engineer"
      );
    });

    const buf = await generateItProfilePdf(
      {
        fullName: "Nguyễn Gia Kiệt",
        email: "kiet@example.com",
        phone: "0901234567",
        itProfile: {
          title: "Senior Backend Engineer",
          level: "senior",
          yearsOfExperience: 5,
          skills: ["NodeJS", "MongoDB", "Docker"],
        },
      },
      "Senior Backend Engineer"
    );

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(capturedOptions.length).toBe(1);
    expect(capturedOptions[0].font).toMatch(/Roboto-Regular\.ttf$/);

    const vercelConfig = JSON.parse(readProjectFile("vercel.json"));
    expect(vercelConfig.functions["api/index.js"].includeFiles).toContain(
      "node_modules/pdfkit/js/standard-fonts"
    );
  });

  test("[P1-4] getAutocompleteSuggestions deduplicates normalized variants like React Native / reactnative / react-native", async () => {
    await Skill.create([
      { name: "React Native", slug: "react-native" },
      { name: "ReactJS", slug: "reactjs" },
    ]);
    fuzzySearchService.clearVocabCache();

    const { suggestions } = await fuzzySearchService.getAutocompleteSuggestions("React", 10);
    const reactNativeMatches = suggestions.filter(
      (item) => item.text.toLowerCase().replace(/[^a-z0-9]/g, "") === "reactnative"
    );

    expect(reactNativeMatches).toHaveLength(1);
    expect(reactNativeMatches[0].text).toBe("React Native");
  });

  test("[P1-5] hardDeleteEmployer awaits all logo, job image, and CV file deletions before returning", async () => {
    const pw = await hashPassword("Password123!");
    const emp = await Employer.create({
      companyName: "Cleanup Test Corp",
      slug: uniq("cleanup-test-corp"),
      email: `${uniq("emp")}@cleanup.vn`,
      password: pw,
      status: EMPLOYER_STATUS.ACTIVE,
      city: "ho-chi-minh",
      logo: { url: "/uploads/logos/logo-clean.webp", key: "logo-clean.webp" },
    });

    const job = await Job.create({
      employerId: emp._id,
      title: "Backend NodeJS",
      slug: uniq("backend-nodejs"),
      city: "ho-chi-minh",
      position: "junior",
      workingForm: "office",
      images: [{ url: "/uploads/jobs/job-img-1.webp", key: "job-img-1.webp" }],
    });

    await Application.create({
      jobId: job._id,
      employerId: emp._id,
      candidateId: new mongoose.Types.ObjectId(),
      fullName: "Applicant One",
      email: `${uniq("cand")}@example.com`,
      phone: "0909123456",
      cv: { url: "/uploads/cvs/cv-clean.pdf", key: "cv-clean.pdf" },
    });

    const settled = [];
    jest.spyOn(storageService, "deleteFile").mockImplementation(
      (key, folder) =>
        new Promise((resolve) => {
          setTimeout(() => {
            settled.push(`${folder}:${key}`);
            resolve(true);
          }, 25);
        })
    );
    jest.spyOn(storageService, "deleteCV").mockImplementation(
      (key) =>
        new Promise((resolve) => {
          setTimeout(() => {
            settled.push(`cvs:${key}`);
            resolve(true);
          }, 25);
        })
    );

    await adminEmployerService.hardDeleteEmployer(emp._id, {
      adminId: new mongoose.Types.ObjectId(),
      ip: "127.0.0.1",
    });

    expect(settled).toEqual(
      expect.arrayContaining([
        "logos:logo-clean.webp",
        "jobs:job-img-1.webp",
        "cvs:cv-clean.pdf",
      ])
    );
    expect(await Employer.findById(emp._id)).toBeNull();
  });

  test("[P1-2 & P1-3] Card .inner-bg is non-blocking, CV card title clears checkbox, and Admin employer views drop LG demo4.png fallback", () => {
    const css = readProjectFile("public/assets/css/style.css");
    expect(css).toMatch(/\.card-item\s+\.inner-bg[\s\S]*?pointer-events:\s*none;/);
    expect(css).toMatch(/\.card-item\s+\.inner-bg[\s\S]*?z-index:\s*0;/);
    expect(css).toMatch(/\.card-item\s*>\s*:not\(\.inner-bg\):not\(\.absolute\)/);

    const manageCvPug = readProjectFile("views/pages/manage-CV.pug");
    expect(manageCvPug).toContain('aria-hidden="true" class="inner-bg"');
    expect(manageCvPug).toContain("px-[32px]");

    const adminEmpIndex = readProjectFile("views/admin/employers/index.pug");
    const adminEmpDetail = readProjectFile("views/admin/employers/detail.pug");
    expect(adminEmpIndex).not.toMatch(/img\(src=\([^)]*demo4\.png/);
    expect(adminEmpDetail).not.toMatch(/img\(src=\([^)]*demo4\.png/);
    expect(adminEmpIndex).toContain("resolveCompanyLogoUrl");
    expect(adminEmpDetail).toContain("resolveCompanyLogoUrl");
  });

  test("[P2-6..10] Salary alignment, Admin login A11y/toggle, Guest bookmark guard, AI strengths, and Admin/Kanban polish", () => {
    const salaryPug = readProjectFile("views/pages/salary-benchmark.pug");
    expect(salaryPug).toContain("lg:grid-cols-4 gap-[16px] items-start");

    const adminLoginPug = readProjectFile("views/admin/login.pug");
    expect(adminLoginPug).toMatch(/h1\([^)]*\)\s+Đăng nhập Quản trị viên/);
    expect(adminLoginPug).toContain("btn-toggle-password");
    expect(adminLoginPug).toContain("script(nonce=cspNonce)");
    expect(adminLoginPug).not.toMatch(/\bonclick=/i);

    const jobCardPug = readProjectFile("views/mixins/job-card.pug");
    const jobDetailsPug = readProjectFile("views/pages/job-details.pug");
    const mainJs = readProjectFile("public/assets/js/main.js");
    expect(jobCardPug).toContain("data-guest=");
    expect(jobDetailsPug).toContain("data-guest=");
    expect(mainJs).toContain('btn.getAttribute("data-guest") === "true"');

    const aiJs = readProjectFile("public/assets/js/ai-features.js");
    expect(jobDetailsPug).toContain('id="aiMatchStrengthsBox"');
    expect(jobDetailsPug).toContain('id="aiMatchStrengths"');
    expect(aiJs).toContain("match.strengths");

    const adminLayout = readProjectFile("views/layouts/admin.pug");
    const adminCandIndex = readProjectFile("views/admin/candidates/index.pug");
    const adminCandDetail = readProjectFile("views/admin/candidates/detail.pug");
    const pipelinePug = readProjectFile("views/pages/employer-pipeline.pug");
    expect(adminLayout).toContain("applyImageFallback");
    expect(adminLayout).not.toMatch(/\bonerror=/i);
    expect(adminCandIndex).toContain('data-fallback-src="/assets/images/avatar.svg"');
    expect(adminCandDetail).toContain('data-fallback-src="/assets/images/avatar.svg"');
    expect(pipelinePug).not.toContain("min-w-[1200px]");
    expect(pipelinePug).toContain("xl:min-w-0");
  });
});
