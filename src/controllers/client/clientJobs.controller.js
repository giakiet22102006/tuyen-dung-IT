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
  wantsJson: checkWantsJson,
  getSafeBackRedirect,
} = require("../../utils/securityHelpers");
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
const REPORT_REASON_MAP = new Map(JOB_REPORT_REASONS.map((r) => [r.value, r.label]));

// Xác định tiêu đề hiển thị an toàn chống Reflected XSS
function buildSearchTitle({ totalItems, isFuzzyApplied, suggestedKeyword, benefit, skill, keyword, city }) {
  if (isFuzzyApplied) {
    return `${totalItems} việc làm cho từ khóa gợi ý <span class="text-[#0088FF]">"${escapeHtml(suggestedKeyword)}"</span>`;
  }
  if (benefit) {
    const foundBenefit = BENEFITS.find((b) => b.value === benefit);
    return `${totalItems} việc làm có đãi ngộ <span class="text-[#0088FF]">"${escapeHtml(foundBenefit ? foundBenefit.label : benefit)}"</span>`;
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

const renderSearch = async (req, res) => {
  // Express parse ?a=1&a=2 thành mảng => chuẩn hóa về chuỗi đầu tiên để render an toàn (QA-B11)
  const city = pickFirstString(req.query.city);
  const keyword = pickFirstString(req.query.keyword);
  const skill = pickFirstString(req.query.skill);
  const position = pickFirstString(req.query.position);
  const workingForm = pickFirstString(req.query.workingForm);
  const benefit = pickFirstString(req.query.benefit);
  const company = pickFirstString(req.query.company);
  const rawSalaryRange = pickFirstString(req.query.salaryRange);
  const salaryRange = VALID_SALARY_RANGES.has(rawSalaryRange) ? rawSalaryRange : "";
  const rawSort = pickFirstString(req.query.sort);
  const sort = VALID_SORT_OPTIONS.has(rawSort) ? rawSort : "newest";
  const exact = pickFirstString(req.query.exact);
  const skillList = normalizeFilterArray(req.query.skill);

  const [searchResult, totalPublicJobs] = await Promise.all([
    searchJobs(req.query),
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
    benefit,
    skill,
    keyword,
    city,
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
    sortOptions: JOB_SORT_OPTIONS,
    selectedCity: city || "",
    selectedPosition: position || "",
    selectedWorkingForm: workingForm || "",
    selectedBenefit: benefit || "",
    selectedCompany: company || "",
    selectedSalaryRange: salaryRange,
    selectedSort: sort,
    keyword: keyword || "",
    selectedSkill: skill || "",
    selectedSkills: skillList,
    isFuzzyApplied: !!isFuzzyApplied,
    originalKeyword: originalKeyword || "",
    suggestedKeyword: suggestedKeyword || "",
    didYouMean: didYouMean || "",
    exact: exact === "true",
  });
};

const renderJobDetails = async (req, res) => {
  const data = await getJobDetails(req.params.slug);
  if (!data) {
    return res.status(404).render("pages/404", {
      title: "Không tìm thấy việc làm - VN.ITJobs",
      notFoundMessage: "Việc làm này không tồn tại hoặc đã ngừng tuyển dụng.",
    });
  }

  // Tăng lượt xem thực tế cho tin tuyển dụng (Recruitment Analytics)
  Job.updateOne({ _id: data.job._id }, { $inc: { viewsCount: 1 } }).catch(() => {});

  const mapData = getCompanyMapData(data.job.employerId, data.job);
  const isExpired = Boolean(data.job.deadline && new Date(data.job.deadline) < new Date());
  const isCandidate = req.role === "candidate" && Boolean(req.user);

  // QA-m02: ứng viên đã nộp CV thì nút "Ứng tuyển ngay" đổi thành "Đã ứng tuyển"
  const [hasApplied, similarJobs, candidateDoc] = await Promise.all([
    isCandidate
      ? Application.exists({ jobId: data.job._id, candidateId: req.user._id }).then(Boolean)
      : Promise.resolve(false),
    getSimilarJobs(data.job, 4),
    isCandidate
      ? Candidate.findById(req.user._id).select("defaultCv").lean()
      : Promise.resolve(null),
  ]);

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
  });
};

const postReportJob = async (req, res) => {
  const { slug } = req.params;
  const fallbackUrl = `/jobs/${encodeURIComponent(slug || "")}`;
  const wantsJson =
    checkWantsJson(req) || Boolean(req.is && req.is("application/json"));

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
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!REPORT_REASON_MAP.has(reason)) {
      return respond(400, false, "Vui lòng chọn lý do báo cáo hợp lệ.");
    }

    const details = typeof body.details === "string" ? body.details.trim() : "";
    if (details.length > 2000) {
      return respond(400, false, "Mô tả chi tiết tối đa 2.000 ký tự.");
    }

    const reasonLabel = REPORT_REASON_MAP.get(reason);
    const content = details
      ? `[${reasonLabel}]\n${details}`
      : `[${reasonLabel}]`;

    const safeContactEmail = req.user
      ? String(req.user.email || "").slice(0, 254)
      : typeof body.contactEmail === "string"
        ? body.contactEmail.trim().slice(0, 254)
        : "";
    const safeContactName = req.user
      ? String(req.user.fullName || req.user.companyName || "").slice(0, 120)
      : typeof body.contactName === "string"
        ? body.contactName.trim().slice(0, 120)
        : "";

    await Feedback.create({
      type: "job_report",
      targetJobId: job._id,
      title: `Báo cáo tin: ${job.title}`.slice(0, 150),
      content: content.slice(0, 3000),
      url: `/jobs/${job.slug}`,
      contactEmail: safeContactEmail,
      contactName: safeContactName,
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
