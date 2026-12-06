// src/services/aiTools.service.js
// Bộ công cụ truy vấn dữ liệu thực tế dùng chung cho MCP Server (/mcp) và Trợ lý AI (/api/chat-assistant)
const { Type } = require("@google/genai");
const {
  getTotalPublicJobsCount,
  getTopEmployers,
  searchJobs,
  getCompanyDetails,
  getJobDetails,
} = require("./job.service");
const { getSalaryStats } = require("./salary.service");
const formatSalary = require("../utils/formatSalary");
const { Employer } = require("../models");
const { EMPLOYER_STATUS } = require("../config/constants");
const env = require("../config/env");
const { escapeRegex } = require("../utils/securityHelpers");

const SITE_BASE_URL = String(env.APP_URL || "").replace(/\/+$/, "");

const TOOLS_MANIFEST = [
  {
    name: "search_jobs",
    description:
      "Tìm kiếm việc làm IT thật đang mở trên VN.ITJobs theo từ khóa, công ty, kỹ năng, thành phố, cấp bậc, hình thức làm việc hoặc đãi ngộ.",
    inputSchema: {
      type: "object",
      properties: {
        keyword: {
          type: "string",
          description: "Từ khóa tìm kiếm (ví dụ: ReactJS, Python, Golang, AI Engineer, CGV)",
        },
        company: {
          type: "string",
          description: "Tên công ty hoặc slug công ty (ví dụ: CGV, Techcombank, fpt-software-a8d281)",
        },
        city: {
          type: "string",
          enum: ["ha-noi", "ho-chi-minh", "da-nang", "khac"],
          description: "Thành phố hoặc địa điểm làm việc",
        },
        skill: {
          type: "string",
          description: "Slug kỹ năng công nghệ (ví dụ: reactjs, nodejs, python, docker, golang, machine-learning)",
        },
        position: {
          type: "string",
          enum: ["intern", "fresher", "junior", "middle", "senior", "manager"],
          description: "Cấp bậc vị trí",
        },
        workingForm: {
          type: "string",
          enum: ["office", "remote", "flexible"],
          description: "Hình thức làm việc",
        },
        benefit: {
          type: "string",
          enum: ["macbook", "salary13", "hybrid", "insurance", "paid_ot", "training", "annual_leave"],
          description: "Đãi ngộ IT",
        },
        salaryRange: {
          type: "string",
          enum: ["under_1000", "1000_2000", "2000_3000", "over_3000", "negotiable"],
          description: "Khoảng mức lương (USD/tháng hoặc thương lượng)",
        },
        sort: {
          type: "string",
          enum: ["newest", "salary_desc", "popular"],
          description: "Tiêu chí sắp xếp kết quả",
        },
        limit: {
          type: "number",
          description: "Số lượng công việc trả về (mặc định: 9, tối đa: 20)",
        },
      },
    },
  },
  {
    name: "get_job_details",
    description:
      "Lấy thông tin chi tiết đầy đủ của một công việc IT thật theo slug định danh (mô tả, yêu cầu kỹ năng, quyền lợi, mức lương, thông tin nhà tuyển dụng).",
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description: "Slug định danh việc làm (ví dụ: data-scientist-ai-engineer-6a88b1)",
        },
      },
      required: ["slug"],
    },
  },
  {
    name: "get_company_details",
    description:
      "Lấy thông tin chi tiết một công ty IT và toàn bộ danh sách việc làm đang mở của công ty đó theo slug hoặc tên công ty (ví dụ: CGV, Techcombank, FPT Software).",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Slug của công ty (nếu có)" },
        companyName: { type: "string", description: "Tên công ty cần tra cứu (ví dụ: CGV, VNG, MoMo)" },
      },
    },
  },
  {
    name: "calculate_salary",
    description:
      "Tra cứu báo cáo và ước lượng mức lương IT chuẩn thị trường Việt Nam dựa trên vị trí, kỹ năng công nghệ và khu vực.",
    inputSchema: {
      type: "object",
      properties: {
        position: {
          type: "string",
          enum: ["intern", "fresher", "junior", "middle", "senior", "manager"],
          description: "Cấp bậc làm việc",
        },
        skill: {
          type: "string",
          description: "Kỹ năng chính (ví dụ: golang, rust, python, ai, reactjs, devops, flutter)",
        },
        city: {
          type: "string",
          enum: ["ha-noi", "ho-chi-minh", "da-nang", "khac"],
          description: "Thành phố (ha-noi, ho-chi-minh, da-nang)",
        },
      },
    },
  },
  {
    name: "list_companies",
    description:
      "Lấy danh sách các nhà tuyển dụng công nghệ đang hoạt động có nhiều cơ hội việc làm nhất trên VN.ITJobs.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Số lượng công ty (mặc định: 9, tối đa: 20)" },
      },
    },
  },
  {
    name: "get_platform_info",
    description:
      "Lấy thông tin tổng quan về nền tảng VN.ITJobs, số lượng việc làm mở, các bộ lọc thực tế của trang /search và tài nguyên công khai.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatJobSummary(j) {
  return {
    id: j._id ? String(j._id) : undefined,
    title: j.title,
    slug: j.slug,
    companyName: j.employerId?.companyName || "Ẩn danh",
    companySlug: j.employerId?.slug || "",
    city: j.city,
    position: j.position,
    workingForm: j.workingForm,
    salaryMin: j.salaryMin,
    salaryMax: j.salaryMax,
    salaryFormatted: formatSalary(j.salaryMin, j.salaryMax),
    skills: (j.skills || []).map((s) => s.name),
    benefits: j.benefits || [],
    url: `${SITE_BASE_URL}/jobs/${j.slug}`,
  };
}

