// src/controllers/client/clientJobs.controller.js
const {
  getTotalPublicJobsCount,
  searchJobs,
  getJobDetails,
  getSimilarJobs,
  pickFirstString,
  normalizeFilterArray,
} = require("../../services/job.service");
const {
  escapeHtml,
  htmlToPlainText,
  wantsJson: checkWantsJson,
  getSafeBackRedirect,
} = require("../../utils/securityHelpers");
const { getCityLabel } = require("../../utils/labels");
const { getAutocompleteSuggestions } = require("../../services/fuzzySearch.service");
const {
  CITIES,
  POSITIONS,
  WORKING_FORMS,
  BENEFITS,
  SALARY_RANGES,
  JOB_SORT_OPTIONS,
  JOB_REPORT_REASONS,
  JOB_MODERATION,
} = require("../../config/constants");
const { Job, Application, Candidate, Feedback } = require("../../models");
const { getCompanyMapData } = require("../../utils/googleMaps");
const env = require("../../config/env");
const logger = require("../../utils/logger");

const VALID_SALARY_RANGES = new Set(SALARY_RANGES.map((s) => s.value));
const VALID_SORT_OPTIONS = new Set(JOB_SORT_OPTIONS.map((s) => s.value));
const POSTED_WITHIN_OPTIONS = [
  { value: "24h", label: "24 giờ qua" },
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
];
const VALID_POSTED_WITHIN = new Set(POSTED_WITHIN_OPTIONS.map((o) => o.value));
const REPORT_REASON_MAP = new Map(JOB_REPORT_REASONS.map((r) => [r.value, r.label]));

// Xác định tiêu đề hiển thị an toàn chống Reflected XSS
function buildSearchTitle({
  totalItems,
  isFuzzyApplied,
  suggestedKeyword,
  benefit,
  skill,
  skillList,
  keyword,
  city,
}) {
  if (isFuzzyApplied) {
    return `${totalItems} việc làm cho từ khóa gợi ý <span class="text-[#0088FF]">"${escapeHtml(suggestedKeyword)}"</span>`;
  }
  if (benefit) {
    const foundBenefit = BENEFITS.find((b) => b.value === benefit);
    return `${totalItems} việc làm có đãi ngộ <span class="text-[#0088FF]">"${escapeHtml(foundBenefit ? foundBenefit.label : benefit)}"</span>`;
  }
  if (Array.isArray(skillList) && skillList.length > 1) {
    return `${totalItems} việc làm <span class="text-[#0088FF]">${escapeHtml(skillList.join(", "))}</span>`;
  }
  if (skill) {
    return `${totalItems} việc làm <span class="text-[#0088FF]">${escapeHtml(skill)}</span>`;
  }
  if (keyword) {
    return `${totalItems} việc làm cho từ khóa <span class="text-[#0088FF]">"${escapeHtml(keyword)}"</span>`;
  }
  if (city) {
    const foundCity = CITIES.find((c) => c.value === city);
    return `${totalItems} việc làm tại <span class="text-[#0088FF]">${escapeHtml(foundCity ? foundCity.label : city)}</span>`;
  }
  return `${totalItems} việc làm IT`;
}

// Express parse ?a=1&a=2 thành mảng => chuẩn hóa về chuỗi đầu tiên để render an toàn (QA-B11)
function parseSearchQuery(query) {
  const rawSalaryRange = pickFirstString(query.salaryRange);
  const rawSort = pickFirstString(query.sort);
  const rawPostedWithin = pickFirstString(query.postedWithin);
  const rawHideApplied = pickFirstString(query.hideApplied);
  const skillList = normalizeFilterArray(query.skill);
  return {
    city: pickFirstString(query.city) || "",
    keyword: pickFirstString(query.keyword) || "",
    skill: skillList[0] || "",
    position: pickFirstString(query.position) || "",
    workingForm: pickFirstString(query.workingForm) || "",
    benefit: pickFirstString(query.benefit) || "",
    company: pickFirstString(query.company) || "",
    salaryRange: VALID_SALARY_RANGES.has(rawSalaryRange) ? rawSalaryRange : "",
    postedWithin: VALID_POSTED_WITHIN.has(rawPostedWithin) ? rawPostedWithin : "",
    hideApplied: rawHideApplied === "1" || rawHideApplied === "true",
    sort: VALID_SORT_OPTIONS.has(rawSort) ? rawSort : "newest",
    exact: pickFirstString(query.exact) === "true",
    skillList,
  };
}

