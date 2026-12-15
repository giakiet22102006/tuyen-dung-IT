// src/services/adminEmployer/adminEmployerModeration.service.js
const { Employer, Job } = require("../../models");
const { EMPLOYER_STATUS, JOB_MODERATION } = require("../../config/constants");
const { logAdminAction } = require("../audit.service");
const { createNotification } = require("../notification.service");
const env = require("../../config/env");
const { runBackgroundTask } = require("../../utils/serverlessTask");
const {
  cleanPlainReason,
  dispatchEmployerStatusEmail,
  invalidatePublicCaches,
  buildReactivatableEmployerJobsFilter,
  backfillEmployerPausedJobs,
} = require("./adminEmployerCommon.helper");

async function approveEmployer(employerId, actor) {
  const employer = await Employer.findOne({ _id: employerId, deletedAt: null }).select("+teamMembers.password");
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
  const employer = await Employer.findOne({ _id: employerId, deletedAt: null });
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
  const employer = await Employer.findOne({ _id: employerId, deletedAt: null }).select("+teamMembers.password");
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
  approveEmployer,
  rejectEmployer,
  banEmployer,
  unbanEmployer,
  toggleEmployerJobModeration,
};
