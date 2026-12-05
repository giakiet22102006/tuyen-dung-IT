// src/services/authAccount.service.js
const { Otp } = require("../models");
const { issueOtp } = require("./otp.service");
const { sendSecurityAlertEmail } = require("./mail.service");
const { buildClientRequestMeta } = require("../utils/authFlowHelpers");
const logger = require("../utils/logger");

async function rollbackOtpRecord(otpRecord, context = {}) {
  if (!otpRecord || !otpRecord._id) return;
  await Otp.deleteOne({ _id: otpRecord._id }).catch((err) => {
    logger.warn({ err, otpId: otpRecord._id, ...context }, "Không thể rollback bản ghi OTP sau khi gửi email thất bại");
  });
}

async function rollbackAccountRecord(Model, docId, context = {}) {
  if (!Model || !docId) return;
  await Model.deleteOne({ _id: docId }).catch((err) => {
    logger.warn({ err, docId, ...context }, "Không thể rollback tài khoản vừa tạo sau khi gửi email thất bại");
  });
}

async function revokeTokenVersion(Model, filter, update, context = {}) {
  await Model.updateOne(filter, update).catch((err) => {
    logger.warn({ err, ...context }, "Không thể tăng tokenVersion khi đăng xuất");
  });
}

/**
 * Cấp phát OTP và gửi email; tự động rollback bản ghi OTP (và tài khoản vừa tạo nếu có) khi SMTP thất bại.
 */
async function issueAndDeliverOtp({
  email,
  userType,
  type,
  ttlMs,
  sendEmail,
  rollbackModel = null,
  rollbackDocId = null,
  logContext = "Lỗi gửi email OTP",
}) {
  const issueParams = { email, userType, type };
  if (ttlMs !== undefined) {
    issueParams.ttlMs = ttlMs;
  }

  const { otpCode, record: createdOtp, throttled, retryAfterSec } = await issueOtp(issueParams);
  if (throttled) {
    return { ok: true, throttled: true, retryAfterSec };
  }

  try {
    const mailResult = await sendEmail(otpCode);
    if (mailResult && mailResult.success === false) {
      throw new Error(mailResult.error || "Không thể gửi email xác thực OTP.");
    }
    return { ok: true, throttled: false };
  } catch (err) {
    logger.error({ err, email, userType, type }, logContext);
    await rollbackOtpRecord(createdOtp, { email, userType, type });
    if (rollbackModel && rollbackDocId) {
      await rollbackAccountRecord(rollbackModel, rollbackDocId, { email, userType });
    }
    return { ok: false, throttled: false, err };
  }
}

function sendSecurityLoginNotification(req, { toEmail, fullName, userType, loginTime, logContext }) {
  const { ip, userAgent } = buildClientRequestMeta(req);
  sendSecurityAlertEmail({
    toEmail,
    fullName,
    userType,
    ip,
    userAgent,
    loginTime,
  }).catch((err) => logger.error({ err }, logContext));
}

module.exports = {
  rollbackOtpRecord,
  rollbackAccountRecord,
  revokeTokenVersion,
  issueAndDeliverOtp,
  sendSecurityLoginNotification,
};
