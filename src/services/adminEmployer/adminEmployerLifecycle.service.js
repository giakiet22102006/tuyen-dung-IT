// src/services/adminEmployer/adminEmployerLifecycle.service.js
const {
  Employer,
  Job,
  Application,
  SavedJob,
  CompanyFollow,
  Review,
  JobAlert,
  Notification,
  Otp,
} = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const { logAdminAction } = require("../audit.service");
const storageService = require("../storage.service");
const env = require("../../config/env");
const {
  invalidatePublicCaches,
  buildReactivatableEmployerJobsFilter,
  backfillEmployerPausedJobs,
} = require("./adminEmployerCommon.helper");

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

module.exports = {
  softDeleteEmployer,
  restoreEmployer,
  hardDeleteEmployer,
};
