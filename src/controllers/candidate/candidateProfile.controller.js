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

const VALID_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const safeStr = (val, maxLen = 500) => (typeof val === "string" ? val.trim().slice(0, maxLen) : "");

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
  const errors = {};

  if (typeof fullName !== "string" || !fullName.trim()) {
    errors.fullName = "Họ tên không được để trống";
  }

  if (Object.keys(errors).length > 0) {
    return res.status(400).render("pages/candidate-profile", {
      title: "Thông tin cá nhân (Ứng viên)",
      candidate: { ...candidate.toObject(), ...req.body },
      errors,
    });
  }

  candidate.fullName = fullName.trim().slice(0, 120);
  candidate.phone = safeStr(phone, 30);

  // Xử lý upload Avatar nếu có
  if (req.file) {
    try {
      const uploaded = await uploadAvatar(req.file);
      if (uploaded) {
        if (candidate.avatar && candidate.avatar.key) {
          deleteFile(candidate.avatar.key, "avatars");
        }
        candidate.avatar = uploaded;
      }
    } catch (uploadErr) {
      logger.warn({ err: uploadErr, candidateId: req.user?._id }, "Lỗi tải lên ảnh đại diện ứng viên");
      const safeAvatarErr =
        env.NODE_ENV === "production"
          ? "Không thể tải lên ảnh đại diện. Vui lòng kiểm tra định dạng JPG, PNG hoặc WebP và thử lại."
          : uploadErr.message;
      return res.status(400).render("pages/candidate-profile", {
        title: "Thông tin cá nhân (Ứng viên)",
        candidate: { ...candidate.toObject(), ...req.body },
        errors: { avatar: safeAvatarErr },
      });
    }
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

  const {
    title,
    level,
    yearsOfExperience,
    bio,
    githubUrl,
    linkedinUrl,
    portfolioUrl,
    skills,
    openToWork,
    expectedSalary,
    preferredCity,
    hideFromCurrentCompany,
    workExperience,
    projects,
    education,
    certificates,
  } = req.body;

  // Parse skills
  let skillList = [];
  if (typeof skills === "string") {
    skillList = skills.split(",").map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 50);
  } else if (Array.isArray(skills)) {
    skillList = skills
      .filter((s) => typeof s === "string")
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 50);
  }

  function safeParseArray(data) {
    if (Array.isArray(data)) return data;
    if (typeof data === "string") {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // Bỏ qua JSON không hợp lệ
      }
    }
    return [];
  }

  const workList = safeParseArray(workExperience)
    .filter((w) => w && typeof w === "object" && (w.company || w.position || w.description))
    .slice(0, 20)
    .map((w) => ({
      company: safeStr(w.company, 150),
      position: safeStr(w.position, 150),
      duration: safeStr(w.duration, 100),
      description: safeStr(w.description, 2000),
    }));
  const projectList = safeParseArray(projects)
    .filter((p) => p && typeof p === "object" && (p.name || p.role || p.techStack || p.description))
    .slice(0, 20)
    .map((p) => ({
      name: safeStr(p.name, 150),
      role: safeStr(p.role, 120),
      techStack: safeStr(p.techStack, 300),
      link: safeUrl(p.link),
      description: safeStr(p.description, 2000),
    }));
  const eduList = safeParseArray(education)
    .filter((e) => e && typeof e === "object" && (e.school || e.major || e.gradYear))
    .slice(0, 20)
    .map((e) => ({
      school: safeStr(e.school, 150),
      major: safeStr(e.major, 150),
      gradYear: safeStr(e.gradYear, 30),
    }));
  const certList = safeParseArray(certificates)
    .filter((c) => c && typeof c === "object" && (c.name || c.organization || c.year))
    .slice(0, 20)
    .map((c) => ({
      name: safeStr(c.name, 150),
      organization: safeStr(c.organization, 150),
      year: safeStr(c.year, 30),
    }));

  const isOpenToWork =
    openToWork === "true" ||
    openToWork === "on" ||
    openToWork === true ||
    openToWork === 1 ||
    openToWork === "1";

  // Giữ nguyên preferredCity hiện tại nếu form không gửi lên hoặc gửi rỗng
  const existingCity = candidate.itProfile?.preferredCity || "ha-noi";
  const rawCity = typeof preferredCity === "string" ? preferredCity.trim() : "";
  const resolvedCity = rawCity && VALID_CITY_VALUES.has(rawCity) ? rawCity : existingCity;
  const resolvedLevel = safeStr(level, 50) || "junior";

  const parsedSalary = Number(expectedSalary);
  const parsedYears = Number(yearsOfExperience);

  candidate.itProfile = {
    title: safeStr(title, 200),
    level: resolvedLevel,
    yearsOfExperience: Number.isFinite(parsedYears) && parsedYears >= 0 ? Math.min(50, parsedYears) : 0,
    openToWork: isOpenToWork,
    expectedSalary: Number.isFinite(parsedSalary) && parsedSalary >= 0 ? parsedSalary : 0,
    preferredCity: resolvedCity,
    hideFromCurrentCompany: safeStr(hideFromCurrentCompany, 200),
    bio: safeStr(bio, 5000),
    githubUrl: safeUrl(githubUrl),
    linkedinUrl: safeUrl(linkedinUrl),
    portfolioUrl: safeUrl(portfolioUrl),
    skills: skillList,
    workExperience: workList,
    projects: projectList,
    education: eduList,
    certificates: certList,
    updatedAt: new Date(),
  };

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
    req.flash("error", "Vui lòng chọn file CV định dạng PDF (tối đa 5MB).");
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
      deleteCV(oldKey);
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
    deleteCV(candidate.defaultCv.key);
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
