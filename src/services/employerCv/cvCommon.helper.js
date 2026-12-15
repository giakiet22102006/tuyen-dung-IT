// src/services/employerCv/cvCommon.helper.js
const { Application } = require("../../models");
const { APPLICATION_STATUS } = require("../../config/constants");
const { createNotification } = require("../notification.service");
const sanitizeHtml = require("../../utils/sanitizeHtml");
const logger = require("../../utils/logger");
const { htmlToPlainText } = require("../../utils/securityHelpers");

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

function cleanPlainText(raw, maxLen = 5000) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return "";
  // Sanitize trước để gỡ bỏ hoàn toàn thẻ nguy hiểm (<script>...</script>) cùng nội dung bên trong,
  // rồi giải mã sang plain-text sạch 1 lần để emailTemplates.js escapeHtml() đúng 1 lần (chống double-escape).
  return htmlToPlainText(sanitizeHtml(trimmed));
}

function trimmedString(value, maxLen) {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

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

function buildFinalLocation(isOnline, cleanMeetingLink, cleanAddress, fallbackAddress) {
  if (isOnline) {
    return cleanMeetingLink ? `Google Meet / Zoom: ${cleanMeetingLink}` : "Online Meeting";
  }
  return cleanAddress || fallbackAddress || "Văn phòng công ty";
}

module.exports = {
  SCHEDULE_RESEND_COOLDOWN_MS,
  MAX_BULK_STATUS_IDS,
  DEFAULT_REJECTION_REASON,
  ALLOWED_TRANSITIONS,
  cleanPlainText,
  trimmedString,
  isValidApplicationStatus,
  isTerminalLockedStatus,
  getAllowedFromStatuses,
  buildStatusHistoryEntry,
  findVisibleEmployerAppStatus,
  settleSideEffects,
  buildStatusNotificationPromise,
  buildFinalLocation,
};
