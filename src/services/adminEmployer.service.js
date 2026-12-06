// src/services/adminEmployer.service.js
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const {
  Employer,
  Job,
  Application,
  AuditLog,
  SavedJob,
  CompanyFollow,
  Review,
  JobAlert,
  Notification,
  Otp,
} = require("../models");
const { EMPLOYER_STATUS, CITIES, JOB_MODERATION } = require("../config/constants");
const { logAdminAction } = require("./audit.service");
const storageService = require("./storage.service");
const mailService = require("./mail.service");
const { createNotification } = require("./notification.service");
const { clearStatsCache } = require("./job.service");
const { clearMenuCache } = require("./menu.service");
const { trackPreviousCompanyName } = require("./employerJob.service");
const slugify = require("../utils/slugify");
const paginate = require("../utils/pagination");
const env = require("../config/env");
const sanitizeHtml = require("../utils/sanitizeHtml");
const { runBackgroundTask } = require("../utils/serverlessTask");
const { escapeRegex, htmlToPlainText } = require("../utils/securityHelpers");

function cleanPlainReason(raw, maxLen = 1000) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed ? htmlToPlainText(sanitizeHtml(trimmed)) : "";
}

async function dispatchEmployerStatusEmail({ toEmail, companyName, status, reason = "" }) {
  if (!toEmail || typeof mailService.sendEmployerStatusEmail !== "function") return;
  await runBackgroundTask(
    () =>
      mailService.sendEmployerStatusEmail({
        toEmail,
        companyName,
        status,
        reason,
      }),
    `employer.${status}.email`
  );
}

const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const SORT_MAP = {
  oldest: { createdAt: 1 },
  "name-asc": { companyName: 1 },
  "name-desc": { companyName: -1 },
};

function generateTempPassword() {
  return `Itj1@${crypto.randomBytes(12).toString("base64url")}`;
}

function invalidatePublicCaches() {
  clearStatsCache();
  clearMenuCache();
}

/**
 * Filter các tin tuyển dụng được phép kích hoạt lại khi Admin duyệt / mở khóa / khôi phục NTD:
 * loại trừ tin đã xóa mềm, tin nháp, tin NTD chủ động tạm dừng (pausedByEmployer) và tin quá hạn deadline.
 */
function buildReactivatableEmployerJobsFilter(employerIdCond, now = new Date()) {
  return {
    employerId: employerIdCond,
    deletedAt: null,
    isDraft: { $ne: true },
    pausedByEmployer: { $ne: true },
    $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: now } }],
  };
}

/**
 * Đánh dấu pausedByEmployer=true cho các tin non-draft đã ở trạng thái employerActive=false
 * trước khi Admin khóa/xóa mềm NTD (bảo toàn dữ liệu legacy trước Wave 1).
 */
async function backfillEmployerPausedJobs(employerIdCond) {
  await Job.updateMany(
    {
      employerId: employerIdCond,
      deletedAt: null,
      isDraft: { $ne: true },
      employerActive: false,
      pausedByEmployer: { $ne: true },
    },
    { $set: { pausedByEmployer: true } }
  );
}

function buildEmployerListFilter({ status, city, keyword }) {
  const filter = {};
  if (status === "deleted") {
    filter.deletedAt = { $ne: null };
  } else {
    filter.deletedAt = null;
    if (status && Object.values(EMPLOYER_STATUS).includes(status)) {
      filter.status = status;
    }
  }

  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    filter.city = city;
  }

  if (typeof keyword === "string" && keyword.trim()) {
    const reg = new RegExp(escapeRegex(keyword), "i");
    filter.$or = [{ companyName: reg }, { email: reg }, { phone: reg }];
  }

  return filter;
}

async function listEmployers({ page = 1, keyword, status, city, sort }) {
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const filter = buildEmployerListFilter({ status, city, keyword });
  const sortOption = SORT_MAP[sort] || { createdAt: -1 };

  const total = await Employer.countDocuments(filter);
  const pagination = paginate(total, safePage, 10);

  const employers = await Employer.find(filter)
    .sort(sortOption)
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  // Batch query số lượng job cho từng công ty (Zero N+1)
  const empIds = employers.map((e) => e._id);
  const jobCounts = await Job.aggregate([
    { $match: { employerId: { $in: empIds }, deletedAt: null } },
    { $group: { _id: "$employerId", count: { $sum: 1 } } },
  ]);
  const jobCountMap = new Map(jobCounts.map((j) => [String(j._id), j.count]));

  employers.forEach((emp) => {
    emp.jobCount = jobCountMap.get(String(emp._id)) || 0;
  });

  return { employers, pagination };
}

