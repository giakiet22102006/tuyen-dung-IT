// src/controllers/admin/adminJob.controller.js
const { Job, Application, Feedback } = require("../../models");
const { CITIES, JOB_MODERATION } = require("../../config/constants");
const { logAdminAction } = require("../../services/audit.service");
const { clearStatsCache } = require("../../services/job.service");
const { clearMenuCache } = require("../../services/menu.service");
const paginate = require("../../utils/pagination");
const normalizeVi = require("../../utils/normalizeVi");
const env = require("../../config/env");
const {
  escapeRegex,
  isValidObjectId,
  getSafeBackRedirect,
} = require("../../utils/securityHelpers");

const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const ALLOWED_MODERATION_VALUES = new Set(Object.values(JOB_MODERATION));
const ALLOWED_BULK_ACTIONS = new Set(["hide", "show", "delete"]);
const MAX_BULK_JOB_IDS = 50;

const renderList = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const { keyword, moderation, employerActive, expired, city, isDraft } = req.query;
  const now = new Date();

  const filter = { deletedAt: null };

  if (typeof keyword === "string" && keyword.trim()) {
    const rawRegex = new RegExp(escapeRegex(keyword), "i");
    const normalized = normalizeVi(keyword);
    const normRegex = normalized ? new RegExp(escapeRegex(normalized), "i") : null;
    const orClauses = [{ title: rawRegex }, { searchText: rawRegex }];
    if (normRegex) {
      orClauses.push({ searchText: normRegex });
    }
    filter.$or = orClauses;
  }

  if (typeof moderation === "string" && ALLOWED_MODERATION_VALUES.has(moderation)) {
    filter.moderation = moderation;
  }

  if (employerActive === "true") {
    filter.employerActive = true;
  } else if (employerActive === "false") {
    filter.employerActive = false;
  }

  if (expired === "1") {
    filter.deadline = { $ne: null, $lt: now };
  }

  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    filter.city = city;
  }

  if (isDraft === "1") {
    filter.isDraft = true;
  } else if (isDraft === "0") {
    filter.isDraft = { $ne: true };
  }

  const [total, totalAll, countVisible, countHidden, countExpired] = await Promise.all([
    Job.countDocuments(filter),
    Job.countDocuments({ deletedAt: null }),
    Job.countDocuments({ deletedAt: null, moderation: JOB_MODERATION.VISIBLE, isDraft: { $ne: true } }),
    Job.countDocuments({ deletedAt: null, moderation: JOB_MODERATION.HIDDEN }),
    Job.countDocuments({ deletedAt: null, deadline: { $ne: null, $lt: now } }),
  ]);

  const pagination = paginate(total, page, 20);

  const jobs = await Job.find(filter)
    .populate("employerId", "companyName slug status")
    .sort({ createdAt: -1 })
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  // Batch aggregate counts (Zero N+1) cho trang hiện tại
  const jobIds = jobs.map((j) => j._id);
  const [appCounts, reportCounts] = jobIds.length
    ? await Promise.all([
        Application.aggregate([
          { $match: { jobId: { $in: jobIds } } },
          { $group: { _id: "$jobId", count: { $sum: 1 } } },
        ]),
        Feedback.aggregate([
          { $match: { type: "job_report", targetJobId: { $in: jobIds } } },
          { $group: { _id: "$targetJobId", count: { $sum: 1 } } },
        ]),
      ])
    : [[], []];

  const appCountMap = new Map(appCounts.map((item) => [String(item._id), item.count]));
  const reportCountMap = new Map(reportCounts.map((item) => [String(item._id), item.count]));

  jobs.forEach((job) => {
    const idKey = String(job._id);
    job.applicationCount = appCountMap.get(idKey) || 0;
    job.reportCount = reportCountMap.get(idKey) || 0;
    job.isExpired = Boolean(job.deadline && new Date(job.deadline) < now);
  });

  res.render("admin/jobs/index", {
    title: "Quản lý Tin tuyển dụng - VN.ITJobs Admin",
    jobs,
    pagination,
    cities: CITIES,
    counts: {
      total,
      totalAll,
      countVisible,
      countHidden,
      countExpired,
    },
    filter: {
      keyword: typeof keyword === "string" ? keyword : "",
      moderation: typeof moderation === "string" ? moderation : "",
      employerActive: typeof employerActive === "string" ? employerActive : "",
      expired: expired === "1" ? "1" : "",
      city: typeof city === "string" ? city : "",
      isDraft: isDraft === "1" || isDraft === "0" ? isDraft : "",
    },
  });
};

function parseBulkJobIds(rawInput) {
  let rawList = [];
  if (Array.isArray(rawInput)) {
    rawList = rawInput.flatMap((item) => (typeof item === "string" ? item.split(",") : []));
  } else if (typeof rawInput === "string") {
    rawList = rawInput.split(",");
  }

  return Array.from(new Set(rawList.map((id) => id.trim()).filter(isValidObjectId)));
}

const postBulkAction = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const backUrl = getSafeBackRedirect(req, `/${adminPath}/jobs`);
  const action = typeof req.body.action === "string" ? req.body.action.trim() : "";
  const rawJobIds =
    req.bodyPolluted && req.bodyPolluted.jobIds !== undefined
      ? req.bodyPolluted.jobIds
      : req.body.jobIds;
  const targetIds = parseBulkJobIds(rawJobIds);

  if (!ALLOWED_BULK_ACTIONS.has(action)) {
    req.flash("error", "Hành động hàng loạt không hợp lệ.");
    return res.redirect(backUrl);
  }

  if (!targetIds.length) {
    req.flash("error", "Vui lòng chọn ít nhất một tin tuyển dụng hợp lệ.");
    return res.redirect(backUrl);
  }

  if (targetIds.length > MAX_BULK_JOB_IDS) {
    req.flash("error", `Chỉ cho phép thao tác hàng loạt tối đa ${MAX_BULK_JOB_IDS} tin tuyển dụng mỗi lần.`);
    return res.redirect(backUrl);
  }

  let updatePayload;
  let auditAction;
  let successVerb;

  if (action === "hide") {
    updatePayload = { $set: { moderation: JOB_MODERATION.HIDDEN } };
    auditAction = "job.bulkHide";
    successVerb = "ẩn";
  } else if (action === "show") {
    updatePayload = { $set: { moderation: JOB_MODERATION.VISIBLE } };
    auditAction = "job.bulkShow";
    successVerb = "hiển thị lại";
  } else {
    updatePayload = { $set: { deletedAt: new Date() } };
    auditAction = "job.bulkDelete";
    successVerb = "xóa mềm";
  }

  const updateResult = await Job.updateMany(
    { _id: { $in: targetIds }, deletedAt: null },
    updatePayload
  );

  clearStatsCache();
  clearMenuCache();

  await logAdminAction({
    adminId: req.admin._id,
    action: auditAction,
    targetType: "Job",
    targetId: "bulk",
    meta: {
      bulkAction: action,
      requestedCount: targetIds.length,
      modifiedCount: updateResult.modifiedCount || 0,
      jobIds: targetIds,
    },
    ip: req.ip,
  });

  req.flash("success", `Đã ${successVerb} hàng loạt ${updateResult.modifiedCount || 0} tin tuyển dụng.`);
  res.redirect(backUrl);
};

module.exports = {
  renderList,
  postBulkAction,
};
