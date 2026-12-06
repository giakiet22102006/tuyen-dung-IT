// src/services/employerCvAction.service.js
const { Application } = require("../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../config/constants");
const { sendInterviewInvitationEmail, sendRejectionEmail } = require("./mail.service");
const { createNotification } = require("./notification.service");
const sanitizeHtml = require("../utils/sanitizeHtml");
const logger = require("../utils/logger");
const { safeUrl, isValidObjectId } = require("../utils/securityHelpers");
const {
  parseVietnamDateTime,
  formatVietnamDateTime,
  buildInterviewIcs,
} = require("../utils/employerCvHelpers");

const INVITE_RESEND_COOLDOWN_MS = 60 * 1000;
const SCHEDULE_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_BULK_STATUS_IDS = 50;
const DEFAULT_REJECTION_REASON = "Chưa phù hợp với yêu cầu vị trí tại thời điểm này";

// Ma trận chuyển trạng thái ATS hợp lệ — giữ nguyên luồng Kanban của HR nhưng khóa chặt trạng thái kết thúc (hired)
const ALLOWED_TRANSITIONS = Object.freeze({
  [APPLICATION_STATUS.PENDING]: new Set([
    APPLICATION_STATUS.PENDING,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.APPROVED]: new Set([
    APPLICATION_STATUS.PENDING,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.INTERVIEWING]: new Set([
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.OFFERED]: new Set([
    APPLICATION_STATUS.INTERVIEWING,
    APPLICATION_STATUS.OFFERED,
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.REJECTED]: new Set([
    APPLICATION_STATUS.PENDING,
    APPLICATION_STATUS.APPROVED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.HIRED]: new Set([APPLICATION_STATUS.HIRED]),
});

function isValidApplicationStatus(status) {
  return Object.values(APPLICATION_STATUS).includes(status);
}

function isTerminalLockedStatus(status) {
  return status === APPLICATION_STATUS.HIRED || status === APPLICATION_STATUS.REJECTED;
}

function getAllowedFromStatuses(targetStatus) {
  return Object.entries(ALLOWED_TRANSITIONS)
    .filter(([, allowedSet]) => allowedSet.has(targetStatus))
    .map(([fromStatus]) => fromStatus);
}

function buildStatusUpdateFields(status, { rejectionReason, rejectionNote, now }) {
  const updateFields = { status, reviewedAt: now };
  if (status !== APPLICATION_STATUS.REJECTED) {
    updateFields.rejectionReason = "";
    updateFields.rejectionNote = "";
    updateFields.rejectedAt = null;
    return updateFields;
  }

  updateFields.rejectionReason =
    typeof rejectionReason === "string" && rejectionReason.trim()
      ? rejectionReason.trim().slice(0, 500)
      : DEFAULT_REJECTION_REASON;
  updateFields.rejectionNote =
    typeof rejectionNote === "string" && rejectionNote.trim()
      ? sanitizeHtml(rejectionNote.trim().slice(0, 5000))
      : "";
  updateFields.rejectedAt = now;
  return updateFields;
}

async function findVisibleEmployerAppStatus(appId, employerId) {
  return Application.findOne({
    _id: appId,
    employerId,
    hiddenByEmployer: false,
  })
    .select("_id status")
    .lean();
}

async function settleSideEffects(tasks) {
  if (!tasks.length) return;
  const results = await Promise.allSettled(tasks.map((task) => task.promise));
  results.forEach((result, idx) => {
    if (result.status === "rejected") {
      const { label, meta } = tasks[idx];
      logger.warn({ err: result.reason, ...meta }, label);
    }
  });
}

function buildRejectionEmailPromise(previousApp, { reason, note, sendEmail }, actor) {
  const shouldSendEmail = sendEmail === "true" || sendEmail === "on" || sendEmail === true;
  if (!shouldSendEmail || !previousApp.email) return null;

  return sendRejectionEmail({
    toEmail: previousApp.email,
    candidateName: previousApp.fullName,
    companyName: actor.companyName,
    jobTitle: previousApp.jobId ? previousApp.jobId.title : "Vị trí tuyển dụng",
    reason,
    note,
    replyTo: actor.email,
  });
}

function buildStatusNotificationPromise(app, statusLabel, actor) {
  return createNotification({
    recipientId: app.candidateId,
    recipientType: "candidate",
    title: `Hồ sơ ứng tuyển được cập nhật: ${statusLabel}`,
    message: `${actor.companyName} đã chuyển hồ sơ của bạn cho vị trí "${app.jobId ? app.jobId.title : "Vị trí tuyển dụng"}" sang vòng: ${statusLabel}.`,
    link: "/candidate/applied-jobs",
    type: "status_change",
  });
}

async function transitionApplicationStatus({
  appId,
  employerId,
  status,
  rejectionReason,
  rejectionNote,
  sendEmail,
  actor,
}) {
  const now = new Date();
  const updateFields = buildStatusUpdateFields(status, { rejectionReason, rejectionNote, now });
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

  const previousStatus = previousApp.status;
  const statusLabel = APPLICATION_STATUS_LABELS[status] || status;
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

  if (previousApp.candidateId && previousStatus !== status) {
    sideEffects.push({
      label: "Lỗi tạo thông báo chuyển vòng hồ sơ",
      meta: { applicationId: previousApp._id },
      promise: buildStatusNotificationPromise(previousApp, statusLabel, actor),
    });
  }

  await settleSideEffects(sideEffects);

  return {
    ok: true,
    applicationId: previousApp._id,
    status,
    statusLabel,
  };
}

function buildFinalLocation(isOnline, cleanMeetingLink, cleanAddress, fallbackAddress) {
  if (isOnline) {
    return cleanMeetingLink ? `Google Meet / Zoom: ${cleanMeetingLink}` : "Online Meeting";
  }
  return cleanAddress || fallbackAddress || "Văn phòng công ty";
}

function trimmedString(value, maxLen) {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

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
      emailContent: rawEmailContent ? sanitizeHtml(rawEmailContent) : "",
      status: "pending",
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

  await settleSideEffects([
    {
      label: "Lỗi gửi email lịch phỏng vấn",
      meta: { applicationId: application._id },
      promise: sendInterviewInvitationEmail({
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
    },
    {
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
    },
  ]);
}

async function resolveInvitationRejectReason(appId, employerId, defaultMsg) {
  const existing = await findVisibleEmployerAppStatus(appId, employerId);
  if (!existing) {
    return { ok: false, redirectTo: "/employer/cvs", message: "Không tìm thấy hồ sơ CV yêu cầu." };
  }
  const msg = isTerminalLockedStatus(existing.status)
    ? "Không thể gửi thư mời phỏng vấn cho hồ sơ đã tuyển hoặc đã từ chối."
    : defaultMsg;
  return { ok: false, redirectTo: `/employer/cvs/${existing._id}`, message: msg };
}

function buildInvitationPayload(payload, actor, employerPhone, now) {
  const { subject, content, interviewDate, location } = payload || {};
  const cleanSubject = trimmedString(subject, 300);
  return {
    cleanSubject,
    invitationPayload: {
      sentAt: now,
      subject: cleanSubject,
      content: sanitizeHtml(content.trim()),
      employerEmail: actor.email,
      employerPhone: employerPhone || "",
      interviewDate: trimmedString(interviewDate, 200),
      location: trimmedString(location, 300),
    },
  };
}

async function sendInterviewInvitation({ appId, employerId, employerPhone, payload, actor }) {
  const { content } = payload || {};
  if (typeof content !== "string" || !content.trim()) {
    return resolveInvitationRejectReason(appId, employerId, "Nội dung thư mời phỏng vấn không được để trống.");
  }

  const now = new Date();
  const cutoff = new Date(now.getTime() - INVITE_RESEND_COOLDOWN_MS);
  const { cleanSubject, invitationPayload } = buildInvitationPayload(payload, actor, employerPhone, now);

  // Chiếm quyền gửi nguyên tử kèm điều kiện cooldown 60s & khóa trạng thái hired/rejected trước khi gọi SMTP
  const application = await Application.findOneAndUpdate(
    {
      _id: appId,
      employerId,
      hiddenByEmployer: false,
      status: { $nin: [APPLICATION_STATUS.HIRED, APPLICATION_STATUS.REJECTED] },
      $or: [
        { "interviewInvitation.sentAt": { $exists: false } },
        { "interviewInvitation.sentAt": null },
        { "interviewInvitation.sentAt": { $lte: cutoff } },
      ],
    },
    { $set: { interviewInvitation: invitationPayload } },
    { new: true }
  ).populate("jobId", "title slug");

  if (!application) {
    return resolveInvitationRejectReason(
      appId,
      employerId,
      "Bạn vừa gửi thư mời phỏng vấn cho hồ sơ này. Vui lòng đợi ít nhất 60 giây trước khi gửi lại."
    );
  }

  const jobTitle = application.jobId ? application.jobId.title : "";
  const finalSubject = cleanSubject || `[Thư Mời Phỏng Vấn] ${jobTitle}`;
  const postUpdate = {};
  if (!cleanSubject) postUpdate["interviewInvitation.subject"] = finalSubject;
  if (application.status === APPLICATION_STATUS.PENDING) {
    postUpdate.status = APPLICATION_STATUS.APPROVED;
    postUpdate.reviewedAt = now;
  }
  if (Object.keys(postUpdate).length > 0) {
    await Application.updateOne({ _id: application._id }, { $set: postUpdate });
  }

  await settleSideEffects([
    {
      label: "Lỗi khi gửi email thư mời",
      meta: { applicationId: application._id },
      promise: sendInterviewInvitationEmail({
        toEmail: application.email,
        candidateName: application.fullName,
        companyName: actor.companyName,
        jobTitle: jobTitle || "Vị trí tuyển dụng",
        subject: finalSubject,
        content: invitationPayload.content,
        interviewDate: invitationPayload.interviewDate,
        location: invitationPayload.location,
        replyTo: actor.email,
        contactPhone: employerPhone,
      }),
    },
  ]);

  return { ok: true, application };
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

  const now = new Date();
  const cutoff = new Date(now.getTime() - SCHEDULE_RESEND_COOLDOWN_MS);
  const scheduleRecord = { ...parsed.scheduleRecord, sentAt: now };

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

    const previousStatus = app.status;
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

    bulkOps.push({
      updateOne: {
        filter: { _id: app._id, employerId, hiddenByEmployer: false },
        update: { $set: setFields },
      },
    });
    updatedCount += 1;

    if (app.candidateId && previousStatus !== status) {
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
  ALLOWED_TRANSITIONS,
  INVITE_RESEND_COOLDOWN_MS,
  SCHEDULE_RESEND_COOLDOWN_MS,
  MAX_BULK_STATUS_IDS,
  isValidApplicationStatus,
  parseBulkApplicationIds,
  transitionApplicationStatus,
  sendInterviewInvitation,
  scheduleInterview,
  bulkUpdateApplicationStatus,
};
