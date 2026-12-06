// src/controllers/client/salary.controller.js
const salaryService = require("../../services/salary.service");
const { Skill } = require("../../models");
const { POSITIONS, CITIES } = require("../../config/constants");
const { wantsMarkdown } = require("../../utils/securityHelpers");
const formatSalary = require("../../utils/formatSalary");
const { grossToNet, netToGross } = require("../../utils/grossNetCalculator");

function buildSalaryBenchmarkMarkdown({ stats, evaluation, levelRows }) {
  const fmtM = (v) => `${((v || 0) / 1000000).toFixed(1)} triệu VNĐ/tháng`;
  const sourceLabel =
    stats.dataSource === "database"
      ? `Dữ liệu thực tế từ DB (${stats.matchedJobCount} tin tuyển dụng, tỷ giá ${stats.usdToVndRate} VNĐ/USD)`
      : `Ước tính thị trường IT Việt Nam 2026 (hệ số x${(stats.multiplier || 1).toFixed(2)})`;

  const lines = [
    "# VN.ITJobs Salary Benchmarking — Báo Cáo Mức Lương IT Việt Nam 2026",
    "",
    `- **Cấp bậc:** ${stats.position}`,
    `- **Kỹ năng / Công nghệ:** ${stats.skill}`,
    `- **Khu vực:** ${stats.city}`,
    `- **Nguồn dữ liệu:** ${sourceLabel}`,
    "",
    "## Thang lương tham khảo",
    `- **Khởi điểm (Min):** ${fmtM(stats.salaryMin)}`,
    `- **Trung vị (Median):** ${fmtM(stats.salaryMedian)}`,
    `- **Cao nhất (Max):** ${fmtM(stats.salaryMax)}`,
  ];

  if (evaluation) {
    lines.push(
      "",
      "## Đánh giá phân vị cá nhân",
      `- **Mức lương hiện tại:** ${evaluation.amount.toLocaleString("vi-VN")} VNĐ/tháng`,
      `- **Phân vị:** Cao hơn **${evaluation.percentile}%** thị trường (${evaluation.rankLabel})`
    );
  }

  if (Array.isArray(levelRows) && levelRows.length > 0) {
    lines.push("", "## Lộ trình lương theo cấp bậc", "| Cấp bậc | Khởi điểm | Trung vị | Cao nhất |", "|---|---|---|---|");
    for (const row of levelRows) {
      lines.push(`| ${row.label} | ${fmtM(row.min)} | ${fmtM(row.median)} | ${fmtM(row.max)} |`);
    }
  }

  if (Array.isArray(stats.sampleJobs) && stats.sampleJobs.length > 0) {
    lines.push("", "## Việc làm đang mở tương ứng");
    for (const job of stats.sampleJobs) {
      const comp = job.employerId?.companyName || "Công ty IT";
      lines.push(`- **${job.title}** — ${comp} (${formatSalary(job.salaryMin, job.salaryMax)}) — /jobs/${job.slug}`);
    }
  }

  lines.push("", "---", "API JSON: `/api/salary/calculate` | Tìm việc làm: `/search`");
  return lines.join("\n");
}

/**
 * Parse mức lương người dùng nhập (VNĐ/tháng). Trả về { value, error }.
 * - Chấp nhận "25000000", "25.000.000", "25,000,000", "25 000 000"
 * - Từ chối số âm, số thập phân lẻ, chữ lẫn số (không còn replace(/\D/g,"") làm -25M thành +25M)
 */
function parseSalaryInput(raw) {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first === undefined || first === null || String(first).trim() === "") {
    return { value: null, error: null };
  }
  const str = String(first).trim();
  if (str.startsWith("-")) {
    return { value: null, error: "Mức lương không được là số âm." };
  }
  // Dấu . , khoảng trắng chỉ hợp lệ khi là dấu ngăn cách nhóm 3 chữ số
  const grouped = /^\d{1,3}([.,\s]\d{3})+$/.test(str);
  const plain = /^\d+$/.test(str);
  if (!grouped && !plain) {
    return { value: null, error: "Mức lương không hợp lệ. Vui lòng nhập số nguyên (VNĐ/tháng)." };
  }
  const value = parseInt(str.replace(/[.,\s]/g, ""), 10);
  if (!Number.isFinite(value) || value <= 0) {
    return { value: null, error: "Mức lương phải lớn hơn 0." };
  }
  if (value > 10000000000) {
    return { value: null, error: "Mức lương vượt quá giới hạn cho phép." };
  }
  return { value, error: null };
}

function pickFirstQueryParam(v, def = "") {
  const first = Array.isArray(v) ? v[0] : v;
  return typeof first === "string" ? first : def;
}

/**
 * Hiển thị trang Tra cứu & So sánh Lương IT
 */
