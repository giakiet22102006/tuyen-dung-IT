// src/services/adminEmployer/adminEmployerBulk.service.js
const { Employer, Job } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const { logAdminAction } = require("../audit.service");
const {
  cleanPlainReason,
  dispatchEmployerStatusEmail,
  invalidatePublicCaches,
  buildReactivatableEmployerJobsFilter,
  backfillEmployerPausedJobs,
} = require("./adminEmployerCommon.helper");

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

module.exports = {
  bulkApproveEmployers,
  bulkBanEmployers,
};
