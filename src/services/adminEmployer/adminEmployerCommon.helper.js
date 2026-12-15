// src/services/adminEmployer/adminEmployerCommon.helper.js
const crypto = require("crypto");
const { Job } = require("../../models");
const { CITIES } = require("../../config/constants");
const mailService = require("../mail.service");
const { clearStatsCache } = require("../job.service");
const { clearMenuCache } = require("../menu.service");
const sanitizeHtml = require("../../utils/sanitizeHtml");
const { runBackgroundTask } = require("../../utils/serverlessTask");
const { htmlToPlainText } = require("../../utils/securityHelpers");

const ALLOWED_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const SORT_MAP = {
  oldest: { createdAt: 1 },
  "name-asc": { companyName: 1 },
  "name-desc": { companyName: -1 },
};

function cleanPlainReason(raw, maxLen = 1000) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed ? htmlToPlainText(sanitizeHtml(trimmed)) : "";
}

async function dispatchEmployerStatusEmail({ toEmail, companyName, status, reason = "" }) {
  if (!toEmail || typeof mailService.sendEmployerStatusEmail !== "function") return;
  await runBackgroundTask(
    () =>
      mailService.sendEmployerStatusEmail({
        toEmail,
        companyName,
        status,
        reason,
      }),
    `employer.${status}.email`
  );
}

function generateTempPassword() {
  return `Itj1@${crypto.randomBytes(12).toString("base64url")}`;
}

function invalidatePublicCaches() {
  clearStatsCache();
  clearMenuCache();
}

/**
 * Filter các tin tuyển dụng được phép kích hoạt lại khi Admin duyệt / mở khóa / khôi phục NTD:
 * loại trừ tin đã xóa mềm, tin nháp, tin NTD chủ động tạm dừng (pausedByEmployer) và tin quá hạn deadline.
 */
function buildReactivatableEmployerJobsFilter(employerIdCond, now = new Date()) {
  return {
    employerId: employerIdCond,
    deletedAt: null,
    isDraft: { $ne: true },
    pausedByEmployer: { $ne: true },
    $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: now } }],
  };
}

/**
 * Đánh dấu pausedByEmployer=true cho các tin non-draft đã ở trạng thái employerActive=false
 * trước khi Admin khóa/xóa mềm NTD (bảo toàn dữ liệu legacy trước Wave 1).
 */
async function backfillEmployerPausedJobs(employerIdCond) {
  await Job.updateMany(
    {
      employerId: employerIdCond,
      deletedAt: null,
      isDraft: { $ne: true },
      employerActive: false,
      pausedByEmployer: { $ne: true },
    },
    { $set: { pausedByEmployer: true } }
  );
}

module.exports = {
  ALLOWED_CITY_VALUES,
  SORT_MAP,
  cleanPlainReason,
  dispatchEmployerStatusEmail,
  generateTempPassword,
  invalidatePublicCaches,
  buildReactivatableEmployerJobsFilter,
  backfillEmployerPausedJobs,
};
