// src/controllers/employer/employerJob.controller.js
const { Employer, Job, Application } = require("../../models");
const {
  CITIES,
  POSITIONS,
  WORKING_FORMS,
  BENEFITS,
  EMPLOYER_STATUS,
  JOB_MODERATION,
} = require("../../config/constants");
const paginate = require("../../utils/pagination");
const normalizeVi = require("../../utils/normalizeVi");
const { getCompanyMapData } = require("../../utils/googleMaps");
const { escapeRegex, htmlToPlainText, wantsJson } = require("../../utils/securityHelpers");
const { jobInputSchema, parseSalaryInput } = require("../../validators/job.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const {
  plainTextToHtml,
  updateCompanyProfile,
  createEmployerJob,
  updateEmployerJob,
  softDeleteEmployerJob,
  toggleEmployerJobActive,
  duplicateEmployerJob,
} = require("../../services/employerJob.service");

function formatDeadlineInput(rawDeadline, fallbackDeadline) {
  if (typeof rawDeadline === "string") return rawDeadline;
  if (fallbackDeadline) return new Date(fallbackDeadline).toISOString().slice(0, 10);
  return "";
}

function renderCompanyProfileForm(res, { statusCode = 200, company, descriptionPlain, mapData, errors = {} }) {
  return res.status(statusCode).render("pages/company-profile", {
    title: "Thông tin công ty",
    company,
    descriptionPlain,
    cities: CITIES,
    mapData,
    errors,
  });
}

// 1. Hồ sơ công ty
const renderCompanyProfile = async (req, res) => {
  const company = await Employer.findById(req.user._id).lean();
  return renderCompanyProfileForm(res, {
    company,
    descriptionPlain: htmlToPlainText(company ? company.description : ""),
    mapData: getCompanyMapData(company),
  });
};

const postCompanyProfile = async (req, res) => {
  const company = await Employer.findById(req.user._id);
  if (!company) {
    return res.redirect("/employer/login");
  }

  const { companyName, description } = req.body;
  if (typeof companyName !== "string" || !companyName.trim()) {
    return renderCompanyProfileForm(res, {
      statusCode: 400,
      company: { ...company.toObject(), ...req.body },
      descriptionPlain: typeof description === "string" ? description : "",
      mapData: getCompanyMapData(company.toObject()),
      errors: { companyName: "Tên công ty không được để trống" },
    });
  }

  const result = await updateCompanyProfile(company, req.body, req.file, req.user?._id);
  if (!result.ok) {
    return renderCompanyProfileForm(res, {
      statusCode: 400,
      company: { ...company.toObject(), ...req.body },
      descriptionPlain: typeof description === "string" ? description : "",
      mapData: getCompanyMapData(company.toObject()),
      errors: { logo: result.logoError },
    });
  }

  req.flash("success", "Cập nhật hồ sơ công ty thành công!");
  return res.redirect("/employer/company-profile");
};

const ALLOWED_EMPLOYER_JOB_STATUSES = new Set(["all", "active", "paused", "draft", "expired"]);

function buildEmployerJobsFilter(employerId, { keyword, status }, now = new Date()) {
  const filter = { employerId, deletedAt: null };
  const andClauses = [];

  const cleanStatus =
    typeof status === "string" && ALLOWED_EMPLOYER_JOB_STATUSES.has(status.trim())
      ? status.trim()
      : "all";
  const cleanKeyword = typeof keyword === "string" ? keyword.trim().slice(0, 100) : "";

  if (cleanStatus === "draft") {
    filter.isDraft = true;
  } else if (cleanStatus === "expired") {
    filter.isDraft = { $ne: true };
    filter.deadline = { $ne: null, $lt: now };
  } else if (cleanStatus === "paused") {
    filter.isDraft = { $ne: true };
    filter.employerActive = false;
    andClauses.push({
      $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: now } }],
    });
  } else if (cleanStatus === "active") {
    filter.isDraft = { $ne: true };
    filter.employerActive = true;
    filter.moderation = JOB_MODERATION.VISIBLE;
    andClauses.push({
      $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: now } }],
    });
  }

  if (cleanKeyword) {
    const rawRegex = new RegExp(escapeRegex(cleanKeyword), "i");
    const norm = normalizeVi(cleanKeyword);
    const kwOr = [{ title: rawRegex }, { searchText: rawRegex }];
    if (norm) kwOr.push({ searchText: new RegExp(escapeRegex(norm), "i") });
    andClauses.push({ $or: kwOr });
  }

  if (andClauses.length > 0) {
    filter.$and = andClauses;
  }

  return { filter, cleanKeyword, cleanStatus };
}

// 2. Quản lý việc làm
const renderManageJobs = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const now = new Date();
  const { filter, cleanKeyword, cleanStatus } = buildEmployerJobsFilter(
    req.user._id,
    { keyword: req.query.keyword, status: req.query.status },
    now
  );

  const total = await Job.countDocuments(filter);
  const pagination = paginate(total, page, 9);

  const jobs = await Job.find(filter)
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  // Batch aggregate applicationsCount cho toàn bộ job trên trang hiện tại (Zero N+1)
  const jobIds = jobs.map((j) => j._id);
  const appCounts = jobIds.length
    ? await Application.aggregate([
        { $match: { employerId: req.user._id, hiddenByEmployer: false, jobId: { $in: jobIds } } },
        { $group: { _id: "$jobId", count: { $sum: 1 } } },
      ])
    : [];
  const appCountMap = new Map(appCounts.map((item) => [String(item._id), item.count]));

  jobs.forEach((job) => {
    job.applicationsCount = appCountMap.get(String(job._id)) || 0;
    job.viewsCount = job.viewsCount || 0;
  });

  res.render("pages/manage-jobs", {
    title: "Quản lý công việc",
    jobs,
    pagination,
    totalJobs: total,
    filter: {
      keyword: cleanKeyword,
      status: cleanStatus,
    },
  });
};

