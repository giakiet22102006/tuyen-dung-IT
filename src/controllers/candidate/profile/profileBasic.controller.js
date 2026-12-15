// src/controllers/candidate/profile/profileBasic.controller.js
const { Candidate } = require("../../../models");
const { uploadAvatar, deleteFile, setPdfInlineHeaders } = require("../../../services/storage.service");
const { generateItProfilePdf } = require("../../../services/pdfGenerator.service");
const { CITIES, POSITIONS, WORKING_FORMS } = require("../../../config/constants");
const env = require("../../../config/env");
const logger = require("../../../utils/logger");
const { runBackgroundTask } = require("../../../utils/serverlessTask");
const {
  NOTICE_PERIOD_OPTIONS,
  safeStr,
  computeItProfileCompleteness,
  buildItProfilePayload,
} = require("./itProfileParser.helper");

async function applyUploadedAvatar(req, candidate) {
  if (!req.file) return { ok: true };
  try {
    const uploaded = await uploadAvatar(req.file);
    if (uploaded) {
      if (candidate.avatar && candidate.avatar.key) {
        const oldAvatarKey = candidate.avatar.key;
        await runBackgroundTask(() => deleteFile(oldAvatarKey, "avatars"), "delete_old_candidate_avatar");
      }
      candidate.avatar = uploaded;
    }
    return { ok: true };
  } catch (uploadErr) {
    logger.warn({ err: uploadErr, candidateId: req.user?._id }, "Lỗi tải lên ảnh đại diện ứng viên");
    const safeAvatarErr =
      env.NODE_ENV === "production"
        ? "Không thể tải lên ảnh đại diện. Vui lòng kiểm tra định dạng JPG, PNG hoặc WebP và thử lại."
        : uploadErr.message;
    return { ok: false, errorMessage: safeAvatarErr };
  }
}

const renderProfile = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).lean();
  res.render("pages/candidate-profile", {
    title: "Thông tin cá nhân (Ứng viên)",
    candidate,
    errors: {},
  });
};

const postProfile = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id);
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  const { fullName, phone } = req.body;
  if (typeof fullName !== "string" || !fullName.trim()) {
    return res.status(400).render("pages/candidate-profile", {
      title: "Thông tin cá nhân (Ứng viên)",
      candidate: { ...candidate.toObject(), ...req.body },
      errors: { fullName: "Họ tên không được để trống" },
    });
  }

  candidate.fullName = fullName.trim().slice(0, 120);
  candidate.phone = safeStr(phone, 30);

  const avatarResult = await applyUploadedAvatar(req, candidate);
  if (!avatarResult.ok) {
    return res.status(400).render("pages/candidate-profile", {
      title: "Thông tin cá nhân (Ứng viên)",
      candidate: { ...candidate.toObject(), ...req.body },
      errors: { avatar: avatarResult.errorMessage },
    });
  }

  await candidate.save();
  req.flash("success", "Cập nhật thông tin cá nhân thành công!");
  res.redirect("/candidate/profile");
};

const renderItProfile = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).lean();
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  const completeness = computeItProfileCompleteness(candidate);

  res.render("pages/candidate-it-profile", {
    title: "Hồ sơ IT Profile Trực Tuyến - VN.ITJobs",
    candidate,
    profile: candidate.itProfile || {},
    completeness,
    positions: POSITIONS,
    cities: CITIES,
    workingForms: WORKING_FORMS,
    noticePeriods: NOTICE_PERIOD_OPTIONS,
  });
};

const postItProfile = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id);
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  // Giữ nguyên preferredCity hiện tại nếu form không gửi lên hoặc gửi rỗng
  const existingCity = candidate.itProfile?.preferredCity || "ha-noi";
  candidate.itProfile = buildItProfilePayload(req.body, existingCity);

  await candidate.save();
  req.flash("success", "Cập nhật hồ sơ IT Profile thành công!");
  res.redirect("/candidate/it-profile");
};

const streamItProfilePdf = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).lean();
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  const pdfBuffer = await generateItProfilePdf(candidate);
  const safeBase =
    (candidate.fullName || "IT_Profile")
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .trim()
      .replace(/\s+/g, "_")
      .slice(0, 80) || "IT_Profile";

  setPdfInlineHeaders(res, `CV_${safeBase}.pdf`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(pdfBuffer);
};

module.exports = {
  renderProfile,
  postProfile,
  renderItProfile,
  postItProfile,
  streamItProfilePdf,
};