async function getEmployerDetail(employerId) {
  const employer = await Employer.findById(employerId).lean();
  if (!employer) return null;

  const [jobs, applicationCount, auditLogs] = await Promise.all([
    Job.find({ employerId: employer._id }).sort({ createdAt: -1 }).limit(200).lean(),
    Application.countDocuments({ employerId: employer._id }),
    AuditLog.find({ targetType: "Employer", targetId: String(employer._id) })
      .populate("adminId", "fullName email")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  return { employer, jobs, applicationCount, auditLogs };
}

async function getEmployerLeanById(employerId) {
  return Employer.findById(employerId).lean();
}

async function createEmployer({ companyName, email, city, address, phone, companyModel, status }, actor) {
  const cleanEmail = email.toLowerCase();
  const existing = await Employer.exists({
    $or: [{ email: cleanEmail }, { "teamMembers.email": cleanEmail }],
  });
  if (existing) {
    return { duplicateEmail: true };
  }

  // Sinh mật khẩu tạm ngẫu nhiên (>= 96 bits entropy CSPRNG)
  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 12);
  const slug = slugify(companyName, true);
  const finalStatus =
    status && Object.values(EMPLOYER_STATUS).includes(status) ? status : EMPLOYER_STATUS.ACTIVE;
  const isApprovedNow = finalStatus === EMPLOYER_STATUS.ACTIVE;

  const employer = await Employer.create({
    companyName,
    slug,
    email: cleanEmail,
    password: passwordHash,
    city: typeof city === "string" && ALLOWED_CITY_VALUES.has(city) ? city : "ha-noi",
    address: typeof address === "string" ? address.trim() : "",
    phone: typeof phone === "string" ? phone.trim() : "",
    companyModel: typeof companyModel === "string" ? companyModel.trim() : "",
    status: finalStatus,
    isEmailVerified: true,
    approvedAt: isApprovedNow ? new Date() : null,
    approvedBy: isApprovedNow ? actor.adminId : null,
  });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.create",
    targetType: "Employer",
    targetId: employer._id,
    meta: {
      companyName: employer.companyName,
      email: employer.email,
      status: employer.status,
      isEmailVerified: true,
    },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return { duplicateEmail: false, employer, tempPassword };
}

async function updateEmployer(employerId, body, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return { notFound: true };

  const { companyName, city, address, phone, companyModel, companySize, workingTime, overtime } = body;
  const cleanCompanyName = typeof companyName === "string" ? companyName.trim() : "";
  if (!cleanCompanyName) {
    return { invalidCompanyName: true, employer };
  }

  trackPreviousCompanyName(employer, cleanCompanyName);
  employer.companyName = cleanCompanyName;
  if (typeof city === "string" && ALLOWED_CITY_VALUES.has(city)) {
    employer.city = city;
  }
  employer.address = typeof address === "string" ? address.trim() : "";
  employer.phone = typeof phone === "string" ? phone.trim() : "";
  employer.companyModel = typeof companyModel === "string" ? companyModel.trim() : "";
  employer.companySize = typeof companySize === "string" ? companySize.trim() : "";
  employer.workingTime = typeof workingTime === "string" ? workingTime.trim() : "";
  employer.overtime = typeof overtime === "string" ? overtime.trim() : "";

  await employer.save();

  // Đồng bộ city và address cho toàn bộ job
  await Job.updateMany(
    { employerId: employer._id },
    { city: employer.city, address: employer.address }
  );

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.update",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return { employer };
}

async function approveEmployer(employerId, actor) {
  const employer = await Employer.findOne({ _id: employerId, deletedAt: null }).select(
    "+teamMembers.password"
  );
  if (!employer) return null;

  employer.status = EMPLOYER_STATUS.ACTIVE;
  employer.approvedAt = new Date();
  employer.approvedBy = actor.adminId;
  await employer.save();

  await Job.updateMany(buildReactivatableEmployerJobsFilter(employer._id), { $set: { employerActive: true } });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.approve",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName },
    ip: actor.ip,
  });

  await dispatchEmployerStatusEmail({
    toEmail: employer.email,
    companyName: employer.companyName,
    status: "approved",
  });

  invalidatePublicCaches();
  return employer;
}