// 3. Đăng tin tuyển dụng mới
const renderCreateJob = (req, res) => {
  if (req.user.status === EMPLOYER_STATUS.PENDING) {
    req.flash("error", "Tài khoản của bạn đang chờ phê duyệt. Bạn chưa thể tạo tin tuyển dụng lúc này.");
    return res.redirect("/employer/jobs");
  }

  return res.render("pages/create-jobs", {
    title: "Thêm mới công việc",
    positions: POSITIONS,
    workingForms: WORKING_FORMS,
    benefitsList: BENEFITS,
    errors: {},
    old: {},
  });
};

const postCreateJob = async (req, res) => {
  if (req.user.status === EMPLOYER_STATUS.PENDING) {
    req.flash("error", "Tài khoản của bạn đang chờ phê duyệt. Bạn chưa thể tạo tin tuyển dụng lúc này.");
    return res.redirect("/employer/jobs");
  }

  const parsed = parseWithSchema(jobInputSchema, req.body);
  if (!parsed.success) {
    return res.status(400).render("pages/create-jobs", {
      title: "Thêm mới công việc",
      positions: POSITIONS,
      workingForms: WORKING_FORMS,
      benefitsList: BENEFITS,
      errors: parsed.errors,
      old: req.body,
    });
  }

  const { isDraft } = await createEmployerJob(req.user, parsed.data, req.files);
  req.flash("success", isDraft ? "Đã lưu tin tuyển dụng vào bản nháp!" : "Đăng tin tuyển dụng mới thành công!");
  return res.redirect("/employer/jobs");
};

// 4. Chỉnh sửa việc làm
const renderEditJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  }).lean();

  if (!job) {
    req.flash("error", "Không tìm thấy công việc yêu cầu.");
    return res.redirect("/employer/jobs");
  }

  const skillString = (job.skills || []).map((s) => s.name).join(", ");
  const deadlineInputValue = formatDeadlineInput(undefined, job.deadline);
  const descriptionPlain = htmlToPlainText(job.description);

  return res.render("pages/edit-jobs", {
    title: "Chỉnh sửa công việc",
    job,
    descriptionPlain,
    skillString,
    deadlineInputValue,
    positions: POSITIONS,
    workingForms: WORKING_FORMS,
    benefitsList: BENEFITS,
    errors: {},
  });
};

const postEditJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  });

  if (!job) {
    req.flash("error", "Không tìm thấy công việc yêu cầu.");
    return res.redirect("/employer/jobs");
  }

  const parsed = parseWithSchema(jobInputSchema, req.body);
  if (!parsed.success) {
    return res.status(400).render("pages/edit-jobs", {
      title: "Chỉnh sửa công việc",
      job: { ...job.toObject(), ...req.body },
      descriptionPlain:
        typeof req.body.description === "string"
          ? req.body.description
          : htmlToPlainText(job.description),
      skillString: typeof req.body.skills === "string" ? req.body.skills : "",
      deadlineInputValue: formatDeadlineInput(req.body.deadline, job.deadline),
      positions: POSITIONS,
      workingForms: WORKING_FORMS,
      benefitsList: BENEFITS,
      errors: parsed.errors,
    });
  }

  const { flashMessage } = await updateEmployerJob(req.user, job, parsed.data, req.files);
  req.flash("success", flashMessage);
  return res.redirect("/employer/jobs");
};

// 5. Xóa việc làm (Soft delete)
const postDeleteJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  });

  if (!job) {
    req.flash("error", "Không tìm thấy công việc để xóa.");
    return res.redirect("/employer/jobs");
  }

  await softDeleteEmployerJob(job);
  req.flash("success", "Đã xóa tin tuyển dụng thành công.");
  return res.redirect("/employer/jobs");
};

// 6. Tạm dừng / Mở lại tin tuyển dụng (QA-m07)
const postToggleJobActive = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  });

  const isJson = wantsJson(req);
  if (!job) {
    if (isJson) {
      return res.status(404).json({ success: false, message: "Không tìm thấy công việc yêu cầu." });
    }
    req.flash("error", "Không tìm thấy công việc yêu cầu.");
    return res.redirect("/employer/jobs");
  }

  const { employerActive, isDraft, message } = await toggleEmployerJobActive(req.user, job);
  if (isJson) {
    return res.json({ success: true, employerActive, isDraft, message });
  }
  req.flash("success", message);
  return res.redirect("/employer/jobs");
};

// 7. Nhân bản tin tuyển dụng sang bản nháp (Duplicate Job)
const postDuplicateJob = async (req, res) => {
  const job = await Job.findOne({
    _id: req.params.id,
    employerId: req.user._id,
    deletedAt: null,
  }).lean();

  if (!job) {
    req.flash("error", "Không tìm thấy công việc để nhân bản.");
    return res.redirect("/employer/jobs");
  }

  const copy = await duplicateEmployerJob(req.user, job);
  req.flash("success", `Đã nhân bản tin "${job.title}" sang bản nháp. Bạn có thể chỉnh sửa và đăng tuyển.`);
  return res.redirect(`/employer/jobs/${copy._id}/edit`);
};

module.exports = {
  renderCompanyProfile,
  postCompanyProfile,
  renderManageJobs,
  renderCreateJob,
  postCreateJob,
  renderEditJob,
  postEditJob,
  postDeleteJob,
  postToggleJobActive,
  postDuplicateJob,
  // Helpers export cho unit test
  parseSalaryInput,
  htmlToPlainText,
  plainTextToHtml,
};
