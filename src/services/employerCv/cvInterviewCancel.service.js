// src/services/employerCv/cvInterviewCancel.service.js
const { Application } = require("../../models");
const mailService = require("../mail.service");
const { createNotification } = require("../notification.service");
const { safeUrl } = require("../../utils/securityHelpers");
const { generateInterviewCancelIcs } = require("../../utils/calendar");
const { formatVietnamDateTime } = require("../../utils/employerCvHelpers");
const {
  cleanPlainText,
  buildStatusHistoryEntry,
  settleSideEffects,
  buildFinalLocation,
} = require("./cvCommon.helper");

async function dispatchInterviewCancelNotifications(application, cleanReason, nextSequence, actor) {
  const schedule = application.interviewSchedule;
  const jobTitle = application.jobId ? application.jobId.title : "Vị trí tuyển dụng";
  const isOnline = schedule.locationType === "online";
  const finalLocation = buildFinalLocation(isOnline, safeUrl(schedule.meetingLink), schedule.locationAddress, "");
  const timeLabel = formatVietnamDateTime(schedule.scheduledAt);
  const icsContent = generateInterviewCancelIcs({
    applicationId: application._id,
    sequence: nextSequence,
    title: `Hủy phỏng vấn: ${jobTitle} - ${actor.companyName}`,
    reason: cleanReason,
    location: finalLocation,
    startDate: schedule.scheduledAt,
    durationMinutes: schedule.durationMinutes || 60,
    organizerName: actor.displayName,
    organizerEmail: actor.email,
    attendeeName: application.fullName,
    attendeeEmail: application.email,
  });

  const sideEffects = [];
  if (application.email && typeof mailService.sendInterviewCancelledEmail === "function") {
    sideEffects.push({
      label: "Lỗi gửi email hủy lịch phỏng vấn",
      meta: { applicationId: application._id },
      promise: mailService.sendInterviewCancelledEmail({
        toEmail: application.email,
        candidateName: application.fullName,
        companyName: actor.companyName,
        jobTitle,
        interviewDate: `${timeLabel} (${schedule.durationMinutes || 60} phút)`,
        location: finalLocation,
        cancelReason: cleanReason,
        replyTo: actor.email,
        icsContent,
      }),
    });
  }
  if (application.candidateId) {
    sideEffects.push({
      label: "Lỗi tạo thông báo hủy lịch phỏng vấn",
      meta: { applicationId: application._id },
      promise: createNotification({
        recipientId: application.candidateId,
        recipientType: "candidate",
        title: "Lịch phỏng vấn đã bị hủy",
        message: `${actor.companyName} đã hủy lịch phỏng vấn vị trí "${jobTitle}" (lúc ${timeLabel}). Lý do: ${cleanReason}`,
        link: "/candidate/applied-jobs",
        type: "interview_schedule",
      }),
    });
  }

  await settleSideEffects(sideEffects);
  return icsContent;
}

async function cancelInterview({ appId, employerId, cancelReason, actor }) {
  const cleanReason = cleanPlainText(cancelReason, 1000);
  if (!cleanReason) {
    return { ok: false, code: "invalid_reason", message: "Vui lòng nhập lý do hủy lịch phỏng vấn." };
  }

  const existing = await Application.findOne({
    _id: appId,
    employerId,
    hiddenByEmployer: false,
  })
    .select("_id status interviewSchedule")
    .lean();

  if (!existing) {
    return { ok: false, code: "not_found", message: "Không tìm thấy hồ sơ ứng viên." };
  }
  if (!existing.interviewSchedule || !existing.interviewSchedule.scheduledAt) {
    return { ok: false, code: "no_schedule", message: "Hồ sơ này chưa có lịch phỏng vấn để hủy." };
  }
  if (existing.interviewSchedule.status === "cancelled") {
    return { ok: false, code: "already_cancelled", message: "Lịch phỏng vấn này đã được hủy trước đó." };
  }

  const now = new Date();
  const nextSequence = Math.max(1, (existing.interviewSchedule.sequence || 0) + 1);
  const historyEntry = buildStatusHistoryEntry({
    fromStatus: existing.status,
    toStatus: existing.status,
    actor,
    note: `Hủy lịch phỏng vấn: ${cleanReason}`,
    at: now,
  });

  const application = await Application.findOneAndUpdate(
    {
      _id: appId,
      employerId,
      hiddenByEmployer: false,
      "interviewSchedule.scheduledAt": { $ne: null },
      "interviewSchedule.status": { $ne: "cancelled" },
    },
    {
      $set: {
        "interviewSchedule.status": "cancelled",
        "interviewSchedule.cancelledAt": now,
        "interviewSchedule.cancelReason": cleanReason,
        "interviewSchedule.sequence": nextSequence,
        reviewedAt: now,
      },
      $push: {
        statusHistory: { $each: [historyEntry], $slice: -50 },
      },
    },
    { new: true }
  ).populate("jobId", "title slug");

  if (!application) {
    return { ok: false, code: "already_cancelled", message: "Lịch phỏng vấn này đã được hủy trước đó." };
  }

  const icsContent = await dispatchInterviewCancelNotifications(application, cleanReason, nextSequence, actor);
  return { ok: true, application, icsContent };
}

module.exports = {
  cancelInterview,
};