async function rejectEmployer(employerId, reason, actor) {
  const employer = await Employer.findOne({
    _id: employerId,
    deletedAt: null,
  });
  if (!employer) return { ok: false, code: "not_found" };
  if (employer.status !== EMPLOYER_STATUS.PENDING) {
    return { ok: false, code: "not_pending", employer };
  }

  const cleanReason = cleanPlainReason(reason, 1000);
  await Employer.updateOne(
    { _id: employer._id },
    {
      $set: { status: EMPLOYER_STATUS.BANNED, banReason: cleanReason },
      $inc: { tokenVersion: 1, "teamMembers.$[].tokenVersion": 1 },
    }
  );
  await Job.updateMany({ employerId: employer._id }, { $set: { employerActive: false } });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.reject",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName, reason: cleanReason, previousStatus: EMPLOYER_STATUS.PENDING },
    ip: actor.ip,
  });

  await dispatchEmployerStatusEmail({
    toEmail: employer.email,
    companyName: employer.companyName,
    status: "rejected",
    reason: cleanReason,
  });

  invalidatePublicCaches();
  return { ok: true, employer, reason: cleanReason };
}

async function banEmployer(employerId, reason, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return null;

  const cleanReason = cleanPlainReason(reason, 1000) || String(reason || "").trim();
  if (employer.status === EMPLOYER_STATUS.ACTIVE && !employer.deletedAt) {
    await backfillEmployerPausedJobs(employer._id);
  }
  await Employer.updateOne(
    { _id: employer._id },
    {
      $set: { status: EMPLOYER_STATUS.BANNED, banReason: cleanReason },
      $inc: { tokenVersion: 1, "teamMembers.$[].tokenVersion": 1 },
    }
  );
  await Job.updateMany({ employerId: employer._id }, { $set: { employerActive: false } });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.ban",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName, reason: cleanReason },
    ip: actor.ip,
  });

  await dispatchEmployerStatusEmail({
    toEmail: employer.email,
    companyName: employer.companyName,
    status: "banned",
    reason: cleanReason,
  });

  invalidatePublicCaches();
  return employer;
}

async function unbanEmployer(employerId, actor) {
  const employer = await Employer.findOne({ _id: employerId, deletedAt: null }).select(
    "+teamMembers.password"
  );
  if (!employer) return null;

  const shouldRestoreActive = employer.approvedAt != null || !env.EMPLOYER_REQUIRE_APPROVAL;
  employer.status = shouldRestoreActive ? EMPLOYER_STATUS.ACTIVE : EMPLOYER_STATUS.PENDING;
  employer.banReason = "";
  await employer.save();

  if (shouldRestoreActive) {
    await Job.updateMany(buildReactivatableEmployerJobsFilter(employer._id), { $set: { employerActive: true } });
  } else {
    await Job.updateMany({ employerId: employer._id }, { $set: { employerActive: false } });
  }

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.unban",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName, restoredStatus: employer.status },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return { employer, shouldRestoreActive };
}

async function resetEmployerPassword(employerId, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return null;

  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 12);
  await Employer.updateOne(
    { _id: employer._id },
    {
      $set: { password: passwordHash, authProvider: "local" },
      $inc: { tokenVersion: 1, "teamMembers.$[].tokenVersion": 1 },
    }
  );

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.resetPassword",
    targetType: "Employer",
    targetId: employer._id,
    meta: { email: employer.email },
    ip: actor.ip,
  });

  return { employer, tempPassword };
}

async function softDeleteEmployer(employerId, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return null;

  if (employer.status === EMPLOYER_STATUS.ACTIVE && !employer.deletedAt) {
    await backfillEmployerPausedJobs(employer._id);
  }
  await Employer.updateOne(
    { _id: employer._id },
    {
      $set: { deletedAt: new Date() },
      $inc: { tokenVersion: 1, "teamMembers.$[].tokenVersion": 1 },
    }
  );
  await Job.updateMany({ employerId: employer._id }, { $set: { employerActive: false } });

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.softDelete",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return employer;
}