/**
 * Chuyển JSON Schema sang định dạng Gemini FunctionDeclaration (@google/genai)
 */
function mapSchemaToGemini(schema) {
  if (!schema || typeof schema !== "object") return { type: Type.STRING };
  if (schema.type === "number" || schema.type === "integer") {
    return { type: Type.NUMBER, description: schema.description };
  }
  if (schema.type === "boolean") {
    return { type: Type.BOOLEAN, description: schema.description };
  }
  if (schema.type === "object") {
    const props = {};
    for (const [k, v] of Object.entries(schema.properties || {})) {
      props[k] = mapSchemaToGemini(v);
    }
    const out = { type: Type.OBJECT, properties: props };
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = schema.required;
    }
    return out;
  }
  const out = { type: Type.STRING, description: schema.description };
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    out.enum = schema.enum;
  }
  return out;
}

function getGeminiFunctionDeclarations() {
  return TOOLS_MANIFEST.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: mapSchemaToGemini(tool.inputSchema),
  }));
}

function boundString(value, maxLen = 120) {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

function clampLimit(value, defaultVal = 9, min = 1, max = 20) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return defaultVal;
  return Math.min(Math.max(Math.trunc(num), min), max);
}

async function resolveEmployerByNameOrSlug(queryStr) {
  const q = boundString(queryStr, 120);
  if (!q) return null;

  let emp = await Employer.findOne({
    slug: q,
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  })
    .select("companyName slug city address companyModel companySize workingTime overtime")
    .lean();

  if (!emp) {
    emp = await Employer.findOne({
      companyName: { $regex: escapeRegex(q), $options: "i" },
      status: EMPLOYER_STATUS.ACTIVE,
      deletedAt: null,
    })
      .select("companyName slug city address companyModel companySize workingTime overtime")
      .lean();
  }
  return emp;
}

