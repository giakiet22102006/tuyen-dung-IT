// src/services/jobAlertSub.service.js
const { JobAlert } = require("../models");

const MAX_ALERTS_PER_EMAIL = 10;
const ALLOWED_FREQUENCIES = new Set(["instant", "daily", "weekly"]);

function trimBounded(val, maxLen) {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : "";
}

function resolveVerifiedCandidateId(cleanEmail, reqUser, reqRole) {
  if (!reqUser || reqRole !== "candidate") return null;
  const callerEmail = String(reqUser.email || "").toLowerCase().trim();
  return cleanEmail === callerEmail ? reqUser._id : null;
}

function parseJobAlertInput(body, reqUser, reqRole) {
  const { email, keyword, city, position, frequency = "instant" } = body || {};
  if (typeof email !== "string" || !email.trim() || !email.includes("@")) {
    return { error: "Vui lòng nhập địa chỉ email hợp lệ!" };
  }

  const cleanEmail = email.toLowerCase().trim().slice(0, 150);
  // Chỉ gắn candidateId khi email đăng ký khớp chính xác email đã xác thực của ứng viên hiện tại
  return {
    email: cleanEmail,
    keyword: trimBounded(keyword, 100),
    city: trimBounded(city, 50),
    position: trimBounded(position, 50),
    frequency: ALLOWED_FREQUENCIES.has(frequency) ? frequency : "instant",
    candidateId: resolveVerifiedCandidateId(cleanEmail, reqUser, reqRole),
  };
}

async function reactivateOwnedAlert(alert, candidateId) {
  const isVerifiedOwner =
    Boolean(candidateId) &&
    (!alert.candidateId || String(alert.candidateId) === String(candidateId));
  if (!isVerifiedOwner) {
    return { reactivated: false, blockedUnverified: !alert.isActive };
  }

  // Chỉ chủ sở hữu đã xác thực mới được kích hoạt lại alert đã hủy (isActive: false) hoặc gắn candidateId
  const wasInactive = !alert.isActive;
  let needsSave = false;
  if (wasInactive) {
    alert.isActive = true;
    needsSave = true;
  }
  if (!alert.candidateId) {
    alert.candidateId = candidateId;
    needsSave = true;
  }
  if (needsSave) {
    await alert.save();
  }
  return { reactivated: wasInactive, blockedUnverified: false };
}

async function createAlertWithRaceFallback(payload) {
  const { email, keyword, city, position, frequency, candidateId } = payload;
  try {
    return await JobAlert.create({
      email,
      keyword,
      city,
      position,
      frequency,
      candidateId,
      isActive: true,
    });
  } catch (createErr) {
    if (createErr && createErr.code === 11000) {
      // Concurrent creation race: một request khác vừa tạo đúng bản ghi này trước đó
      return JobAlert.findOne({ email, keyword, city, position });
    }
    throw createErr;
  }
}

async function subscribeJobAlert(input) {
  const { email, keyword, city, position, candidateId } = input;
  const existing = await JobAlert.findOne({ email, keyword, city, position });

  if (existing) {
    const reactivateStatus = await reactivateOwnedAlert(existing, candidateId);
    if (reactivateStatus.blockedUnverified) {
      return {
        ok: false,
        statusCode: 409,
        code: "LOGIN_REQUIRED_TO_REACTIVATE",
        message:
          "Email này đã hủy đăng ký tiêu chí này trước đó. Vui lòng đăng nhập bằng tài khoản ứng viên để kích hoạt lại.",
      };
    }
    return { ok: true, alert: existing };
  }

  const existingCount = await JobAlert.countDocuments({ email });
  if (existingCount >= MAX_ALERTS_PER_EMAIL) {
    return {
      ok: false,
      statusCode: 429,
      message: `Email này đã đạt giới hạn tối đa ${MAX_ALERTS_PER_EMAIL} thông báo việc làm.`,
    };
  }

  const alert = await createAlertWithRaceFallback(input);
  return { ok: true, alert };
}

module.exports = {
  MAX_ALERTS_PER_EMAIL,
  parseJobAlertInput,
  subscribeJobAlert,
};