function validateReportBody(body) {
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!REPORT_REASON_MAP.has(reason)) {
    return { error: "Vui lòng chọn lý do báo cáo hợp lệ." };
  }
  const details = typeof body.details === "string" ? body.details.trim() : "";
  if (details.length > 2000) {
    return { error: "Mô tả chi tiết tối đa 2.000 ký tự." };
  }
  const reasonLabel = REPORT_REASON_MAP.get(reason);
  const content = details ? `[${reasonLabel}]\n${details}` : `[${reasonLabel}]`;
  return { content: content.slice(0, 3000) };
}

function resolveReportContact(body, user) {
  if (user) {
    return {
      contactEmail: String(user.email || "").slice(0, 254),
      contactName: String(user.fullName || user.companyName || "").slice(0, 120),
    };
  }
  return {
    contactEmail: typeof body.contactEmail === "string" ? body.contactEmail.trim().slice(0, 254) : "",
    contactName: typeof body.contactName === "string" ? body.contactName.trim().slice(0, 120) : "",
  };
}

const renderSearch = async (req, res) => {
  const params = parseSearchQuery(req.query);
  const isCandidate = req.role === "candidate" && Boolean(req.user);

  let excludeJobIds = [];
  if (isCandidate && params.hideApplied) {
    const appliedApps = await Application.find({ candidateId: req.user._id })
      .select("jobId")
      .lean();
    excludeJobIds = appliedApps.map((a) => a.jobId).filter(Boolean);
  }

  const [searchResult, totalPublicJobs] = await Promise.all([
    searchJobs(req.query, { excludeJobIds }),
    getTotalPublicJobsCount(),
  ]);

  const topSkills = (res.locals.menuData && res.locals.menuData.skills) || [];
  const {
    jobs,
    pagination,
    isFuzzyApplied,
    originalKeyword,
    suggestedKeyword,
    didYouMean,
  } = searchResult;

  const searchTitle = buildSearchTitle({
    totalItems: pagination.totalItems,
    isFuzzyApplied,
    suggestedKeyword,
    benefit: params.benefit,
    skill: params.skill,
    skillList: params.skillList,
    keyword: params.keyword,
    city: params.city,
  });

  res.render("pages/search", {
    title: "Kết quả tìm kiếm - VN.ITJobs",
    searchTitle,
    jobs,
    pagination,
    totalPublicJobs,
    topSkills,
    cities: CITIES,
    positions: POSITIONS,
    workingForms: WORKING_FORMS,
    benefits: BENEFITS,
    salaryRanges: SALARY_RANGES,
    postedWithinOptions: POSTED_WITHIN_OPTIONS,
    sortOptions: JOB_SORT_OPTIONS,
    selectedCity: params.city,
    selectedPosition: params.position,
    selectedWorkingForm: params.workingForm,
    selectedBenefit: params.benefit,
    selectedCompany: params.company,
    selectedSalaryRange: params.salaryRange,
    selectedPostedWithin: params.postedWithin,
    hideApplied: Boolean(isCandidate && params.hideApplied),
    canHideApplied: isCandidate,
    selectedSort: params.sort,
    keyword: params.keyword,
    selectedSkill: params.skill,
    selectedSkills: params.skillList,
    isFuzzyApplied: Boolean(isFuzzyApplied),
    originalKeyword: originalKeyword || "",
    suggestedKeyword: suggestedKeyword || "",
    didYouMean: didYouMean || "",
    exact: params.exact,
  });
};

function buildJobPostingSalarySchema(job) {
  if (!job.salaryMin && !job.salaryMax) return null;
  const value = { "@type": "QuantitativeValue", unitText: "MONTH" };
  if (job.salaryMin) value.minValue = Number(job.salaryMin);
  if (job.salaryMax) value.maxValue = Number(job.salaryMax);
  return { "@type": "MonetaryAmount", currency: "USD", value };
}

function buildJobPostingOrgSchema(company, baseUrl) {
  const org = {
    "@type": "Organization",
    name: company?.companyName || "VN.ITJobs Employer",
  };
  if (company?.slug) {
    org.sameAs = `${baseUrl}/companies/${company.slug}`;
  }
  return org;
}

function buildJobPostingJsonLd(job, company, appBaseUrl) {
  const baseUrl = String(appBaseUrl || "").replace(/\/+$/, "");
  const plainDesc = htmlToPlainText(job.description || job.title || "").slice(0, 5000);
  const cityLabel = job.city ? getCityLabel(job.city) : "Việt Nam";
  const schema = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: plainDesc || job.title,
    datePosted: new Date(job.createdAt || Date.now()).toISOString(),
    employmentType: job.position === "intern" ? "INTERN" : "FULL_TIME",
    hiringOrganization: buildJobPostingOrgSchema(company, baseUrl),
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        streetAddress: job.address || company?.address || cityLabel,
        addressLocality: cityLabel,
        addressCountry: "VN",
      },
    },
  };
  if (job.deadline) schema.validThrough = new Date(job.deadline).toISOString();
  if (job.workingForm === "remote") schema.jobLocationType = "TELECOMMUTE";
  const baseSalary = buildJobPostingSalarySchema(job);
  if (baseSalary) schema.baseSalary = baseSalary;
  return schema;
}

