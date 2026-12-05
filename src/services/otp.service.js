// src/services/otp.service.js
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { Otp } = require("../models");

const DEFAULT_OTP_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_OTP_COOLDOWN_MS = process.env.NODE_ENV === "test" ? 0 : 60 * 1000;

function computeRetryAfterSec(updatedAt, cooldownMs) {
  const updatedMs = updatedAt instanceof Date ? updatedAt.getTime() : new Date(updatedAt).getTime();
  const elapsedMs = Date.now() - updatedMs;
  if (!Number.isFinite(elapsedMs) || elapsedMs >= cooldownMs) {
    return 0;
  }
  return Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000));
}

async function checkActiveCooldown(filter, cooldownMs) {
  const existing = await Otp.findOne(filter);
  if (!existing || !existing.updatedAt) {
    return null;
  }
  const retryAfterSec = computeRetryAfterSec(existing.updatedAt, cooldownMs);
  if (retryAfterSec > 0) {
    return { otpCode: null, record: existing, throttled: true, retryAfterSec };
  }
  return null;
}

async function upsertOtpWithCooldown(filter, update, options, cooldownMs, otpCode) {
  const conditionalFilter = {
    ...filter,
    updatedAt: { $not: { $gt: new Date(Date.now() - cooldownMs) } },
  };

  try {
    const record = await Otp.findOneAndUpdate(conditionalFilter, update, options);
    return { otpCode, record, throttled: false, retryAfterSec: 0 };
  } catch (err) {
    if (!err || err.code !== 11000) {
      throw err;
    }
    const throttledResult = await checkActiveCooldown(filter, cooldownMs);
    if (throttledResult) {
      return throttledResult;
    }
    const retryFilter = {
      ...filter,
      updatedAt: { $not: { $gt: new Date(Date.now() - cooldownMs) } },
    };
    const record = await Otp.findOneAndUpdate(retryFilter, update, options);
    return { otpCode, record, throttled: false, retryAfterSec: 0 };
  }
}

async function upsertOtpWithoutCooldown(filter, update, options) {
  try {
    return await Otp.findOneAndUpdate(filter, update, options);
  } catch (err) {
    if (err && err.code === 11000) {
      return await Otp.findOneAndUpdate(filter, update, options);
    }
    throw err;
  }
}

/**
 * Sinh mã OTP 6 chữ số, băm bằng bcrypt và ghi đè nguyên tử (atomic upsert) bản ghi OTP cùng loại.
 * Hỗ trợ cooldown nguyên tử (chống gửi dồn dập & ghi đè otpHash trong cửa sổ cooldownMs).
 */
async function issueOtp({
  email,
  userType,
  type,
  ttlMs = DEFAULT_OTP_TTL_MS,
  cooldownMs = DEFAULT_OTP_COOLDOWN_MS,
}) {
  const cleanEmail = typeof email === "string" ? email.toLowerCase().trim() : "";
  const filter = { email: cleanEmail, userType, type };

  if (cooldownMs > 0) {
    const throttledResult = await checkActiveCooldown(filter, cooldownMs);
    if (throttledResult) {
      return throttledResult;
    }
  }

  const otpCode = crypto.randomInt(100000, 999999).toString();
  const otpHash = await bcrypt.hash(otpCode, 10);

  const update = {
    $set: {
      otpHash,
      attempts: 0,
      isVerified: false,
      resetToken: null,
      expiresAt: new Date(Date.now() + ttlMs),
    },
  };
  const options = { upsert: true, new: true, setDefaultsOnInsert: true };

  if (cooldownMs > 0) {
    return upsertOtpWithCooldown(filter, update, options, cooldownMs, otpCode);
  }

  const record = await upsertOtpWithoutCooldown(filter, update, options);
  return { otpCode, record, throttled: false, retryAfterSec: 0 };
}

/**
 * Xác thực OTP an toàn chống TOCTOU brute-force:
 * Tăng attempts nguyên tử TRƯỚC khi chạy bcrypt.compare.
 */
async function verifyOtp({
  email,
  otp,
  userType,
  type,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  consumeOnSuccess = true,
  extraFilter = {},
}) {
  const cleanEmail = typeof email === "string" ? email.toLowerCase().trim() : "";
  const cleanOtp = typeof otp === "string" ? otp.trim() : "";

  const otpRecord = await Otp.findOneAndUpdate(
    {
      email: cleanEmail,
      userType,
      type,
      ...extraFilter,
      expiresAt: { $gt: new Date() },
      attempts: { $lt: maxAttempts },
    },
    { $inc: { attempts: 1 } },
    { new: true }
  );

  if (!otpRecord) {
    await Otp.deleteMany({
      email: cleanEmail,
      userType,
      type,
      attempts: { $gte: maxAttempts },
    });
    return { ok: false, reason: "expired_or_exhausted", remaining: 0 };
  }

  const isMatch = await bcrypt.compare(cleanOtp, otpRecord.otpHash);
  if (!isMatch) {
    if (otpRecord.attempts >= maxAttempts) {
      await Otp.deleteOne({ _id: otpRecord._id });
      return { ok: false, reason: "max_attempts", remaining: 0 };
    }
    return {
      ok: false,
      reason: "mismatch",
      remaining: Math.max(0, maxAttempts - otpRecord.attempts),
    };
  }

  if (consumeOnSuccess) {
    await Otp.deleteMany({ email: cleanEmail, userType, type });
  }

  return { ok: true, otpRecord };
}

module.exports = {
  issueOtp,
  verifyOtp,
  DEFAULT_OTP_TTL_MS,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_OTP_COOLDOWN_MS,
};
