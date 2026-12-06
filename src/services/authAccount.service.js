// src/services/authAccount.service.js
const { z } = require("zod");
const { Otp } = require("../models");
const { issueOtp } = require("./otp.service");
const { sendSecurityAlertEmail } = require("./mail.service");
const { changePasswordSchema } = require("../validators/auth.validator");
const { parseWithSchema } = require("../validators/validate.middleware");
const { buildClientRequestMeta } = require("../utils/authFlowHelpers");
const { runBackgroundTask } = require("../utils/serverlessTask");
const logger = require("../utils/logger");

const setInitialPasswordSchema = z
  .object({
    newPassword: z
      .string({ error: () => "Mật khẩu không được để trống" })
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
      .max(72, "Mật khẩu tối đa 72 ký tự")
      .regex(/[A-Za-z]/, "Mật khẩu phải chứa ít nhất một chữ cái")
      .regex(/[0-9]/, "Mật khẩu phải chứa ít nhất một chữ số"),
    confirmPassword: z
      .string({ error: () => "Xác nhận mật khẩu không được để trống" })
      .min(1, "Vui lòng xác nhận mật khẩu mới")
      .max(72, "Mật khẩu tối đa 72 ký tự"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  });

/**
 * Validate payload đổi mật khẩu hoặc đặt mật khẩu lần đầu cho tài khoản Google-only
 * bằng schema thống nhất (không cần sentinel password hack).
 */
function parsePasswordChangePayload(body, { isGoogleNoPassword = false } = {}) {
  const schema = isGoogleNoPassword ? setInitialPasswordSchema : changePasswordSchema;
  return parseWithSchema(schema, body || {});
}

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

async function sendSecurityLoginNotification(req, { toEmail, fullName, userType, loginTime, logContext }) {
  const { ip, userAgent } = buildClientRequestMeta(req);
  await runBackgroundTask(
    () =>
      sendSecurityAlertEmail({
        toEmail,
        fullName,
        userType,
        ip,
        userAgent,
        loginTime,
      }),
    logContext || "security_login_alert"
  );
}

module.exports = {
  setInitialPasswordSchema,
  parsePasswordChangePayload,
  rollbackOtpRecord,
  rollbackAccountRecord,
  revokeTokenVersion,
  issueAndDeliverOtp,
  sendSecurityLoginNotification,
};