const renderJobDetails = async (req, res) => {
  const data = await getJobDetails(req.params.slug);
  if (!data) {
    return res.status(404).render("pages/404", {
      title: "Không tìm thấy việc làm - VN.ITJobs",
      notFoundMessage: "Việc làm này không tồn tại hoặc đã ngừng tuyển dụng.",
    });
  }

  const mapData = getCompanyMapData(data.job.employerId, data.job);
  const isExpired = Boolean(data.job.deadline && new Date(data.job.deadline) < new Date());
  const isCandidate = req.role === "candidate" && Boolean(req.user);

  // Chạy song song cùng viewsCount trong Promise.all để Vercel Serverless không bị freeze trước khi ghi DB
  const [hasApplied, similarJobs, candidateDoc] = await Promise.all([
    isCandidate
      ? Application.exists({ jobId: data.job._id, candidateId: req.user._id }).then(Boolean)
      : Promise.resolve(false),
    getSimilarJobs(data.job, 4),
    isCandidate
      ? Candidate.findById(req.user._id).select("defaultCv").lean()
      : Promise.resolve(null),
    Job.updateOne({ _id: data.job._id }, { $inc: { viewsCount: 1 } }).catch((err) => {
      logger.debug({ err, jobId: data.job._id }, "Lỗi tăng lượt xem tin tuyển dụng");
    }),
  ]);

  const jobPostingJsonLd = buildJobPostingJsonLd(data.job, data.job.employerId, env.APP_URL);

  res.render("pages/job-details", {
    title: `${data.job.title} - ${data.job.employerId.companyName}`,
    job: data.job,
    company: data.job.employerId,
    companyJobCount: data.companyJobCount,
    mapData,
    hasApplied,
    isExpired,
    similarJobs,
    candidateDefaultCv: candidateDoc && candidateDoc.defaultCv ? candidateDoc.defaultCv : null,
    reportReasons: JOB_REPORT_REASONS,
    jobPostingJsonLd,
  });
};

const postReportJob = async (req, res) => {
  const { slug } = req.params;
  const fallbackUrl = `/jobs/${encodeURIComponent(slug || "")}`;
  const wantsJson = checkWantsJson(req) || Boolean(req.is && req.is("application/json"));

  const respond = (status, success, message) => {
    if (wantsJson) return res.status(status).json({ success, message });
    req.flash(success ? "success" : "error", message);
    return res.redirect(getSafeBackRedirect(req, fallbackUrl));
  };

  try {
    const job = await Job.findOne({
      slug: typeof slug === "string" ? slug.trim() : "",
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      deletedAt: null,
      isDraft: { $ne: true },
    })
      .select("_id title slug")
      .lean();

    if (!job) {
      return respond(404, false, "Tin tuyển dụng không tồn tại hoặc đã ngừng hiển thị.");
    }

    const body = req.body || {};
    const validated = validateReportBody(body);
    if (validated.error) {
      return respond(400, false, validated.error);
    }

    const { contactEmail, contactName } = resolveReportContact(body, req.user);
    await Feedback.create({
      type: "job_report",
      targetJobId: job._id,
      title: `Báo cáo tin: ${job.title}`.slice(0, 150),
      content: validated.content,
      url: `/jobs/${job.slug}`,
      contactEmail,
      contactName,
      userRole: req.role || "guest",
      userId: req.user ? req.user._id : null,
      status: "new",
    });

    return respond(
      200,
      true,
      "Cảm ơn bạn đã báo cáo! Ban quản trị VN.ITJobs sẽ sớm kiểm tra tin tuyển dụng này."
    );
  } catch (err) {
    logger.error({ err, slug }, "Lỗi gửi báo cáo tin tuyển dụng");
    const errMsg =
      env.NODE_ENV === "production"
        ? "Không thể gửi báo cáo lúc này. Vui lòng thử lại sau."
        : "Không thể gửi báo cáo: " + err.message;
    return respond(500, false, errMsg);
  }
};

const getSearchSuggestions = async (req, res) => {
  const { q } = req.query;
  const data = await getAutocompleteSuggestions(q || "", 6);
  res.json(data);
};

module.exports = {
  renderSearch,
  renderJobDetails,
  postReportJob,
  getSearchSuggestions,
};