async function renderSalaryBenchmark(req, res) {
  res.vary("Accept");
  const position = pickFirstQueryParam(req.query.position, "junior");
  const skill = pickFirstQueryParam(req.query.skill);
  const city = pickFirstQueryParam(req.query.city);
  const { value: parsedSalary, error: salaryError } = parseSalaryInput(req.query.salary);

  const stats = await salaryService.getSalaryStats({
    position,
    skill,
    city,
  });

  const evaluation = parsedSalary
    ? salaryService.evaluateSalaryRank(parsedSalary, stats)
    : null;

  // Bảng lộ trình lương theo cấp bậc, nhân hệ số kỹ năng/khu vực đang chọn (QA-P02)
  const roundHalfMillion = (v) => Math.round(v / 500000) * 500000;
  const levelRows = Object.entries(salaryService.SALARY_BENCHMARKS.positions).map(([key, b]) => ({
    key,
    label: b.label,
    min: roundHalfMillion(b.min * (stats.multiplier || 1)),
    median: roundHalfMillion(b.median * (stats.multiplier || 1)),
    max: roundHalfMillion(b.max * (stats.multiplier || 1)),
  }));

  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildSalaryBenchmarkMarkdown({ stats, evaluation, levelRows }));
  }

  // Lấy danh sách kỹ năng phổ biến để gợi ý
  const popularSkills = await Skill.find({}).limit(12).lean();

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/salary-benchmark", {
    title: "Tra Cứu & So Sánh Mức Lương IT 2026 | VN.ITJobs",
    stats,
    evaluation,
    salaryError,
    levelRows,
    query: {
      position,
      skill,
      city,
      salary: parsedSalary,
    },
    positions: POSITIONS,
    cities: CITIES,
    popularSkills,
  });
}

/**
 * API tính toán mức lương (trả về JSON)
 */
async function getSalaryApi(req, res) {
  const position = pickFirstQueryParam(req.query.position, "junior");
  const skill = pickFirstQueryParam(req.query.skill);
  const city = pickFirstQueryParam(req.query.city);
  const { value: parsedSalary, error: salaryError } = parseSalaryInput(req.query.salary);

  if (salaryError) {
    return res.status(400).json({ success: false, message: salaryError });
  }

  const stats = await salaryService.getSalaryStats({ position, skill, city });
  const evaluation = parsedSalary
    ? salaryService.evaluateSalaryRank(parsedSalary, stats)
    : null;

  return res.json({
    success: true,
    stats,
    evaluation,
  });
}

function parsePositiveNumber(raw, { allowDecimal = false, max = 10_000_000_000 } = {}) {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first === undefined || first === null || String(first).trim() === "") {
    return { value: null, error: null };
  }
  const str = String(first).trim();
  if (str.startsWith("-")) {
    return { value: null, error: "Giá trị không được là số âm." };
  }
  const cleaned = allowDecimal ? str.replace(/[\s,]/g, "") : str.replace(/[.,\s]/g, "");
  const pattern = allowDecimal ? /^\d+(\.\d{1,2})?$/ : /^\d+$/;
  if (!pattern.test(cleaned)) {
    return { value: null, error: "Giá trị số không hợp lệ." };
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0 || value > max) {
    return { value: null, error: "Giá trị nằm ngoài phạm vi hợp lệ." };
  }
  return { value, error: null };
}

/**
 * API tính chuyển đổi lương Gross <-> Net Việt Nam
 * GET /api/salary/gross-net?amount=30000000&direction=gross_to_net&dependents=0&region=1&currency=VND
 */
async function getGrossNetApi(req, res) {
  const rawDirection = pickFirstQueryParam(req.query.direction || req.query.mode, "gross_to_net");
  const direction = rawDirection === "net_to_gross" ? "net_to_gross" : "gross_to_net";
  const rawCurrency = pickFirstQueryParam(req.query.currency, "VND").toUpperCase();
  const currency = rawCurrency === "USD" ? "USD" : "VND";

  const { value: amount, error: amountError } = parsePositiveNumber(req.query.amount, {
    allowDecimal: currency === "USD",
    max: currency === "USD" ? 500_000 : 10_000_000_000,
  });
  if (amountError || !amount) {
    return res.status(400).json({
      success: false,
      message: amountError || "Vui lòng nhập mức lương hợp lệ lớn hơn 0.",
    });
  }

  const rawRegion = pickFirstQueryParam(req.query.region, "1");
  const region = Number(rawRegion);
  if (![1, 2, 3, 4].includes(region)) {
    return res.status(400).json({
      success: false,
      message: "Vùng lương tối thiểu không hợp lệ (chỉ chấp nhận 1, 2, 3 hoặc 4).",
    });
  }

  const rawDeps = pickFirstQueryParam(req.query.dependents, "0");
  const dependents = Math.max(0, Math.min(20, parseInt(rawDeps, 10) || 0));

  const { value: insuranceSalary, error: insError } = parsePositiveNumber(
    req.query.insuranceSalary,
    { allowDecimal: false, max: 10_000_000_000 }
  );
  if (insError) {
    return res.status(400).json({
      success: false,
      message: "Mức lương đóng bảo hiểm không hợp lệ.",
    });
  }

  const options = { dependents, region, currency, insuranceSalary };
  const result =
    direction === "net_to_gross" ? netToGross(amount, options) : grossToNet(amount, options);

  return res.json({
    success: true,
    direction,
    currency,
    result,
  });
}

module.exports = {
  renderSalaryBenchmark,
  getSalaryApi,
  getGrossNetApi,
  parseSalaryInput,
};
