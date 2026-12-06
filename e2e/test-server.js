// e2e/test-server.js
const { MongoMemoryServer } = require("mongodb-memory-server");
const bcrypt = require("bcryptjs");

const DEFAULT_PORT = Number(process.env.E2E_PORT || 3100);

let mongod = null;
let httpServer = null;

async function seedEmployerAtsFixture({ employer, candidateHash }) {
  const { Job, Candidate, Application, StoredFile } = require("../src/models");
  const { CANDIDATE_STATUS, JOB_MODERATION, APPLICATION_STATUS } = require("../src/config/constants");

  const seededJob = await Job.create({
    employerId: employer._id,
    title: "Lead DevOps Engineer",
    slug: "lead-devops-engineer",
    salaryMin: 2500,
    salaryMax: 4200,
    position: "senior",
    workingForm: "remote",
    skills: [
      { name: "Docker", slug: "docker" },
      { name: "Kubernetes", slug: "kubernetes" },
    ],
    benefits: ["Thưởng tháng 13", "MacBook Pro"],
    description: "<p>Xây dựng hạ tầng CI/CD, Kubernetes và Observability trên AWS/GCP.</p>",
    city: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
  });

  const seededCandidate = await Candidate.create({
    fullName: "Tran Thi Seeded",
    email: "seeded.candidate@vnitjobs.test",
    password: candidateHash,
    phone: "0912345678",
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    itProfile: {
      title: "Lead DevOps & SRE Engineer",
      level: "senior",
      yearsOfExperience: 6,
      skills: ["Docker", "Kubernetes", "Terraform", "AWS"],
      openToWork: true,
      preferredCity: "ho-chi-minh",
    },
  });

  const minimalPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");
  await StoredFile.create({
    key: "seeded-devops-cv.pdf",
    folder: "cv",
    contentType: "application/pdf",
    size: minimalPdf.length,
    data: minimalPdf,
  });

  const seededApplication = await Application.create({
    jobId: seededJob._id,
    employerId: employer._id,
    candidateId: seededCandidate._id,
    fullName: seededCandidate.fullName,
    email: seededCandidate.email,
    phone: seededCandidate.phone,
    cv: {
      key: "seeded-devops-cv.pdf",
      originalName: "Tran-Thi-Seeded-CV.pdf",
      size: minimalPdf.length,
    },
    coverLetter: "Ứng tuyển vị trí Lead DevOps Engineer với 6 năm kinh nghiệm Kubernetes & CI/CD.",
    status: APPLICATION_STATUS.PENDING,
  });

  return { seededJob, seededCandidate, seededApplication };
}

async function seedPrimaryAccounts({ employerHash, candidateHash, adminHash }) {
  const { Employer, Candidate, Admin } = require("../src/models");
  const { EMPLOYER_STATUS, CANDIDATE_STATUS, ADMIN_ROLES, ADMIN_STATUS } = require("../src/config/constants");

  const employer = await Employer.create({
    companyName: "TechCorp Vietnam",
    slug: "techcorp-vietnam",
    email: "hr@techcorp.test",
    password: employerHash,
    phone: "0281234567",
    city: "ha-noi",
    address: "Tầng 12, Tòa nhà TechCorp, Cầu Giấy, Hà Nội",
    companyModel: "Product",
    companySize: "50-100 nhân viên",
    workingTime: "Thứ 2 - Thứ 6",
    overtime: "Không có OT",
    description: "<p>Công ty công nghệ hàng đầu về Cloud & Backend Systems.</p>",
    status: EMPLOYER_STATUS.ACTIVE,
    isEmailVerified: true,
    approvedAt: new Date(),
  });

  const candidate = await Candidate.create({
    fullName: "Nguyen Van Candidate",
    email: "candidate@vnitjobs.test",
    password: candidateHash,
    phone: "0987654321",
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: true,
    itProfile: {
      title: "Backend Node.js Developer",
      level: "senior",
      yearsOfExperience: 5,
      skills: ["NodeJS", "TypeScript", "MongoDB"],
      openToWork: true,
      preferredCity: "ha-noi",
    },
  });

  const admin = await Admin.create({
    fullName: "E2E Super Admin",
    email: "admin@vnitjobs.test",
    password: adminHash,
    role: ADMIN_ROLES.SUPERADMIN,
    status: ADMIN_STATUS.ACTIVE,
  });

  return { employer, candidate, admin };
}

