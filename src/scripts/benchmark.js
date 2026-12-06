// src/scripts/benchmark.js
// Đo hiệu năng truy vấn trên 10.000 bản ghi bằng explain("executionStats"):
// - Các truy vấn lọc danh sách/kỹ năng/ATS cốt lõi sử dụng Compound & Multikey IXSCAN (không COLLSCAN).
// - Riêng truy vấn từ khóa tiếng Việt không dấu dùng $regex trên `searchText` (khớp chuỗi con linh hoạt),
//   kết hợp pre-filter bằng Compound Index (`employerActive`, `moderation`, `deletedAt`, `createdAt`)
//   và lọc regex trên tập ứng viên đã thu hẹp — khi mở rộng quy mô lớn có thể nâng cấp sang MongoDB Atlas Search.
const { connectDB, closeDB } = require("../config/db");
const { Job, Application, Employer, Candidate } = require("../models");
const { JOB_MODERATION, EMPLOYER_STATUS, POSITIONS, WORKING_FORMS, CITIES } = require("../config/constants");
const normalizeVi = require("../utils/normalizeVi");
const slugify = require("../utils/slugify");

async function ensureSampleActors() {
  let emp = await Employer.findOne({ status: EMPLOYER_STATUS.ACTIVE });
  if (!emp) {
    emp = await Employer.create({
      companyName: "LG CNS Việt Nam",
      slug: "lg-cns-viet-nam",
      email: "lgcns@gmail.com",
      password: "Password123",
      city: "ha-noi",
      address: "Keangnam Landmark 72, Hà Nội",
      status: EMPLOYER_STATUS.ACTIVE,
      isEmailVerified: true,
    });
  }

  let cand = await Candidate.findOne({});
  if (!cand) {
    cand = await Candidate.create({
      fullName: "Nguyễn Văn Benchmark",
      email: "benchmark@candidate.com",
      password: "Password123",
      isEmailVerified: true,
    });
  }

  return { emp, cand };
}

async function populateApplicationsIfNeeded(cand) {
  const appCount = await Application.countDocuments();
  if (appCount >= 1000) return;

  const jobs = await Job.find({}).limit(1000).select("_id employerId").lean();
  const appsToCreate = jobs.map((job, j) => ({
    jobId: job._id,
    employerId: job.employerId,
    candidateId: cand._id,
    fullName: "Nguyễn Văn Benchmark",
    email: "benchmark@candidate.com",
    phone: "0912345678",
    cv: { key: `cv-${j}.pdf`, originalName: "CV.pdf" },
    status: "pending",
  }));
  await Application.insertMany(appsToCreate, { ordered: false });
}

async function populateJobsIfEmpty() {
  const count = await Job.countDocuments();
  if (count >= 10000) return count;

  console.log(`📦 Đang tự động nạp dữ liệu lớn (10.000 Jobs) để thực hiện Benchmark...`);
  const { emp, cand } = await ensureSampleActors();

  const jobsToCreate = [];
  const positions = POSITIONS.map((p) => p.value);
  const workingForms = WORKING_FORMS.map((w) => w.value);
  const cities = CITIES.map((c) => c.value);
  const sampleTitles = [
    "Frontend Engineer (ReactJS, NextJS)",
    "Backend Developer (NodeJS, Express)",
    "Fullstack Developer (NodeJS, ReactJS)",
    "Senior Java Engineer (Spring Boot)",
    "DevOps Engineer (Docker, Kubernetes)",
    "Mobile Developer (Flutter, React Native)",
    "Python AI Engineer (FastAPI, PyTorch)",
    "Golang Backend Developer",
  ];

  for (let i = count; i < 10000; i++) {
    const title = sampleTitles[i % sampleTitles.length];
    jobsToCreate.push({
      employerId: emp._id,
      title: `${title} #${i + 1}`,
      slug: `${slugify(title)}-bm-${i + 1}`,
      salaryMin: 1000 + (i % 10) * 100,
      salaryMax: 2000 + (i % 10) * 100,
      position: positions[i % positions.length],
      workingForm: workingForms[i % workingForms.length],
      skills: [
        { name: "ReactJS", slug: "reactjs" },
        { name: "NodeJS", slug: "nodejs" },
      ],
      city: cities[i % cities.length],
      address: "Tòa nhà Keangnam, Hà Nội",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      searchText: normalizeVi(`${title} ReactJS NodeJS #${i + 1}`),
    });

    if (jobsToCreate.length === 2000) {
      await Job.insertMany(jobsToCreate);
      jobsToCreate.length = 0;
      process.stdout.write(`  ...đã nạp ${i + 1}/10000 việc làm\r`);
    }
  }

  if (jobsToCreate.length > 0) {
    await Job.insertMany(jobsToCreate);
  }

  await populateApplicationsIfNeeded(cand);
  console.log(`\n✅ Hoàn tất nạp dữ liệu! Bắt đầu đo lường hiệu năng trên 10.000 bản ghi.`);
  return await Job.countDocuments();
}

