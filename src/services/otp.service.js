// src/services/otp.service.js
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { Otp } = require("../models");

const DEFAULT_OTP_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 5;

/**
 * Sinh mã OTP 6 chữ số, băm bằng bcrypt và ghi đè nguyên tử (atomic upsert) bản ghi OTP cùng loại.
 */
async function issueOtp({ email, userType, type, ttlMs = DEFAULT_OTP_TTL_MS }) {
  const cleanEmail = typeof email === "string" ? email.toLowerCase().trim() : "";
  const otpCode = crypto.randomInt(100000, 999999).toString();
  const otpHash = await bcrypt.hash(otpCode, 10);

  const filter = { email: cleanEmail, userType, type };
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

  let record;
  try {
    record = await Otp.findOneAndUpdate(filter, update, options);
  } catch (err) {
    if (err && err.code === 11000) {
      record = await Otp.findOneAndUpdate(filter, update, options);
    } else {
      throw err;
    }
  }

  return { otpCode, record };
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
};