async function restoreEmployer(employerId, actor) {
  const employer = await Employer.findById(employerId).select("+teamMembers.password");
  if (!employer) return null;

  employer.deletedAt = null;
  if (employer.status === EMPLOYER_STATUS.BANNED) {
    const shouldRestoreActive = employer.approvedAt != null || !env.EMPLOYER_REQUIRE_APPROVAL;
    employer.status = shouldRestoreActive ? EMPLOYER_STATUS.ACTIVE : EMPLOYER_STATUS.PENDING;
  }
  await employer.save();

  if (employer.status === EMPLOYER_STATUS.ACTIVE) {
    await Job.updateMany(buildReactivatableEmployerJobsFilter(employer._id), { $set: { employerActive: true } });
  } else {
    await Job.updateMany({ employerId: employer._id }, { $set: { employerActive: false } });
  }

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.restore",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName, status: employer.status },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return employer;
}

async function cleanupEmployerMediaFiles(employer, employerJobs, applications) {
  const fileDeleteTasks = [];

  if (employer.logo && employer.logo.key) {
    fileDeleteTasks.push(storageService.deleteFile(employer.logo.key, "logos"));
  }

  const jobImageKeys = new Set();
  employerJobs.forEach((job) => {
    (job.images || []).forEach((img) => {
      if (img && img.key) jobImageKeys.add(img.key);
    });
  });
  jobImageKeys.forEach((key) => {
    fileDeleteTasks.push(storageService.deleteFile(key, "jobs"));
  });

  const cvKeys = new Set();
  applications.forEach((appItem) => {
    if (appItem.cv && appItem.cv.key) cvKeys.add(appItem.cv.key);
  });
  cvKeys.forEach((key) => {
    fileDeleteTasks.push(storageService.deleteCV(key));
  });

  if (fileDeleteTasks.length > 0) {
    await Promise.allSettled(fileDeleteTasks);
  }
}

async function hardDeleteEmployer(employerId, actor) {
  const employer = await Employer.findById(employerId);
  if (!employer) return null;

  const employerJobs = await Job.find({ employerId: employer._id }).select("_id images").lean();
  const jobIds = employerJobs.map((j) => j._id);
  const appFilter = jobIds.length
    ? { $or: [{ employerId: employer._id }, { jobId: { $in: jobIds } }] }
    : { employerId: employer._id };
  const applications = await Application.find(appFilter).select("cv").lean();

  await cleanupEmployerMediaFiles(employer, employerJobs, applications);

  const employerEmails = [
    employer.email,
    ...(employer.teamMembers || []).map((m) => m.email),
  ]
    .filter(Boolean)
    .map((e) => e.toLowerCase().trim());

  await Promise.all([
    Application.deleteMany(appFilter),
    jobIds.length ? SavedJob.deleteMany({ jobId: { $in: jobIds } }) : Promise.resolve(),
    CompanyFollow.deleteMany({ employerId: employer._id }),
    Review.deleteMany({ $or: [{ employerId: employer._id }, { authorEmployerId: employer._id }] }),
    employerEmails.length ? JobAlert.deleteMany({ email: { $in: employerEmails } }) : Promise.resolve(),
    Notification.deleteMany({ recipientId: employer._id, recipientType: "employer" }),
    employerEmails.length
      ? Otp.deleteMany({ email: { $in: employerEmails }, userType: "employer" })
      : Promise.resolve(),
    Job.deleteMany({ employerId: employer._id }),
  ]);

  await Employer.findByIdAndDelete(employer._id);

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.hardDelete",
    targetType: "Employer",
    targetId: employer._id,
    meta: { companyName: employer.companyName },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return employer;
}

