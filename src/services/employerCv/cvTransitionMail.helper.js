// src/services/employerCv/cvTransitionMail.helper.js
const { APPLICATION_STATUS } = require("../../config/constants");
const mailService = require("../mail.service");
const { buildStatusNotificationPromise } = require("./cvCommon.helper");

function buildRejectionEmailPromise(previousApp, { reason, note, sendEmail }, actor) {
  const shouldSendEmail = sendEmail === "true" || sendEmail === "on" || sendEmail === true;
  if (!shouldSendEmail || !previousApp.email || typeof mailService.sendRejectionEmail !== "function") {
    return null;
  }

  return mailService.sendRejectionEmail({
    toEmail: previousApp.email,
    candidateName: previousApp.fullName,
    companyName: actor.companyName,
    jobTitle: previousApp.jobId ? previousApp.jobId.title : "Vị trí tuyển dụng",
    reason,
    note,
    replyTo: actor.email,
  });
}

function buildOfferEmailPromise(previousApp, offerDetails, sendEmail, actor) {
  const explicitlyDisabled = sendEmail === "false" || sendEmail === false;
  if (explicitlyDisabled || !previousApp.email || typeof mailService.sendOfferLetterEmail !== "function") {
    return null;
  }

  return mailService.sendOfferLetterEmail({
    toEmail: previousApp.email,
    candidateName: previousApp.fullName,
    companyName: actor.companyName,
    jobTitle: previousApp.jobId ? previousApp.jobId.title : "Vị trí tuyển dụng",
    salary: offerDetails.salary,
    onboardingDate: offerDetails.onboardingDate,
    note: offerDetails.note,
    replyTo: actor.email,
  });
}

function collectTransitionSideEffects({ previousApp, status, statusLabel, updateFields, sendEmail, actor }) {
  const previousStatus = previousApp.status;
  const sideEffects = [];

  if (status === APPLICATION_STATUS.REJECTED && previousStatus !== APPLICATION_STATUS.REJECTED) {
    const emailPromise = buildRejectionEmailPromise(
      previousApp,
      { reason: updateFields.rejectionReason, note: updateFields.rejectionNote, sendEmail },
      actor
    );
    if (emailPromise) {
      sideEffects.push({
        label: "Lỗi khi gửi email từ chối",
        meta: { applicationId: previousApp._id },
        promise: emailPromise,
      });
    }
  }

  if (status === APPLICATION_STATUS.OFFERED && updateFields.offerDetails) {
    const offerEmailPromise = buildOfferEmailPromise(previousApp, updateFields.offerDetails, sendEmail, actor);
    if (offerEmailPromise) {
      sideEffects.push({
        label: "Lỗi khi gửi email đề nghị tuyển dụng (Offer)",
        meta: { applicationId: previousApp._id },
        promise: offerEmailPromise,
      });
    }
  }

  if (previousApp.candidateId && (previousStatus !== status || status === APPLICATION_STATUS.OFFERED)) {
    sideEffects.push({
      label: "Lỗi tạo thông báo chuyển vòng hồ sơ",
      meta: { applicationId: previousApp._id },
      promise: buildStatusNotificationPromise(
        previousApp,
        statusLabel,
        actor,
        status === APPLICATION_STATUS.OFFERED ? updateFields.offerDetails : null
      ),
    });
  }

  return sideEffects;
}

module.exports = {
  collectTransitionSideEffects,
};
