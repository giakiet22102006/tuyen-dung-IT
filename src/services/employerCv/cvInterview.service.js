// src/services/employerCv/cvInterview.service.js
const { Application } = require("../../models");
const { APPLICATION_STATUS } = require("../../config/constants");
const mailService = require("../mail.service");
const { createNotification } = require("../notification.service");
const { safeUrl } = require("../../utils/securityHelpers");
const {
  parseVietnamDateTime,
  formatVietnamDateTime,
  buildInterviewIcs,
} = require("../../utils/employerCvHelpers");
const {
  SCHEDULE_RESEND_COOLDOWN_MS,
  cleanPlainText,
  trimmedString,
  isTerminalLockedStatus,
  buildStatusHistoryEntry,
  findVisibleEmployerAppStatus,
  settleSideEffects,
  buildFinalLocation,
} = require("./cvCommon.helper");

function parseDurationMinutes(rawDuration) {
  const parsed = parseInt(rawDuration, 10);
  return Number.isInteger(parsed) && parsed >= 15 && parsed <= 480 ? parsed : 60;
}

function parseSchedulePayload(body, reqUser, actor) {
  const dateStr = body.scheduledDate || body.interviewDate;
  const timeStr = body.scheduledTime || body.interviewTime;
  if (!dateStr || !timeStr) {
    return { error: "Vui lòng chọn ngày và giờ phỏng vấn." };
  }

  const scheduledAt = parseVietnamDateTime(dateStr, timeStr);
  if (!scheduledAt) {
    return { error: "Ngày (YYYY-MM-DD) hoặc giờ phỏng vấn (HH:mm) không hợp lệ." };
  }

  // Không cho đặt lịch ở quá khứ (cho phép trễ 5 phút do độ trễ thao tác)
  if (scheduledAt.getTime() < Date.now() - 5 * 60 * 1000) {
    return { error: "Không thể đặt lịch phỏng vấn ở thời điểm đã qua." };
  }

  const duration = parseDurationMinutes(body.durationMinutes);
  const isOnline = body.locationType === "online";
  // Phỏng vấn Offline: xóa sạch meetingLink cũ để không gửi nhầm link phòng họp
  const cleanMeetingLink = isOnline ? safeUrl(trimmedString(body.meetingLink, 1000)) : "";
  const cleanAddress = isOnline ? "" : trimmedString(body.locationAddress, 300);
  const finalLocation = buildFinalLocation(isOnline, cleanMeetingLink, cleanAddress, reqUser.address);
  const rawEmailContent = trimmedString(body.emailContent, 5000);

  return {
    scheduledAt,
    duration,
    isOnline,
    finalLocation,
    scheduleRecord: {
      scheduledAt,
      durationMinutes: duration,
      locationType: isOnline ? "online" : "offline",
      meetingLink: cleanMeetingLink,
      locationAddress: isOnline ? "" : cleanAddress || reqUser.address || "",
      interviewers: trimmedString(body.interviewers, 300) || actor.name,
      notes: trimmedString(body.notes, 2000),
      emailSubject: trimmedString(body.emailSubject, 300),
      emailContent: cleanPlainText(rawEmailContent, 5000),
      status: "pending",
      cancelledAt: null,
      cancelReason: "",
      candidateResponse: { status: "", note: "", respondedAt: null },
    },
  };
}