async function bulkApproveEmployers(targetIds, actor) {
  const pendingEmployers = await Employer.find({
    _id: { $in: targetIds },
    status: EMPLOYER_STATUS.PENDING,
    deletedAt: null,
  })
    .select("_id email companyName")
    .lean();
  const pendingIds = pendingEmployers.map((e) => e._id);

  if (pendingIds.length > 0) {
    await Employer.updateMany(
      { _id: { $in: pendingIds }, status: EMPLOYER_STATUS.PENDING, deletedAt: null },
      {
        $set: {
          status: EMPLOYER_STATUS.ACTIVE,
          approvedAt: new Date(),
          approvedBy: actor.adminId,
        },
      }
    );
    await Job.updateMany(
      buildReactivatableEmployerJobsFilter({ $in: pendingIds }),
      { $set: { employerActive: true } }
    );
    await Promise.allSettled(
      pendingEmployers.map((emp) =>
        dispatchEmployerStatusEmail({
          toEmail: emp.email,
          companyName: emp.companyName,
          status: "approved",
        })
      )
    );
  }

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.bulkApprove",
    targetType: "Employer",
    targetId: "bulk",
    meta: { count: pendingIds.length, ids: pendingIds, requestedIds: targetIds },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return pendingIds.length;
}

async function bulkBanEmployers(targetIds, reason, actor) {
  const cleanReason = cleanPlainReason(reason, 1000) || String(reason || "").trim();
  const activeEmployers = await Employer.find({
    _id: { $in: targetIds },
    status: EMPLOYER_STATUS.ACTIVE,
    deletedAt: null,
  })
    .select("_id")
    .lean();
  const activeIds = activeEmployers.map((e) => e._id);
  if (activeIds.length > 0) {
    await backfillEmployerPausedJobs({ $in: activeIds });
  }

  const targetEmployers = await Employer.find({ _id: { $in: targetIds } })
    .select("_id email companyName")
    .lean();

  await Employer.updateMany(
    { _id: { $in: targetIds } },
    {
      $set: { status: EMPLOYER_STATUS.BANNED, banReason: cleanReason },
      $inc: { tokenVersion: 1, "teamMembers.$[].tokenVersion": 1 },
    }
  );
  await Job.updateMany({ employerId: { $in: targetIds } }, { $set: { employerActive: false } });

  await Promise.allSettled(
    targetEmployers.map((emp) =>
      dispatchEmployerStatusEmail({
        toEmail: emp.email,
        companyName: emp.companyName,
        status: "banned",
        reason: cleanReason,
      })
    )
  );

  await logAdminAction({
    adminId: actor.adminId,
    action: "employer.bulkBan",
    targetType: "Employer",
    targetId: "bulk",
    meta: { count: targetIds.length, ids: targetIds, reason: cleanReason },
    ip: actor.ip,
  });

  invalidatePublicCaches();
  return targetIds.length;
}

async function toggleEmployerJobModeration(jobId, actor, reason = "") {
  const job = await Job.findById(jobId);
  if (!job) return null;

  const cleanReason = cleanPlainReason(reason, 1000);
  job.moderation =
    job.moderation === JOB_MODERATION.VISIBLE ? JOB_MODERATION.HIDDEN : JOB_MODERATION.VISIBLE;
  await job.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "job.toggleModeration",
    targetType: "Job",
    targetId: job._id,
    meta: {
      title: job.title,
      moderation: job.moderation,
      ...(job.moderation === JOB_MODERATION.HIDDEN && cleanReason ? { reason: cleanReason } : {}),
    },
    ip: actor.ip,
  });

  if (job.moderation === JOB_MODERATION.HIDDEN && job.employerId) {
    const message = cleanReason
      ? `Tin tuyển dụng "${job.title}" đã bị Quản trị viên ẩn kiểm duyệt. Lý do: ${cleanReason}`
      : `Tin tuyển dụng "${job.title}" đã bị Quản trị viên tạm ẩn để kiểm duyệt nội dung.`;
    await runBackgroundTask(
      () =>
        createNotification({
          recipientId: job.employerId,
          recipientType: "employer",
          title: "Tin tuyển dụng bị ẩn bởi Quản trị viên",
          message,
          link: "/employer/jobs",
          type: "system",
        }),
      "admin.job.hide_notification"
    );
  }

  invalidatePublicCaches();
  return job;
}

module.exports = {
  listEmployers,
  getEmployerDetail,
  getEmployerLeanById,
  createEmployer,
  updateEmployer,
  approveEmployer,
  rejectEmployer,
  banEmployer,
  unbanEmployer,
  resetEmployerPassword,
  softDeleteEmployer,
  restoreEmployer,
  hardDeleteEmployer,
  bulkApproveEmployers,
  bulkBanEmployers,
  toggleEmployerJobModeration,
  buildReactivatableEmployerJobsFilter,
  invalidatePublicCaches,
};
