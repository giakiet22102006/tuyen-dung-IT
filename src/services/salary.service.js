// src/services/salary.service.js
const { Job } = require("../models");
const { USD_TO_VND_RATE = 25500 } = require("../config/constants");
const { getCityLabel } = require("../utils/labels");
const { escapeRegex } = require("../utils/securityHelpers");
const { PUBLIC_JOB_CARD_FIELDS } = require("./job.service");
const { buildPublicActiveJobFilter } = require("./job/jobSearch.helper");

const MIN_DB_SAMPLE_FOR_BLEND = 3;

// Bảng dữ liệu chuẩn mức lương thị trường IT Việt Nam năm 2026 (Đơn vị: VNĐ/tháng)
const SALARY_BENCHMARKS = {
  positions: {
    intern: { min: 4000000, median: 7000000, max: 10000000, label: "Intern" },
    fresher: { min: 8000000, median: 13000000, max: 18000000, label: "Fresher" },
    junior: { min: 14000000, median: 20000000, max: 28000000, label: "Junior" },
    middle: { min: 22000000, median: 35000000, max: 48000000, label: "Middle" },
    senior: { min: 38000000, median: 55000000, max: 80000000, label: "Senior" },
    manager: { min: 55000000, median: 80000000, max: 130000000, label: "Manager / Lead" },
  },
  skillMultipliers: {
    golang: 1.25,
    rust: 1.3,
    ai: 1.25,
    python: 1.15,
    devops: 1.2,
    kubernetes: 1.2,
    reactjs: 1.1,
    nodejs: 1.1,
    fullstack: 1.15,
    flutter: 1.1,
    java: 1.12,
  },
  cityMultipliers: {
    "ho-chi-minh": 1.05,
    "ha-noi": 1.0,
    "da-nang": 0.88,
    khac: 0.85,
  },
};

// Dùng word-boundary / alias để tránh dương tính giả (Tailwind, Rails, Blockchain, Mainframe, Email không khớp "ai")
const SKILL_MULTIPLIER_RULES = [
  { pattern: /\brust\b/i, multiplier: 1.3 },
  { pattern: /\b(golang|go)\b/i, multiplier: 1.25 },
  {
    pattern: /\b(ai|ml|llm|artificial\s*intelligence|machine\s*learning|deep\s*learning)\b/i,
    multiplier: 1.25,
  },
  { pattern: /\b(devops|sre)\b/i, multiplier: 1.2 },
  { pattern: /\b(kubernetes|k8s)\b/i, multiplier: 1.2 },
  { pattern: /\bpython\b/i, multiplier: 1.15 },
  { pattern: /\b(fullstack|full-stack|full\s+stack)\b/i, multiplier: 1.15 },
  { pattern: /\bjava\b(?!script)/i, multiplier: 1.12 },
  { pattern: /\b(reactjs|react(\.js)?)\b/i, multiplier: 1.1 },
  { pattern: /\b(nodejs|node(\.js)?)\b/i, multiplier: 1.1 },
  { pattern: /\bflutter\b/i, multiplier: 1.1 },
];

const roundHalfMillion = (val) => Math.round(val / 500000) * 500000;

function resolveSkillMultiplier(safeSkill) {
  if (!safeSkill) return 1.0;
  let multiplier = 1.0;
  for (const rule of SKILL_MULTIPLIER_RULES) {
    if (rule.pattern.test(safeSkill)) {
      multiplier = Math.max(multiplier, rule.multiplier);
    }
  }
  return multiplier;
}

function normalizeJobSalaryToVnd(rawAmount) {
  const val = Number(rawAmount);
  if (!Number.isFinite(val) || val <= 0) return null;
  // Tin tuyển dụng trên VN.ITJobs niêm yết theo USD (< 100.000); giá trị lớn hơn được hiểu đã ở đơn vị VNĐ
  return val < 100000 ? val * USD_TO_VND_RATE : val;
}

function computePercentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

function computeDbSalaryDistribution(dbJobs) {
  const mins = [];
  const mids = [];
  const maxs = [];

  for (const job of dbJobs) {
    const minVnd = normalizeJobSalaryToVnd(job.salaryMin);
    const maxVnd = normalizeJobSalaryToVnd(job.salaryMax);
    if (!minVnd && !maxVnd) continue;
    const low = minVnd || maxVnd;
    const high = maxVnd || minVnd;
    const actualLow = Math.min(low, high);
    const actualHigh = Math.max(low, high);
    mins.push(actualLow);
    mids.push((actualLow + actualHigh) / 2);
    maxs.push(actualHigh);
  }

  const matchedJobCount = mids.length;
  if (matchedJobCount < MIN_DB_SAMPLE_FOR_BLEND) {
    return { matchedJobCount, stats: null };
  }

  mins.sort((a, b) => a - b);
  mids.sort((a, b) => a - b);
  maxs.sort((a, b) => a - b);

  return {
    matchedJobCount,
    stats: {
      min: computePercentile(mins, 0.25),
      median: computePercentile(mids, 0.5),
      max: computePercentile(maxs, 0.9),
    },
  };
}