async function runPaginatedJobSearch(queryObj, limit) {
  const firstPage = await searchJobs(queryObj);
  const collected = [...(firstPage?.jobs || [])];
  const totalItems = firstPage?.pagination?.totalItems || collected.length;
  const pageSize = collected.length;

  // Khi limit > JOBS_PER_PAGE (9) và còn thêm trang, gom thêm các trang kế tiếp (tối đa 20 job)
  if (limit > pageSize && pageSize > 0 && totalItems > collected.length) {
    const neededPages = Math.min(Math.ceil(Math.min(limit, totalItems) / pageSize), 3);
    const extraQueries = [];
    for (let page = 2; page <= neededPages; page += 1) {
      extraQueries.push(searchJobs({ ...queryObj, page }));
    }
    const extraResults = await Promise.all(extraQueries);
    for (const res of extraResults) {
      if (res && Array.isArray(res.jobs)) {
        collected.push(...res.jobs);
      }
    }
  }

  return {
    totalItems,
    jobs: collected.slice(0, limit).map(formatJobSummary),
  };
}

async function handleSearchJobs(safeArgs) {
  const limit = clampLimit(safeArgs.limit, 9, 1, 20);
  const keyword = boundString(safeArgs.keyword, 200);
  const company = boundString(safeArgs.company, 120);
  const filters = {
    city: boundString(safeArgs.city, 120),
    skill: boundString(safeArgs.skill, 120),
    position: boundString(safeArgs.position, 120),
    workingForm: boundString(safeArgs.workingForm, 120),
    benefit: boundString(safeArgs.benefit, 120),
  };
  const salaryRange = boundString(safeArgs.salaryRange, 40);
  const sort = boundString(safeArgs.sort, 40);
  if (salaryRange) filters.salaryRange = salaryRange;
  if (sort) filters.sort = sort;

  let resolvedCompanySlug = "";
  if (company) {
    const emp = await resolveEmployerByNameOrSlug(company);
    if (!emp) return { totalItems: 0, jobs: [] };
    resolvedCompanySlug = emp.slug;
  }

  const primaryResult = await runPaginatedJobSearch(
    { keyword, ...filters, company: resolvedCompanySlug },
    limit
  );

  // Nếu keyword là tên công ty (vd "CGV") mà kết quả theo từ khóa rỗng
  if (primaryResult.jobs.length === 0 && keyword && !resolvedCompanySlug) {
    const matchedEmp = await resolveEmployerByNameOrSlug(keyword);
    if (matchedEmp) {
      return runPaginatedJobSearch({ ...filters, company: matchedEmp.slug }, limit);
    }
  }

  return primaryResult;
}

function formatCompanySnapshot(emp) {
  if (!emp) {
    return { id: undefined, name: "Ẩn danh", slug: "", address: "", city: "", companyUrl: "" };
  }
  return {
    id: emp._id ? String(emp._id) : undefined,
    name: emp.companyName || "Ẩn danh",
    slug: emp.slug || "",
    address: emp.address || "",
    city: emp.city || "",
    companyUrl: emp.slug ? `${SITE_BASE_URL}/companies/${emp.slug}` : "",
  };
}

async function handleGetJobDetails(safeArgs) {
  if (typeof safeArgs.slug !== "string" || !safeArgs.slug.trim()) {
    throw new Error("Tham số 'slug' là bắt buộc và phải là chuỗi hợp lệ.");
  }
  const cleanSlug = boundString(safeArgs.slug, 200);
  const result = await getJobDetails(cleanSlug);
  const job = result && result.job ? result.job : null;
  if (!job) {
    throw new Error(`Không tìm thấy công việc với slug: ${cleanSlug}`);
  }

  const company = formatCompanySnapshot(job.employerId);
  return {
    id: String(job._id),
    title: job.title,
    slug: job.slug,
    company,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    salaryFormatted: formatSalary(job.salaryMin, job.salaryMax),
    position: job.position,
    workingForm: job.workingForm,
    city: job.city,
    address: job.address || company.address,
    skills: (job.skills || []).map((s) => s.name),
    benefits: job.benefits || [],
    description: stripHtml(job.description).slice(0, 1500),
    url: `${SITE_BASE_URL}/jobs/${job.slug}`,
  };
}

