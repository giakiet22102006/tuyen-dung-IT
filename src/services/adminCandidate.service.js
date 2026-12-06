// src/services/adminCandidate.service.js
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const {
  Candidate,
  Employer,
  Application,
  AuditLog,
  SavedJob,
  CompanyFollow,
  Review,
  JobAlert,
  Notification,
  Otp,
} = require("../models");
const { CANDIDATE_STATUS } = require("../config/constants");
const { logAdminAction } = require("./audit.service");
const storageService = require("./storage.service");
const paginate = require("../utils/pagination");
const { escapeRegex } = require("../utils/securityHelpers");

const SORT_MAP = {
  oldest: { createdAt: 1 },
  "name-asc": { fullName: 1 },
  "name-desc": { fullName: -1 },
};

function generateTempPassword() {
  return `Itj1@${crypto.randomBytes(12).toString("base64url")}`;
}

function buildCandidateListFilter({ status, keyword }) {
  const filter = {};
  if (status === "deleted") {
    filter.deletedAt = { $ne: null };
  } else {
    filter.deletedAt = null;
    if (status && Object.values(CANDIDATE_STATUS).includes(status)) {
      filter.status = status;
    }
  }

  if (typeof keyword === "string" && keyword.trim()) {
    const reg = new RegExp(escapeRegex(keyword), "i");
    filter.$or = [{ fullName: reg }, { email: reg }, { phone: reg }];
  }

  return filter;
}

async function listCandidates({ page = 1, keyword, status, sort }) {
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const filter = buildCandidateListFilter({ status, keyword });
  const sortOption = SORT_MAP[sort] || { createdAt: -1 };

  const total = await Candidate.countDocuments(filter);
  const pagination = paginate(total, safePage, 10);

  const candidates = await Candidate.find(filter)
    .sort(sortOption)
    .skip(pagination.skip)
    .limit(pagination.limit)
    .lean();

  // Batch query số lượng CV đã nộp cho từng ứng viên (Zero N+1)
  const candIds = candidates.map((c) => c._id);
  const appCounts = await Application.aggregate([
    { $match: { candidateId: { $in: candIds } } },
    { $group: { _id: "$candidateId", count: { $sum: 1 } } },
  ]);
  const appCountMap = new Map(appCounts.map((a) => [String(a._id), a.count]));

  candidates.forEach((cand) => {
    cand.applicationCount = appCountMap.get(String(cand._id)) || 0;
  });

  return { candidates, pagination };
}

async function getCandidateDetail(candidateId) {
  const candidate = await Candidate.findById(candidateId).lean();
  if (!candidate) return null;

  const [applications, auditLogs] = await Promise.all([
    Application.find({ candidateId: candidate._id })
      .populate("jobId", "title slug salaryMin salaryMax position workingForm")
      .populate("employerId", "companyName slug")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean(),
    AuditLog.find({ targetType: "Candidate", targetId: String(candidate._id) })
      .populate("adminId", "fullName email")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  return { candidate, applications, auditLogs };
}

async function getCandidateLeanById(candidateId) {
  return Candidate.findById(candidateId).lean();
}

async function createCandidate({ fullName, email, phone, status }, actor) {
  const cleanEmail = email.toLowerCase();
  const existing = await Candidate.findOne({ email: cleanEmail });
  if (existing) {
    return { duplicateEmail: true };
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 12);
  const finalStatus =
    status && Object.values(CANDIDATE_STATUS).includes(status) ? status : CANDIDATE_STATUS.ACTIVE;

  const candidate = await Candidate.create({
    fullName,
    email: cleanEmail,
    password: passwordHash,
    phone: typeof phone === "string" ? phone.trim() : "",
    status: finalStatus,
    isEmailVerified: true,
  });

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.create",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: {
      fullName: candidate.fullName,
      email: candidate.email,
      status: candidate.status,
      isEmailVerified: true,
    },
    ip: actor.ip,
  });

  return { duplicateEmail: false, candidate, tempPassword };
}

async function updateCandidate(candidateId, { fullName, phone }, actor) {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) return { notFound: true };

  const cleanFullName = typeof fullName === "string" ? fullName.trim() : "";
  if (!cleanFullName) {
    return { invalidFullName: true, candidate };
  }

  candidate.fullName = cleanFullName;
  candidate.phone = typeof phone === "string" ? phone.trim() : "";
  await candidate.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.update",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { fullName: candidate.fullName },
    ip: actor.ip,
  });

  return { candidate };
}

async function banCandidate(candidateId, reason, actor) {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) return null;

  candidate.status = CANDIDATE_STATUS.BANNED;
  candidate.banReason = reason;
  candidate.tokenVersion += 1; // Hủy phiên lập tức
  await candidate.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.ban",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { fullName: candidate.fullName, reason: candidate.banReason },
    ip: actor.ip,
  });

  return candidate;
}