function buildSalaryQueryFilter(safePosition, posKey, safeCity, safeSkill) {
  const filter = buildPublicActiveJobFilter();
  if (SALARY_BENCHMARKS.positions[safePosition]) filter.position = safePosition;
  if (["intern", "fresher", "junior"].includes(posKey)) {
    filter.title = { $not: /\b(lead|manager|architect|senior|principal|head|director)\b/i };
  }
  if (safeCity && SALARY_BENCHMARKS.cityMultipliers[safeCity]) filter.city = safeCity;
  if (safeSkill) {
    const escapedSkill = escapeRegex(safeSkill.toLowerCase());
    if (escapedSkill) {
      filter["skills.slug"] = { $regex: escapedSkill, $options: "i" };
    }
  }
  return filter;
}

/**
 * Phân tích mức lương thực tế từ database kết hợp baseline thị trường
 */
async function getSalaryStats({ position = "junior", skill = "", city = "" }) {
  const safePosition = typeof position === "string" ? position.trim().toLowerCase() : "junior";
  const safeSkill = typeof skill === "string" ? skill.trim().slice(0, 80) : "";
  const safeCity = typeof city === "string" ? city.trim().slice(0, 50) : "";

  const posKey = SALARY_BENCHMARKS.positions[safePosition] ? safePosition : "junior";
  const base = SALARY_BENCHMARKS.positions[posKey];

  let multiplier = resolveSkillMultiplier(safeSkill);
  if (safeCity && SALARY_BENCHMARKS.cityMultipliers[safeCity]) {
    multiplier *= SALARY_BENCHMARKS.cityMultipliers[safeCity];
  }

  const filter = buildSalaryQueryFilter(safePosition, posKey, safeCity, safeSkill);
  const dbJobs = await Job.find(filter)
    .select(PUBLIC_JOB_CARD_FIELDS)
    .populate("employerId", "companyName slug logo")
    .limit(50)
    .lean();

  const estMin = roundHalfMillion(base.min * multiplier);
  const estMedian = roundHalfMillion(base.median * multiplier);
  const estMax = roundHalfMillion(base.max * multiplier);

  const dbDist = computeDbSalaryDistribution(dbJobs);
  let salaryMin = estMin;
  let salaryMedian = estMedian;
  let salaryMax = estMax;
  let dataSource = "market_benchmark";

  if (dbDist.stats) {
    dataSource = "database";
    salaryMin = roundHalfMillion(dbDist.stats.min * 0.7 + estMin * 0.3);
    salaryMedian = Math.max(salaryMin, roundHalfMillion(dbDist.stats.median * 0.7 + estMedian * 0.3));
    salaryMax = Math.max(salaryMedian, roundHalfMillion(dbDist.stats.max * 0.7 + estMax * 0.3));
  }

  return {
    position: base.label,
    skill: safeSkill || "Tất cả công nghệ",
    city: safeCity ? getCityLabel(safeCity) : "Toàn quốc",
    salaryMin,
    salaryMedian,
    salaryMax,
    multiplier,
    dataSource,
    matchedJobCount: dbDist.matchedJobCount,
    usdToVndRate: USD_TO_VND_RATE,
    sampleJobs: dbJobs.slice(0, 10),
  };
}

/**
 * So sánh mức lương của ứng viên với phân vị thị trường
 */
function evaluateSalaryRank(salaryAmount, stats) {
  if (!salaryAmount || isNaN(salaryAmount) || salaryAmount <= 0) {
    return null;
  }

  const { salaryMin, salaryMedian, salaryMax } = stats;
  let percentile = 50;
  let rankLabel = "Mức trung bình thị trường";
  let color = "text-blue-600";
  let bg = "bg-blue-50";

  if (salaryAmount <= salaryMin) {
    percentile = Math.max(10, Math.round((salaryAmount / salaryMin) * 25));
    rankLabel = "Dưới trung vị (Cần bổ sung kỹ năng hoặc xem xét tăng lương)";
    color = "text-amber-600";
    bg = "bg-amber-50";
  } else if (salaryAmount < salaryMedian) {
    percentile = Math.round(25 + ((salaryAmount - salaryMin) / (salaryMedian - salaryMin)) * 25);
    rankLabel = "Khá cạnh tranh (Mức lương tốt cho cấp bậc này)";
    color = "text-blue-600";
    bg = "bg-blue-50";
  } else if (salaryAmount === salaryMedian) {
    percentile = 50;
    rankLabel = "Đạt chuẩn trung vị thị trường IT";
    color = "text-emerald-600";
    bg = "bg-emerald-50";
  } else if (salaryAmount <= salaryMax) {
    percentile = Math.round(50 + ((salaryAmount - salaryMedian) / (salaryMax - salaryMedian)) * 40);
    rankLabel = "Mức lương Rất Tốt (Top nhân sự chất lượng cao)";
    color = "text-emerald-600";
    bg = "bg-emerald-50";
  } else {
    percentile = Math.min(99, Math.round(90 + ((salaryAmount - salaryMax) / salaryMax) * 9));
    rankLabel = "Thuộc Top 5% dẫn đầu thị trường IT";
    color = "text-purple-600";
    bg = "bg-purple-50";
  }

  return {
    amount: salaryAmount,
    percentile,
    rankLabel,
    color,
    bg,
  };
}

module.exports = {
  SALARY_BENCHMARKS,
  getSalaryStats,
  evaluateSalaryRank,
};
