// src/controllers/admin/adminJob.controller.js
const { Job, Application, Feedback, AuditLog } = require("../../models");
const { CITIES, JOB_MODERATION } = require("../../config/constants");
const { logAdminAction } = require("../../services/audit.service");
const { createNotification } = require("../../services/notification.service");
const { clearStatsCache } = require("../../services/job.service");
const { clearMenuCache } = require("../../services/menu.service");
const paginate = require("../../utils/pagination");
const normalizeVi = require("../../utils/normalizeVi");
const sanitizeHtml = require("../../utils/sanitizeHtml");
const { runBackgroundTask } = require("../../utils/serverlessTask");
const env = require("../../config/env");
const {
  escapeRegex,
  isValidObjectId,
  getSafeBackRedirect,
  htmlToPlainText,
} = require("../../utils/securityHelpers");

const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const ALLOWED_MODERATION_VALUES = new Set(Object.values(JOB_MODERATION));
const ALLOWED_BULK_ACTIONS = new Set(["hide", "show", "delete"]);
const MAX_BULK_JOB_IDS = 50;

function cleanPlainReason(raw, maxLen = 1000) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed ? htmlToPlainText(sanitizeHtml(trimmed)) : "";
}

function buildAdminJobsFilter(query, now) {
  const { keyword, moderation, employerActive, expired, city, isDraft, deleted } = query || {};
  const filter = deleted === "1" ? { deletedAt: { $ne: null } } : { deletedAt: null };

  if (typeof keyword === "string" && keyword.trim()) {
    const rawRegex = new RegExp(escapeRegex(keyword), "i");
    const normalized = normalizeVi(keyword);
    const orClauses = [{ title: rawRegex }, { searchText: rawRegex }];
    if (normalized) {
      orClauses.push({ searchText: new RegExp(escapeRegex(normalized), "i") });
    }
    filter.$or = orClauses;
  }

  if (typeof moderation === "string" && ALLOWED_MODERATION_VALUES.has(moderation)) {
    filter.moderation = moderation;
  }
  if (employerActive === "true") filter.employerActive = true;
  else if (employerActive === "false") filter.employerActive = false;

  if (expired === "1") filter.deadline = { $ne: null, $lt: now };
  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) filter.city = city;
  if (isDraft === "1") filter.isDraft = true;
  else if (isDraft === "0") filter.isDraft = { $ne: true };

  return filter;
}

const renderList = async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const { keyword, moderation, employerActive, expired, city, isDraft, deleted } = req.query;
  const now = new Date();
  const filter = buildAdminJobsFilter(req.query, now);

  const [total, totalAll, countVisible, countHidden, countExpired, countDeleted] = await Promise.all([
    Job.countDocuments(filter),
    Job.countDocuments({ deletedAt: null }),
    Job.countDocuments({ deletedAt: null, moderation: JOB_MODERATION.VISIBLE, isDraft: { $ne: true } }),
    Job.countDocuments({ deletedAt: null, moderation: JOB_MODERATION.HIDDEN }),
    Job.countDocuments({ deletedAt: null, deadline: { $ne: null, $lt: now } }),
    Job.countDocuments({ deletedAt: { $ne: null } }),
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
    counts: { total, totalAll, countVisible, countHidden, countExpired, countDeleted },
    filter: {
      keyword: typeof keyword === "string" ? keyword : "",
      moderation: typeof moderation === "string" ? moderation : "",
      employerActive: typeof employerActive === "string" ? employerActive : "",
      expired: expired === "1" ? "1" : "",
      city: typeof city === "string" ? city : "",
      isDraft: isDraft === "1" || isDraft === "0" ? isDraft : "",
      deleted: deleted === "1" ? "1" : "",
    },
  });
};

