// src/controllers/candidate/candidateProfile.controller.js
const { Candidate } = require("../../models");
const {
  uploadAvatar,
  deleteFile,
  uploadCV,
  deleteCV,
  ensureCVBuffer,
  setPdfInlineHeaders,
} = require("../../services/storage.service");
const { generateItProfilePdf } = require("../../services/pdfGenerator.service");
const { CITIES, POSITIONS } = require("../../config/constants");
const { safeUrl } = require("../../utils/securityHelpers");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { runBackgroundTask } = require("../../utils/serverlessTask");

const VALID_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const safeStr = (val, maxLen = 500) => (typeof val === "string" ? val.trim().slice(0, maxLen) : "");

function safeParseArray(data) {
  if (Array.isArray(data)) return data;
  if (typeof data !== "string") return [];
  try {
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseSkillsInput(skills) {
  if (typeof skills === "string") {
    return skills.split(",").map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 50);
  }
  if (Array.isArray(skills)) {
    return skills
      .filter((s) => typeof s === "string")
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 50);
  }
  return [];
}

function buildItProfilePayload(body, existingCity) {
  const workList = safeParseArray(body.workExperience)
    .filter((w) => w && typeof w === "object" && (w.company || w.position || w.description))
    .slice(0, 20)
    .map((w) => {
      const isCurrent = w.isCurrent === true || w.isCurrent === "true" || w.isCurrent === "on";
      return {
        company: safeStr(w.company, 150),
        position: safeStr(w.position, 150),
        startDate: safeStr(w.startDate, 30),
        endDate: isCurrent ? "" : safeStr(w.endDate, 30),
        isCurrent,
        description: safeStr(w.description, 2000),
      };
    });

  const projectList = safeParseArray(body.projects)
    .filter((p) => p && typeof p === "object" && (p.name || p.role || p.techStack || p.description))
    .slice(0, 20)
    .map((p) => ({
      name: safeStr(p.name, 150),
      role: safeStr(p.role, 120),
      techStack: safeStr(p.techStack, 300),
      link: safeUrl(p.link),
      description: safeStr(p.description, 2000),
    }));

  const eduList = safeParseArray(body.education)
    .filter((e) => e && typeof e === "object" && (e.school || e.major || e.gradYear))
    .slice(0, 20)
    .map((e) => ({
      school: safeStr(e.school, 150),
      major: safeStr(e.major, 150),
      gradYear: safeStr(e.gradYear, 30),
    }));

  const certList = safeParseArray(body.certificates)
    .filter((c) => c && typeof c === "object" && (c.name || c.organization || c.year))
    .slice(0, 20)
    .map((c) => ({
      name: safeStr(c.name, 150),
      organization: safeStr(c.organization, 150),
      year: safeStr(c.year, 30),
    }));

  const { openToWork, preferredCity, expectedSalary, yearsOfExperience } = body;
  const isOpenToWork =
    openToWork === "true" ||
    openToWork === "on" ||
    openToWork === true ||
    openToWork === 1 ||
    openToWork === "1";

  const rawCity = typeof preferredCity === "string" ? preferredCity.trim() : "";
  const resolvedCity = rawCity && VALID_CITY_VALUES.has(rawCity) ? rawCity : existingCity;
  const parsedSalary = Number(expectedSalary);
  const parsedYears = Number(yearsOfExperience);

  return {
    title: safeStr(body.title, 200),
    level: safeStr(body.level, 50) || "junior",
    yearsOfExperience: Number.isFinite(parsedYears) && parsedYears >= 0 ? Math.min(50, parsedYears) : 0,
    openToWork: isOpenToWork,
    expectedSalary: Number.isFinite(parsedSalary) && parsedSalary >= 0 ? parsedSalary : 0,
    preferredCity: resolvedCity,
    hideFromCurrentCompany: safeStr(body.hideFromCurrentCompany, 200),
    bio: safeStr(body.bio, 5000),
    githubUrl: safeUrl(body.githubUrl),
    linkedinUrl: safeUrl(body.linkedinUrl),
    portfolioUrl: safeUrl(body.portfolioUrl),
    skills: parseSkillsInput(body.skills),
    workExperience: workList,
    projects: projectList,
    education: eduList,
    certificates: certList,
    updatedAt: new Date(),
  };
}

async function applyUploadedAvatar(req, candidate) {
  if (!req.file) return { ok: true };
  try {
    const uploaded = await uploadAvatar(req.file);
    if (uploaded) {
      if (candidate.avatar && candidate.avatar.key) {
        const oldAvatarKey = candidate.avatar.key;
        await runBackgroundTask(
          () => deleteFile(oldAvatarKey, "avatars"),
          "delete_old_candidate_avatar"
        );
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

  res.render("pages/candidate-it-profile", {
    title: "Hồ sơ IT Profile Trực Tuyến - VN.ITJobs",
    candidate,
    profile: candidate.itProfile || {},
    positions: POSITIONS,
    cities: CITIES,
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

const postUploadDefaultCv = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id);
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  if (!req.file) {
    req.flash("error", "Vui lòng chọn file CV định dạng PDF (tối đa 4MB).");
    return res.redirect("/candidate/profile");
  }

  try {
    const uploaded = await uploadCV(req.file);
    if (!uploaded || !uploaded.key) {
      req.flash("error", "Không thể lưu file CV mặc định. Vui lòng thử lại.");
      return res.redirect("/candidate/profile");
    }

    const oldKey = candidate.defaultCv && candidate.defaultCv.key;
    candidate.defaultCv = {
      key: uploaded.key,
      originalName: uploaded.originalName,
      size: uploaded.size,
      uploadedAt: new Date(),
    };
    await candidate.save();

    if (oldKey && oldKey !== uploaded.key) {
      await runBackgroundTask(() => deleteCV(oldKey), "delete_old_default_cv");
    }

    req.flash("success", "Đã cập nhật CV PDF mặc định thành công!");
    return res.redirect("/candidate/profile");
  } catch (err) {
    logger.warn({ err, candidateId: req.user?._id }, "Lỗi tải lên CV mặc định");
    req.flash(
      "error",
      env.NODE_ENV === "production"
        ? "File CV không đúng định dạng PDF hợp lệ hoặc không thể tải lên lúc này."
        : err.message || "File CV không đúng định dạng PDF hợp lệ."
    );
    return res.redirect("/candidate/profile");
  }
};

const postDeleteDefaultCv = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id);
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  if (candidate.defaultCv && candidate.defaultCv.key) {
    const oldCvKey = candidate.defaultCv.key;
    await runBackgroundTask(() => deleteCV(oldCvKey), "delete_default_cv");
  }

  candidate.defaultCv = {
    key: "",
    originalName: "",
    size: 0,
    uploadedAt: null,
  };
  await candidate.save();

  req.flash("success", "Đã xóa CV PDF mặc định.");
  return res.redirect("/candidate/profile");
};

const streamDefaultCvPdf = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).select("defaultCv").lean();
  if (!candidate || !candidate.defaultCv || !candidate.defaultCv.key) {
    return res.status(404).send("Không tìm thấy CV mặc định.");
  }

  const pdfBuffer = await ensureCVBuffer(candidate.defaultCv.key);
  if (!pdfBuffer) {
    return res.status(404).send("Không tìm thấy tệp CV mặc định.");
  }

  setPdfInlineHeaders(res, candidate.defaultCv.originalName || "Default_CV.pdf");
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
  postUploadDefaultCv,
  postDeleteDefaultCv,
  streamDefaultCvPdf,
};