async function dispatchInterviewScheduleNotifications(application, scheduleMeta, actor, contactPhone) {
  const { scheduledAt, duration, isOnline, finalLocation } = scheduleMeta;
  const jobTitle = application.jobId ? application.jobId.title : "Vị trí tuyển dụng";
  const icsString = buildInterviewIcs(application, actor);
  const timeLabel = formatVietnamDateTime(scheduledAt);
  const schedule = application.interviewSchedule;
  const defaultContent = `Kính mời bạn tham gia buổi phỏng vấn được xếp lịch cụ thể như sau:\n- Thời gian: ${timeLabel} (giờ Việt Nam)\n- Thời lượng dự kiến: ${duration} phút\n- Hình thức: ${isOnline ? "Phỏng vấn Online" : "Trực tiếp tại văn phòng"}\n- Địa điểm / Đường dẫn: ${finalLocation}\n- Người phỏng vấn: ${schedule.interviewers}\n- Ghi chú: ${schedule.notes || "Không có"}\n\nFile lịch đính kèm có thể được thêm trực tiếp vào Google Calendar hoặc Outlook của bạn. Vui lòng xác nhận tham gia trên hệ thống!`;

  const tasks = [];
  if (typeof mailService.sendInterviewInvitationEmail === "function") {
    tasks.push({
      label: "Lỗi gửi email lịch phỏng vấn",
      meta: { applicationId: application._id },
      promise: mailService.sendInterviewInvitationEmail({
        toEmail: application.email,
        candidateName: application.fullName,
        companyName: actor.companyName,
        jobTitle,
        subject: schedule.emailSubject || `[Lịch Phỏng Vấn] ${jobTitle} - ${actor.companyName}`,
        content: schedule.emailContent || defaultContent,
        interviewDate: `${timeLabel} (${duration} phút)`,
        location: finalLocation,
        replyTo: actor.email,
        contactPhone,
        icsContent: icsString,
      }),
    });
  }
  tasks.push({
    label: "Lỗi tạo thông báo lịch phỏng vấn",
    meta: { applicationId: application._id },
    promise: createNotification({
      recipientId: application.candidateId,
      recipientType: "candidate",
      title: "Lịch phỏng vấn mới được thiết lập!",
      message: `${actor.companyName} đã lên lịch phỏng vấn lúc ${timeLabel}. Hãy bấm vào để xác nhận tham gia!`,
      link: "/candidate/applied-jobs",
      type: "interview_schedule",
    }),
  });
  await settleSideEffects(tasks);
}

async function scheduleInterview({ appId, employerId, reqUser, body, actor }) {
  const parsed = parseSchedulePayload(body || {}, reqUser, actor);

  if (parsed.error) {
    const existing = await findVisibleEmployerAppStatus(appId, employerId);
    if (!existing) {
      return { ok: false, redirectTo: "/employer/cvs", message: "Không tìm thấy hồ sơ ứng viên." };
    }
    const msg = isTerminalLockedStatus(existing.status)
      ? "Không thể lên lịch phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối."
      : parsed.error;
    return { ok: false, redirectTo: `/employer/cvs/${existing._id}`, message: msg };
  }

  const prev = await Application.findOne({ _id: appId, employerId, hiddenByEmployer: false })
    .select("_id status interviewSchedule.sequence")
    .lean();

  const now = new Date();
  const cutoff = new Date(now.getTime() - SCHEDULE_RESEND_COOLDOWN_MS);
  const nextSequence = Number.isInteger(prev?.interviewSchedule?.sequence) ? prev.interviewSchedule.sequence + 1 : 0;
  const scheduleRecord = { ...parsed.scheduleRecord, sentAt: now, sequence: nextSequence };
  const historyEntry = buildStatusHistoryEntry({
    fromStatus: prev ? prev.status : "",
    toStatus: APPLICATION_STATUS.INTERVIEWING,
    actor,
    note: `Lên lịch phỏng vấn lúc ${formatVietnamDateTime(parsed.scheduledAt)}`,
    at: now,
  });

  // Chiếm quyền đặt lịch nguyên tử kèm cooldown 60s & khóa trạng thái hired/rejected trước khi gửi email/thông báo
  const application = await Application.findOneAndUpdate(
    {
      _id: appId,
      employerId,
      hiddenByEmployer: false,
      status: { $nin: [APPLICATION_STATUS.HIRED, APPLICATION_STATUS.REJECTED] },
      $or: [
        { "interviewSchedule.sentAt": { $exists: false } },
        { "interviewSchedule.sentAt": null },
        { "interviewSchedule.sentAt": { $lte: cutoff } },
      ],
    },
    {
      $set: {
        interviewSchedule: scheduleRecord,
        status: APPLICATION_STATUS.INTERVIEWING,
        reviewedAt: now,
        rejectionReason: "",
        rejectionNote: "",
        rejectedAt: null,
      },
      $push: {
        statusHistory: { $each: [historyEntry], $slice: -50 },
      },
    },
    { new: true }
  ).populate("jobId", "title slug");

  if (!application) {
    const existing = await findVisibleEmployerAppStatus(appId, employerId);
    if (!existing) {
      return { ok: false, redirectTo: "/employer/cvs", message: "Không tìm thấy hồ sơ ứng viên." };
    }
    const msg = isTerminalLockedStatus(existing.status)
      ? "Không thể lên lịch phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối."
      : "Bạn vừa lên lịch phỏng vấn cho hồ sơ này. Vui lòng đợi ít nhất 60 giây trước khi gửi lại.";
    return { ok: false, redirectTo: `/employer/cvs/${existing._id}`, message: msg };
  }

  await dispatchInterviewScheduleNotifications(application, parsed, actor, reqUser.phone);
  return { ok: true, application };
}

module.exports = {
  scheduleInterview,
};
