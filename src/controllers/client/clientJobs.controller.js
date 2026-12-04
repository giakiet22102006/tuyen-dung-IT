// src/controllers/client/clientJobs.controller.js
const {
  getTotalPublicJobsCount,
  searchJobs,
  getJobDetails,
  pickFirstString,
  normalizeFilterArray,
} = require("../../services/job.service");
const { escapeHtml } = require("../../utils/securityHelpers");
const { getAutocompleteSuggestions } = require("../../services/fuzzySearch.service");
const { CITIES, POSITIONS, WORKING_FORMS, BENEFITS } = require("../../config/constants");
const { Job, Application } = require("../../models");
const { getCompanyMapData } = require("../../utils/googleMaps");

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
    selectedCity: city || "",
    selectedPosition: position || "",
    selectedWorkingForm: workingForm || "",
    selectedBenefit: benefit || "",
    selectedCompany: company || "",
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

  // QA-m02: ứng viên đã nộp CV thì nút "Ứng tuyển ngay" đổi thành "Đã ứng tuyển"
  const hasApplied =
    req.role === "candidate" && req.user
      ? Boolean(await Application.exists({ jobId: data.job._id, candidateId: req.user._id }))
      : false;

  res.render("pages/job-details", {
    title: `${data.job.title} - ${data.job.employerId.companyName}`,
    job: data.job,
    company: data.job.employerId,
    companyJobCount: data.companyJobCount,
    mapData,
    hasApplied,
  });
};

const getSearchSuggestions = async (req, res) => {
  const { q } = req.query;
  const data = await getAutocompleteSuggestions(q || "", 6);
  res.json(data);
};

module.exports = {
  renderSearch,
  renderJobDetails,
  getSearchSuggestions,
};