async function handleGetCompanyDetails(safeArgs) {
  let companySlug = boundString(safeArgs.slug, 200);
  const companyName = boundString(safeArgs.companyName, 120);
  if (!companySlug && companyName) {
    const emp = await resolveEmployerByNameOrSlug(companyName);
    if (emp) companySlug = emp.slug;
  }
  if (!companySlug) {
    return { found: false, message: "Không tìm thấy công ty phù hợp trong hệ thống." };
  }
  const data = await getCompanyDetails(companySlug);
  if (!data || !data.company) {
    return { found: false, message: "Không tìm thấy công ty phù hợp trong hệ thống." };
  }
  const c = data.company;
  return {
    found: true,
    company: {
      name: c.companyName,
      slug: c.slug,
      city: c.city,
      address: c.address,
      companyModel: c.companyModel,
      companySize: c.companySize,
      workingTime: c.workingTime,
      overtime: c.overtime,
      url: `${SITE_BASE_URL}/companies/${c.slug}`,
    },
    openJobsCount: (data.jobs || []).length,
    jobs: (data.jobs || []).map(formatJobSummary),
  };
}

async function handleCalculateSalary(safeArgs) {
  const safePos = boundString(safeArgs.position, 40) || "junior";
  const safeSkill = boundString(safeArgs.skill, 80);
  const safeCity = boundString(safeArgs.city, 50);
  const stats = await getSalaryStats({
    position: safePos,
    skill: safeSkill,
    city: safeCity,
  });
  return {
    query: { position: safePos, skill: safeSkill, city: safeCity },
    salaryBenchmark: stats,
  };
}

async function handleListCompanies(safeArgs) {
  const limit = clampLimit(safeArgs.limit, 9, 1, 20);
  const employers = await getTopEmployers(limit);
  return {
    total: employers.length,
    companies: employers.map((emp) => ({
      id: String(emp._id),
      name: emp.companyName,
      slug: emp.slug,
      city: emp.city,
      openJobsCount: emp.jobCount || 0,
      url: `${SITE_BASE_URL}/companies/${emp.slug}`,
    })),
  };
}

async function handleGetPlatformInfo() {
  const totalJobs = await getTotalPublicJobsCount();
  return {
    platform: "VN.ITJobs",
    tagline: "Nền tảng tuyển dụng IT và Việc làm Developer hàng đầu Việt Nam",
    totalActiveJobs: totalJobs,
    supportedSearchFilters: [
      "keyword (từ khóa)",
      "city (ha-noi, ho-chi-minh, da-nang, khac)",
      "position (intern, fresher, junior, middle, senior, manager)",
      "workingForm (office, remote, flexible)",
      "benefit (macbook, salary13, hybrid, insurance, paid_ot, training, annual_leave)",
      "skill (slug kỹ năng)",
      "salaryRange (under_1000, 1000_2000, 2000_3000, over_3000, negotiable)",
      "sort (newest, salary_desc, popular)",
    ],
    links: {
      website: SITE_BASE_URL,
      search: `${SITE_BASE_URL}/search`,
      salary: `${SITE_BASE_URL}/salary`,
      companies: `${SITE_BASE_URL}/companies`,
      docs: `${SITE_BASE_URL}/docs`,
      llms: `${SITE_BASE_URL}/llms.txt`,
      mcpManifest: `${SITE_BASE_URL}/.well-known/mcp`,
      openapi: `${SITE_BASE_URL}/openapi.json`,
    },
  };
}

const TOOL_HANDLERS = {
  search_jobs: handleSearchJobs,
  get_job_details: handleGetJobDetails,
  get_company_details: handleGetCompanyDetails,
  calculate_salary: handleCalculateSalary,
  list_companies: handleListCompanies,
  get_platform_info: handleGetPlatformInfo,
};

async function executeTool(name, args = {}) {
  const handler = Object.prototype.hasOwnProperty.call(TOOL_HANDLERS, name)
    ? TOOL_HANDLERS[name]
    : null;
  if (!handler) {
    throw new Error(`Tool không tồn tại: ${name}`);
  }
  const safeArgs = args && typeof args === "object" ? args : {};
  return handler(safeArgs);
}

module.exports = {
  TOOLS_MANIFEST,
  getGeminiFunctionDeclarations,
  executeTool,
  stripHtml,
};