const renderDetail = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const job = await Job.findById(req.params.id)
    .populate("employerId", "companyName slug email status city")
    .lean();

  if (!job) {
    req.flash("error", "Không tìm thấy tin tuyển dụng yêu cầu.");
    return res.redirect(`/${adminPath}/jobs`);
  }

  const now = new Date();
  const [reports, applicationCount, auditLogs] = await Promise.all([
    Feedback.find({ type: "job_report", targetJobId: job._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    Application.countDocuments({ jobId: job._id }),
    AuditLog.find({ targetType: "Job", targetId: String(job._id) })
      .populate("adminId", "fullName email")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  job.isExpired = Boolean(job.deadline && new Date(job.deadline) < now);

  return res.render("admin/jobs/detail", {
    title: `Chi tiết tin: ${job.title} - VN.ITJobs Admin`,
    job,
    reports,
    applicationCount,
    auditLogs,
  });
};

const postRestore = async (req, res) => {
  const adminPath = env.ADMIN_PATH || "admin";
  const backUrl = getSafeBackRedirect(req, `/${adminPath}/jobs`);
  const job = await Job.findById(req.params.id);

  if (!job) {
    req.flash("error", "Không tìm thấy tin tuyển dụng cần khôi phục.");
    return res.redirect(backUrl);
  }
  if (!job.deletedAt) {
    req.flash("error", "Tin tuyển dụng này hiện không ở trạng thái đã xóa mềm.");
    return res.redirect(backUrl);
  }

  job.deletedAt = null;
  await job.save();
  clearStatsCache();
  clearMenuCache();

  await logAdminAction({
    adminId: req.admin._id,
    action: "job.restore",
    targetType: "Job",
    targetId: job._id,
    meta: { title: job.title, employerId: job.employerId },
    ip: req.ip,
  });

  req.flash("success", `Đã khôi phục tin tuyển dụng "${job.title}".`);
  return res.redirect(getSafeBackRedirect(req, `/${adminPath}/jobs/${job._id}`));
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

async function notifyBulkHiddenJobs(jobsToHide, cleanReason) {
  if (!jobsToHide.length) return;
  await Promise.allSettled(
    jobsToHide
      .filter((j) => j.employerId)
      .map((j) => {
        const message = cleanReason
          ? `Tin tuyển dụng "${j.title}" đã bị Quản trị viên ẩn kiểm duyệt. Lý do: ${cleanReason}`
          : `Tin tuyển dụng "${j.title}" đã bị Quản trị viên tạm ẩn để kiểm duyệt nội dung.`;
        return runBackgroundTask(
          () =>
            createNotification({
              recipientId: j.employerId,
              recipientType: "employer",
              title: "Tin tuyển dụng bị ẩn bởi Quản trị viên",
              message,
              link: "/employer/jobs",
              type: "system",
            }),
          "admin.job.bulk_hide_notification"
        );
      })
  );
}

const BULK_ACTION_CONFIG = {
  hide: { updatePayload: { $set: { moderation: JOB_MODERATION.HIDDEN } }, auditAction: "job.bulkHide", verb: "ẩn" },
  show: { updatePayload: { $set: { moderation: JOB_MODERATION.VISIBLE } }, auditAction: "job.bulkShow", verb: "hiển thị lại" },
  delete: { updatePayload: null, auditAction: "job.bulkDelete", verb: "xóa mềm" },
};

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

  const cleanReason = cleanPlainReason(req.body.reason, 1000);
  const jobsToNotifyHide =
    action === "hide"
      ? await Job.find({ _id: { $in: targetIds }, deletedAt: null, moderation: JOB_MODERATION.VISIBLE })
          .select("_id title employerId")
          .lean()
      : [];

  const cfg = BULK_ACTION_CONFIG[action];
  const updatePayload = cfg.updatePayload || { $set: { deletedAt: new Date() } };
  const updateResult = await Job.updateMany({ _id: { $in: targetIds }, deletedAt: null }, updatePayload);

  clearStatsCache();
  clearMenuCache();

  if (action === "hide") {
    await notifyBulkHiddenJobs(jobsToNotifyHide, cleanReason);
  }

  await logAdminAction({
    adminId: req.admin._id,
    action: cfg.auditAction,
    targetType: "Job",
    targetId: "bulk",
    meta: {
      bulkAction: action,
      requestedCount: targetIds.length,
      modifiedCount: updateResult.modifiedCount || 0,
      jobIds: targetIds,
      ...(action === "hide" && cleanReason ? { reason: cleanReason } : {}),
    },
    ip: req.ip,
  });

  req.flash("success", `Đã ${cfg.verb} hàng loạt ${updateResult.modifiedCount || 0} tin tuyển dụng.`);
  res.redirect(backUrl);
};

module.exports = {
  renderList,
  renderDetail,
  postRestore,
  postBulkAction,
};