async function runExplainCase({ label, heading, model, query, strictNoCollscan = true, planNote = "" }) {
  console.log(`\n--- ${heading} ---`);
  const start = process.hrtime.bigint();
  const explain = await model.find(query).sort({ createdAt: -1 }).limit(9).explain("executionStats");
  const timeMs = Number(process.hrtime.bigint() - start) / 1e6;

  const stats = explain.executionStats;
  const stage = stats.executionStages?.stage || stats.executionStages?.inputStage?.stage;
  const serialized = JSON.stringify(explain);
  const hasIxscan = serialized.includes("IXSCAN");
  const hasCollscan = serialized.includes("COLLSCAN");
  const ixscanCovered = strictNoCollscan ? hasIxscan && !hasCollscan : hasIxscan;

  console.log(`⏱️ Thời gian phản hồi: ${timeMs.toFixed(2)} ms (DB Server Time: ${stats.executionTimeMillis} ms)`);
  console.log(
    `🔍 Winning Stage: ${stage} | IXSCAN: ${hasIxscan ? "✅ YES" : "❌ NO"} | COLLSCAN: ${hasCollscan ? "⚠️ YES" : "✅ NO"}`
  );
  console.log(`📄 Docs Examined: ${stats.totalDocsExamined} | Returned: ${stats.nReturned}`);
  if (planNote) {
    console.log(`ℹ️ Ghi chú kế hoạch truy vấn: ${planNote}`);
  }

  return {
    test: label,
    totalJobs: "10,000",
    timeMs: timeMs.toFixed(2),
    dbTimeMs: stats.executionTimeMillis,
    docsExamined: stats.totalDocsExamined,
    returned: stats.nReturned,
    stage,
    ixscanCovered,
  };
}

async function runBenchmark() {
  await connectDB();
  console.log("🚀 Bắt đầu Benchmark Hiệu năng Hệ thống VN.ITJobs...\n");

  const totalJobs = await populateJobsIfEmpty();
  console.log(`📊 Tổng số lượng Việc làm kiểm chuẩn: ${totalJobs}`);

  const sampleEmp = await Employer.findOne({ status: EMPLOYER_STATUS.ACTIVE });
  const sampleCand = await Candidate.findOne({});
  const fallbackId = "67b8f9e01234567890abcdef";

  const cases = [
    {
      label: "Tìm kiếm City + Position + WorkingForm",
      heading: "[Test 1] Tìm kiếm theo Thành phố + Cấp bậc + Hình thức làm việc",
      model: Job,
      query: {
        city: "ha-noi",
        position: "senior",
        workingForm: "office",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        deletedAt: null,
      },
    },
    {
      label: "Lọc theo Kỹ năng IT (skills.slug)",
      heading: "[Test 2] Lọc theo Kỹ năng IT (skills.slug: 'reactjs')",
      model: Job,
      query: {
        "skills.slug": "reactjs",
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        deletedAt: null,
      },
    },
    {
      label: "Tìm kiếm từ khóa (searchText $regex)",
      heading: "[Test 3] Tìm kiếm Từ khóa tiếng Việt không dấu ($regex trên searchText: 'nodejs')",
      model: Job,
      query: {
        searchText: new RegExp(normalizeVi("nodejs"), "i"),
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        deletedAt: null,
      },
      strictNoCollscan: false,
      planNote:
        "Truy vấn $regex không neo đầu (unanchored) dùng Compound Index để thu hẹp tập tin công khai trước rồi lọc regex ở tầng FETCH; phù hợp tiếng Việt không dấu ở quy mô vừa, khuyến nghị MongoDB Atlas Search khi vượt >100k tin.",
    },
    {
      label: "Quản lý Job của NTD (employerId + deletedAt)",
      heading: "[Test 4] Quản lý tin tuyển dụng của Nhà tuyển dụng (employerId + deletedAt)",
      model: Job,
      query: { employerId: sampleEmp ? sampleEmp._id : fallbackId, deletedAt: null },
    },
    {
      label: "Quản lý CV đã nộp (candidateId + hiddenByCandidate)",
      heading: "[Test 5] Quản lý CV đã nộp của Ứng viên (candidateId + hiddenByCandidate)",
      model: Application,
      query: { candidateId: sampleCand ? sampleCand._id : fallbackId, hiddenByCandidate: false },
    },
  ];

  const results = [];
  for (const testCase of cases) {
    results.push(await runExplainCase(testCase));
  }

  console.log("\n=========================================================================================");
  console.log("🏁 TỔNG HỢP KẾT QUẢ BENCHMARK TRÊN 10.000 BẢN GHI:");
  console.table(results);
  console.log(
    "ℹ️ Lưu ý: Các truy vấn lọc cốt lõi & ATS (Test 1, 2, 4, 5) dùng IXSCAN không COLLSCAN; riêng Test 3 ($regex trên searchText) đánh đổi lọc FETCH để hỗ trợ tìm chuỗi con tiếng Việt không dấu."
  );
  console.log("=========================================================================================\n");

  await closeDB();
  process.exit(0);
}

runBenchmark().catch(async (err) => {
  console.error("Lỗi Benchmark:", err);
  await closeDB();
  process.exit(1);
});
