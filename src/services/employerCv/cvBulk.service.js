// src/services/employerCv/cvBulk.service.js
const { Application } = require("../../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../../config/constants");
const { isValidObjectId } = require("../../utils/securityHelpers");
const {
  ALLOWED_TRANSITIONS,
  MAX_BULK_STATUS_IDS,
  DEFAULT_REJECTION_REASON,
  buildStatusHistoryEntry,
  settleSideEffects,
  buildStatusNotificationPromise,
} = require("./cvCommon.helper");

function parseBulkApplicationIds(rawIds) {
  let rawList = [];
  if (Array.isArray(rawIds)) {
    rawList = rawIds;
  } else if (typeof rawIds === "string") {
    rawList = rawIds.split(",");
  }

  const uniqueValidIds = [];
  const seen = new Set();
  for (const item of rawList) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed) || !isValidObjectId(trimmed)) continue;
    seen.add(trimmed);
    uniqueValidIds.push(trimmed);
    if (uniqueValidIds.length >= MAX_BULK_STATUS_IDS) break;
  }
  return uniqueValidIds;
}

function buildBulkUpdateDoc(app, status, actor, now) {
  const setFields = {
    status,
    reviewedAt: now,
    viewed: true,
  };

  if (status === APPLICATION_STATUS.REJECTED) {
    if (!app.rejectionReason) {
      setFields.rejectionReason = DEFAULT_REJECTION_REASON;
    }
    setFields.rejectedAt = now;
  } else {
    setFields.rejectionReason = "";
    setFields.rejectionNote = "";
    setFields.rejectedAt = null;
  }

  const updateDoc = { $set: setFields };
  if (app.status !== status) {
    updateDoc.$push = {
      statusHistory: {
        $each: [buildStatusHistoryEntry({ fromStatus: app.status, toStatus: status, actor, at: now })],
        $slice: -50,
      },
    };
  }
  return updateDoc;
}

async function bulkUpdateApplicationStatus({ validIds, status, employerId, actor }) {
  const applications = await Application.find({
    _id: { $in: validIds },
    employerId,
    hiddenByEmployer: false,
  }).populate("jobId", "title slug");

  const now = new Date();
  const statusLabel = APPLICATION_STATUS_LABELS[status] || status;
  let updatedCount = 0;
  let skippedCount = 0;

  const bulkOps = [];
  const notifyApps = [];

  for (const app of applications) {
    const allowedNext = ALLOWED_TRANSITIONS[app.status];
    if (!allowedNext || !allowedNext.has(status)) {
      skippedCount += 1;
      continue;
    }

    bulkOps.push({
      updateOne: {
        filter: { _id: app._id, employerId, hiddenByEmployer: false },
        update: buildBulkUpdateDoc(app, status, actor, now),
      },
    });
    updatedCount += 1;

    if (app.candidateId && app.status !== status) {
      notifyApps.push(app);
    }
  }

  if (bulkOps.length > 0) {
    await Application.bulkWrite(bulkOps, { ordered: false });
  }

  await settleSideEffects(
    notifyApps.map((app) => ({
      label: "Lỗi tạo thông báo chuyển vòng hồ sơ",
      meta: { applicationId: app._id },
      promise: buildStatusNotificationPromise(app, statusLabel, actor),
    }))
  );

  const message =
    skippedCount > 0
      ? `Đã cập nhật ${updatedCount} hồ sơ sang "${statusLabel}" (bỏ qua ${skippedCount} hồ sơ không thể chuyển trạng thái).`
      : `Đã cập nhật ${updatedCount} hồ sơ sang "${statusLabel}".`;

  return { updatedCount, skippedCount, statusLabel, message };
}

module.exports = {
  parseBulkApplicationIds,
  bulkUpdateApplicationStatus,
};
