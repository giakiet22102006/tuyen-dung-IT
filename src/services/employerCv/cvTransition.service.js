// src/services/employerCv/cvTransition.service.js
const { Application } = require("../../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../../config/constants");
const {
  DEFAULT_REJECTION_REASON,
  cleanPlainText,
  getAllowedFromStatuses,
  buildStatusHistoryEntry,
  findVisibleEmployerAppStatus,
  settleSideEffects,
} = require("./cvCommon.helper");
const { collectTransitionSideEffects } = require("./cvTransitionMail.helper");

function buildOfferDetailsPayload({ offerSalary, offerOnboardingDate, offerNote, now }) {
  return {
    salary: cleanPlainText(offerSalary, 200),
    onboardingDate: cleanPlainText(offerOnboardingDate, 100),
    note: cleanPlainText(offerNote, 3000),
    sentAt: now,
    candidateResponse: "",
    candidateNote: "",
    respondedAt: null,
  };
}

function buildStatusUpdateFields(
  status,
  { rejectionReason, rejectionNote, offerSalary, offerOnboardingDate, offerNote, now }
) {
  const updateFields = { status, reviewedAt: now };

  if (status === APPLICATION_STATUS.OFFERED) {
    updateFields.offerDetails = buildOfferDetailsPayload({
      offerSalary,
      offerOnboardingDate,
      offerNote,
      now,
    });
  }

  if (status !== APPLICATION_STATUS.REJECTED) {
    updateFields.rejectionReason = "";
    updateFields.rejectionNote = "";
    updateFields.rejectedAt = null;
    return updateFields;
  }

  updateFields.rejectionReason =
    typeof rejectionReason === "string" && rejectionReason.trim()
      ? cleanPlainText(rejectionReason, 500)
      : DEFAULT_REJECTION_REASON;
  updateFields.rejectionNote = cleanPlainText(rejectionNote, 5000);
  updateFields.rejectedAt = now;
  return updateFields;
}

function summarizeHistoryNote(status, updateFields) {
  if (status === APPLICATION_STATUS.REJECTED) {
    return updateFields.rejectionReason || "";
  }
  if (status === APPLICATION_STATUS.OFFERED && updateFields.offerDetails) {
    const { salary, onboardingDate, note } = updateFields.offerDetails;
    return [salary && `Lương: ${salary}`, onboardingDate && `Nhận việc: ${onboardingDate}`, note]
      .filter(Boolean)
      .join(" | ");
  }
  return "";
}

async function transitionApplicationStatus({
  appId,
  employerId,
  status,
  rejectionReason,
  rejectionNote,
  offerSalary,
  offerOnboardingDate,
  offerNote,
  sendEmail,
  actor,
}) {
  const now = new Date();
  const updateFields = buildStatusUpdateFields(status, {
    rejectionReason,
    rejectionNote,
    offerSalary,
    offerOnboardingDate,
    offerNote,
    now,
  });
  const allowedFromStatuses = getAllowedFromStatuses(status);

  // Cập nhật nguyên tử với { new: false } để bắt chính xác trạng thái trước khi cập nhật,
  // chống race condition gửi trùng email từ chối khi 2 request cùng chuyển sang REJECTED song song.
  const previousApp = await Application.findOneAndUpdate(
    {
      _id: appId,
      employerId,
      hiddenByEmployer: false,
      status: { $in: allowedFromStatuses },
    },
    { $set: updateFields },
    { new: false }
  ).populate("jobId", "title slug");

  if (!previousApp) {
    const existing = await findVisibleEmployerAppStatus(appId, employerId);
    if (!existing) {
      return { ok: false, code: "not_found", message: "Không tìm thấy hồ sơ CV yêu cầu." };
    }
    const msg =
      existing.status === APPLICATION_STATUS.HIRED
        ? "Hồ sơ đã ở trạng thái Đã tuyển (hired) nên không thể chuyển sang trạng thái khác."
        : "Không thể chuyển đổi trạng thái hồ sơ theo bước này.";
    return { ok: false, code: "invalid_transition", existingId: existing._id, message: msg };
  }

  if (previousApp.status !== status || status === APPLICATION_STATUS.OFFERED) {
    const historyEntry = buildStatusHistoryEntry({
      fromStatus: previousApp.status,
      toStatus: status,
      actor,
      note: summarizeHistoryNote(status, updateFields),
      at: now,
    });
    await Application.updateOne(
      { _id: previousApp._id },
      { $push: { statusHistory: { $each: [historyEntry], $slice: -50 } } }
    );
  }

  const statusLabel = APPLICATION_STATUS_LABELS[status] || status;
  const sideEffects = collectTransitionSideEffects({
    previousApp,
    status,
    statusLabel,
    updateFields,
    sendEmail,
    actor,
  });
  await settleSideEffects(sideEffects);

  return {
    ok: true,
    applicationId: previousApp._id,
    status,
    statusLabel,
  };
}

module.exports = {
  transitionApplicationStatus,
};