async function seedFixtures() {
  const { Employer, Job, Candidate, Admin, Application, StoredFile } = require("../src/models");
  const { JOB_MODERATION } = require("../src/config/constants");

  await Promise.all([
    Application.deleteMany({}),
    StoredFile.deleteMany({}),
    Job.deleteMany({}),
    Employer.deleteMany({}),
    Candidate.deleteMany({}),
    Admin.deleteMany({}),
  ]);

  const [employerHash, candidateHash, adminHash] = await Promise.all([
    bcrypt.hash("EmployerPass123!", 10),
    bcrypt.hash("CandidatePass123!", 10),
    bcrypt.hash("AdminPass123!", 10),
  ]);

  const { employer, candidate, admin } = await seedPrimaryAccounts({
    employerHash,
    candidateHash,
    adminHash,
  });

  const job = await Job.create({
    employerId: employer._id,
    title: "Senior Node.js Backend Engineer",
    slug: "senior-nodejs-backend-engineer",
    salaryMin: 2000,
    salaryMax: 3500,
    position: "senior",
    workingForm: "flexible",
    skills: [
      { name: "NodeJS", slug: "nodejs" },
      { name: "TypeScript", slug: "typescript" },
    ],
    benefits: ["Thưởng tháng 13", "Bảo hiểm sức khỏe cao cấp"],
    description: "<p>Thiết kế và vận hành hệ thống microservices hiệu năng cao với Node.js và MongoDB.</p>",
    city: "ha-noi",
    address: "Cầu Giấy, Hà Nội",
    employerActive: true,
    moderation: JOB_MODERATION.VISIBLE,
    deletedAt: null,
  });

  const { seededJob, seededCandidate, seededApplication } = await seedEmployerAtsFixture({
    employer,
    candidateHash,
  });

  return { employer, job, seededJob, candidate, seededCandidate, seededApplication, admin };
}

async function startTestServer({ port = DEFAULT_PORT } = {}) {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();

  process.env.NODE_ENV = "test";
  process.env.PORT = String(port);
  process.env.MONGODB_URI = uri;
  process.env.COOKIE_SECRET = process.env.COOKIE_SECRET || "e2e-cookie-secret-key-at-least-32-chars-long";
  process.env.JWT_SECRET = process.env.JWT_SECRET || "e2e-jwt-secret-key-at-least-32-chars-long";
  process.env.ADMIN_JWT_SECRET =
    process.env.ADMIN_JWT_SECRET || "e2e-admin-jwt-secret-key-at-least-32-chars";
  process.env.ADMIN_PATH = "admin";
  process.env.APP_URL = `http://127.0.0.1:${port}`;

  const { connectDB } = require("../src/config/db");
  const app = require("../src/app");

  await connectDB();
  const fixtures = await seedFixtures();

  await new Promise((resolve, reject) => {
    httpServer = app.listen(port, "127.0.0.1", () => resolve());
    httpServer.on("error", reject);
  });

  return { port, uri, fixtures, app, httpServer };
}

async function stopTestServer() {
  const { closeDB } = require("../src/config/db");
  if (httpServer) {
    if (typeof httpServer.closeIdleConnections === "function") {
      httpServer.closeIdleConnections();
    }
    await new Promise((resolve) => httpServer.close(() => resolve()));
    httpServer = null;
  }
  await closeDB();
  if (mongod) {
    await mongod.stop();
    mongod = null;
  }
}

if (require.main === module) {
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await stopTestServer();
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  startTestServer()
    .then(({ port }) => {
      process.stdout.write(`[e2e-test-server] Listening on http://127.0.0.1:${port}\n`);
    })
    .catch((err) => {
      process.stderr.write(`[e2e-test-server] Failed to start: ${err && err.stack ? err.stack : err}\n`);
      process.exit(1);
    });
}

module.exports = { startTestServer, stopTestServer };