async function unbanCandidate(candidateId, actor) {
  const candidate = await Candidate.findOne({ _id: candidateId, deletedAt: null });
  if (!candidate) return null;

  candidate.status = CANDIDATE_STATUS.ACTIVE;
  candidate.banReason = "";
  await candidate.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.unban",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { fullName: candidate.fullName },
    ip: actor.ip,
  });

  return candidate;
}

async function resetCandidatePassword(candidateId, actor) {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) return null;

  const tempPassword = generateTempPassword();
  candidate.password = await bcrypt.hash(tempPassword, 12);
  candidate.authProvider = "local";
  candidate.tokenVersion += 1;
  await candidate.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.resetPassword",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { email: candidate.email },
    ip: actor.ip,
  });

  return { candidate, tempPassword };
}

async function softDeleteCandidate(candidateId, actor) {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) return null;

  candidate.deletedAt = new Date();
  candidate.tokenVersion += 1;
  await candidate.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.softDelete",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { fullName: candidate.fullName },
    ip: actor.ip,
  });

  return candidate;
}

async function restoreCandidate(candidateId, actor) {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) return null;

  candidate.deletedAt = null;
  if (candidate.status === CANDIDATE_STATUS.BANNED) {
    candidate.status = CANDIDATE_STATUS.ACTIVE;
  }
  await candidate.save();

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.restore",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { fullName: candidate.fullName },
    ip: actor.ip,
  });

  return candidate;
}

async function hardDeleteCandidate(candidateId, actor) {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) return null;

  const fileDeleteTasks = [];
  if (candidate.avatar && candidate.avatar.key) {
    fileDeleteTasks.push(storageService.deleteFile(candidate.avatar.key, "avatars"));
  }

  const candidateApps = await Application.find({ candidateId: candidate._id }).select("cv").lean();
  const cvKeysToDelete = new Set();
  if (candidate.defaultCv && candidate.defaultCv.key) {
    cvKeysToDelete.add(candidate.defaultCv.key);
  }
  candidateApps.forEach((appItem) => {
    if (appItem.cv && appItem.cv.key) {
      cvKeysToDelete.add(appItem.cv.key);
    }
  });
  cvKeysToDelete.forEach((cvKey) => {
    fileDeleteTasks.push(storageService.deleteCV(cvKey));
  });
  if (fileDeleteTasks.length > 0) {
    await Promise.allSettled(fileDeleteTasks);
  }

  const cleanCandEmail = candidate.email ? candidate.email.toLowerCase().trim() : "";
  const alertFilter = cleanCandEmail
    ? { $or: [{ candidateId: candidate._id }, { email: cleanCandEmail }] }
    : { candidateId: candidate._id };

  await Promise.all([
    Application.deleteMany({ candidateId: candidate._id }),
    SavedJob.deleteMany({ candidateId: candidate._id }),
    CompanyFollow.deleteMany({ candidateId: candidate._id }),
    Review.deleteMany({ authorCandidateId: candidate._id }),
    JobAlert.deleteMany(alertFilter),
    Notification.deleteMany({ recipientId: candidate._id, recipientType: "candidate" }),
    Employer.updateMany(
      { savedCandidateIds: candidate._id },
      { $pull: { savedCandidateIds: candidate._id } }
    ),
    cleanCandEmail
      ? Otp.deleteMany({ email: cleanCandEmail, userType: "candidate" })
      : Promise.resolve(),
  ]);

  await Candidate.findByIdAndDelete(candidate._id);

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.hardDelete",
    targetType: "Candidate",
    targetId: candidate._id,
    meta: { fullName: candidate.fullName },
    ip: actor.ip,
  });

  return candidate;
}

async function bulkBanCandidates(targetIds, reason, actor) {
  await Candidate.updateMany(
    { _id: { $in: targetIds } },
    { status: CANDIDATE_STATUS.BANNED, banReason: reason, $inc: { tokenVersion: 1 } }
  );

  await logAdminAction({
    adminId: actor.adminId,
    action: "candidate.bulkBan",
    targetType: "Candidate",
    targetId: "bulk",
    meta: { count: targetIds.length, ids: targetIds, reason },
    ip: actor.ip,
  });

  return targetIds.length;
}

module.exports = {
  listCandidates,
  getCandidateDetail,
  getCandidateLeanById,
  createCandidate,
  updateCandidate,
  banCandidate,
  unbanCandidate,
  resetCandidatePassword,
  softDeleteCandidate,
  restoreCandidate,
  hardDeleteCandidate,
  bulkBanCandidates,
};
