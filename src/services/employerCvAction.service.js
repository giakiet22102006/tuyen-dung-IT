// src/services/employerCvAction.service.js
const { Application } = require("../models");
const { APPLICATION_STATUS, APPLICATION_STATUS_LABELS } = require("../config/constants");
const mailService = require("./mail.service");
const { createNotification } = require("./notification.service");
const sanitizeHtml = require("../utils/sanitizeHtml");
const logger = require("../utils/logger");
const { safeUrl, isValidObjectId, htmlToPlainText } = require("../utils/securityHelpers");
const { generateInterviewCancelIcs } = require("../utils/calendar");
const {
  parseVietnamDateTime,
  formatVietnamDateTime,
  buildInterviewIcs,
} = require("../utils/employerCvHelpers");

const SCHEDULE_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_BULK_STATUS_IDS = 50;
const DEFAULT_REJECTION_REASON = "Chưa phù hợp với yêu cầu vị trí tại thời điểm này";

function cleanPlainText(raw, maxLen = 5000) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return "";
  // Sanitize trước để gỡ bỏ hoàn toàn thẻ nguy hiểm (<script>...</script>) cùng nội dung bên trong,
  // rồi giải mã sang plain-text sạch 1 lần để emailTemplates.js escapeHtml() đúng 1 lần (chống double-escape).
  return htmlToPlainText(sanitizeHtml(trimmed));
}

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

function buildStatusHistoryEntry({ fromStatus, toStatus, actor, note = "", at = new Date() }) {
  const actorName = (actor && (actor.displayName || actor.name || actor.companyName)) || "HR Recruiter";
  return {
    fromStatus: fromStatus || "",
    toStatus,
    actorRole: "employer",
    actorName: String(actorName).slice(0, 160),
    note: cleanPlainText(note, 1000),
    at,
  };
}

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

function buildStatusNotificationPromise(app, statusLabel, actor, offerDetails) {
  const jobTitle = app.jobId ? app.jobId.title : "Vị trí tuyển dụng";
  if (offerDetails) {
    const salaryPart = offerDetails.salary ? ` Mức lương: ${offerDetails.salary}.` : "";
    return createNotification({
      recipientId: app.candidateId,
      recipientType: "candidate",
      title: `Bạn nhận được đề nghị tuyển dụng (Offer)!`,
      message: `${actor.companyName} đã gửi đề nghị tuyển dụng cho vị trí "${jobTitle}".${salaryPart} Vui lòng kiểm tra và phản hồi!`,
      link: "/candidate/applied-jobs",
      type: "status_change",
    });
  }

  return createNotification({
    recipientId: app.candidateId,
    recipientType: "candidate",
    title: `Hồ sơ ứng tuyển được cập nhật: ${statusLabel}`,
    message: `${actor.companyName} đã chuyển hồ sơ của bạn cho vị trí "${jobTitle}" sang vòng: ${statusLabel}.`,
    link: "/candidate/applied-jobs",
    type: "status_change",
  });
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

  const prev = await Application.findOne({
    _id: appId,
    employerId,
    hiddenByEmployer: false,
  })
    .select("_id status interviewSchedule.sequence")
    .lean();

  const now = new Date();
  const cutoff = new Date(now.getTime() - SCHEDULE_RESEND_COOLDOWN_MS);
  const nextSequence = prev && prev.interviewSchedule && Number.isInteger(prev.interviewSchedule.sequence)
    ? prev.interviewSchedule.sequence + 1
    : 0;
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

    const updateDoc = { $set: setFields };
    if (previousStatus !== status) {
      updateDoc.$push = {
        statusHistory: {
          $each: [buildStatusHistoryEntry({ fromStatus: previousStatus, toStatus: status, actor, at: now })],
          $slice: -50,
        },
      };
    }

    bulkOps.push({
      updateOne: {
        filter: { _id: app._id, employerId, hiddenByEmployer: false },
        update: updateDoc,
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
  SCHEDULE_RESEND_COOLDOWN_MS,
  MAX_BULK_STATUS_IDS,
  isValidApplicationStatus,
  parseBulkApplicationIds,
  transitionApplicationStatus,
  scheduleInterview,
  cancelInterview,
  bulkUpdateApplicationStatus,
};
