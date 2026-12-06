// src/controllers/candidate/candidateProfile.controller.js
const {
  Candidate,
  Application,
  SavedJob,
  CompanyFollow,
  JobAlert,
  Notification,
  Employer,
} = require("../../models");
const storageService = require("../../services/storage.service");
const { uploadAvatar, deleteFile, uploadCV, deleteCV, ensureCVBuffer, setPdfInlineHeaders } = storageService;
const { comparePassword } = require("../../services/auth.service");
const { generateItProfilePdf } = require("../../services/pdfGenerator.service");
const { CITIES, POSITIONS, WORKING_FORMS } = require("../../config/constants");
const { safeUrl } = require("../../utils/securityHelpers");
const { clearAuthCookie, isGoogleNoPasswordUser } = require("../../utils/authFlowHelpers");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const { runBackgroundTask } = require("../../utils/serverlessTask");

const VALID_CITY_VALUES = new Set(CITIES.map((c) => c.value));
const VALID_WORKING_FORMS = new Set(["", "office", "remote", "flexible"]);
const VALID_NOTICE_PERIODS = new Set(["", "immediate", "2_weeks", "1_month", "negotiable"]);
const NOTICE_PERIOD_OPTIONS = [
  { value: "", label: "Chưa chọn" },
  { value: "immediate", label: "Có thể nhận việc ngay" },
  { value: "2_weeks", label: "Sau 2 tuần" },
  { value: "1_month", label: "Sau 1 tháng" },
  { value: "negotiable", label: "Thương lượng" },
];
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

function parseWorkExperienceList(raw) {
  return safeParseArray(raw)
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
}

function parseProjectsList(raw) {
  return safeParseArray(raw)
    .filter((p) => p && typeof p === "object" && (p.name || p.role || p.techStack || p.description))
    .slice(0, 20)
    .map((p) => ({
      name: safeStr(p.name, 150),
      role: safeStr(p.role, 120),
      techStack: safeStr(p.techStack, 300),
      link: safeUrl(p.link),
      description: safeStr(p.description, 2000),
    }));
}

function parseEducationList(raw) {
  return safeParseArray(raw)
    .filter((e) => e && typeof e === "object" && (e.school || e.major || e.gradYear))
    .slice(0, 20)
    .map((e) => ({
      school: safeStr(e.school, 150),
      major: safeStr(e.major, 150),
      gradYear: safeStr(e.gradYear, 30),
    }));
}

function parseCertificatesList(raw) {
  return safeParseArray(raw)
    .filter((c) => c && typeof c === "object" && (c.name || c.organization || c.year))
    .slice(0, 20)
    .map((c) => ({
      name: safeStr(c.name, 150),
      organization: safeStr(c.organization, 150),
      year: safeStr(c.year, 30),
    }));
}

function parseLanguagesList(raw) {
  return safeParseArray(raw)
    .filter((l) => l && typeof l === "object" && (l.name || l.level))
    .slice(0, 15)
    .map((l) => ({
      name: safeStr(l.name, 80),
      level: safeStr(l.level, 80),
    }));
}

const hasValidArrayItem = (arr, predicate) => Array.isArray(arr) && arr.some(predicate);

const COMPLETENESS_RULES = [
  { weight: 15, label: "Chức danh chuyên môn", check: (p) => Boolean(typeof p.title === "string" && p.title.trim()) },
  {
    weight: 15,
    label: "Kỹ năng công nghệ cốt lõi",
    check: (p) => hasValidArrayItem(p.skills, (s) => typeof s === "string" && s.trim()),
  },
  {
    weight: 10,
    label: "Giới thiệu bản thân (Bio ≥ 20 ký tự)",
    check: (p) => typeof p.bio === "string" && p.bio.trim().length >= 20,
  },
  {
    weight: 15,
    label: "Kinh nghiệm làm việc",
    check: (p) => hasValidArrayItem(p.workExperience, (w) => w && (w.company || w.position)),
  },
  { weight: 10, label: "Dự án tiêu biểu", check: (p) => hasValidArrayItem(p.projects, (pr) => pr && pr.name) },
  { weight: 10, label: "Học vấn", check: (p) => hasValidArrayItem(p.education, (e) => e && e.school) },
  { weight: 10, label: "Ngoại ngữ", check: (p) => hasValidArrayItem(p.languages, (l) => l && l.name) },
  {
    weight: 5,
    label: "Liên kết GitHub / LinkedIn / Portfolio",
    check: (p) => Boolean(p.githubUrl || p.linkedinUrl || p.portfolioUrl),
  },
  {
    weight: 5,
    label: "Hình thức làm việc mong muốn",
    check: (p) => Boolean(p.preferredWorkingForm && VALID_WORKING_FORMS.has(p.preferredWorkingForm)),
  },
  {
    weight: 5,
    label: "Thời gian có thể nhận việc",
    check: (p) => Boolean(p.noticePeriod && VALID_NOTICE_PERIODS.has(p.noticePeriod)),
  },
];

function computeItProfileCompleteness(candidate) {
  const p = (candidate && candidate.itProfile) || {};
  let score = 0;
  const missingItems = [];
  for (const rule of COMPLETENESS_RULES) {
    if (rule.check(p)) {
      score += rule.weight;
    } else {
      missingItems.push(rule.label);
    }
  }
  return { score: Math.min(100, score), missingItems };
}

const TRUTHY_FLAG_VALUES = new Set(["true", "on", true, 1, "1"]);

function pickAllowedString(raw, allowedSet, fallback = "") {
  const clean = typeof raw === "string" ? raw.trim() : "";
  return clean && allowedSet.has(clean) ? clean : fallback;
}

function parseNonNegativeNumber(raw, maxVal = Infinity) {
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? Math.min(maxVal, num) : 0;
}

function buildItProfilePayload(body, existingCity) {
  return {
    title: safeStr(body.title, 200),
    level: safeStr(body.level, 50) || "junior",
    yearsOfExperience: parseNonNegativeNumber(body.yearsOfExperience, 50),
    openToWork: TRUTHY_FLAG_VALUES.has(body.openToWork),
    expectedSalary: parseNonNegativeNumber(body.expectedSalary),
    preferredCity: pickAllowedString(body.preferredCity, VALID_CITY_VALUES, existingCity),
    preferredWorkingForm: pickAllowedString(body.preferredWorkingForm, VALID_WORKING_FORMS, ""),
    noticePeriod: pickAllowedString(body.noticePeriod, VALID_NOTICE_PERIODS, ""),
    hideFromCurrentCompany: safeStr(body.hideFromCurrentCompany, 200),
    bio: safeStr(body.bio, 5000),
    githubUrl: safeUrl(body.githubUrl),
    linkedinUrl: safeUrl(body.linkedinUrl),
    portfolioUrl: safeUrl(body.portfolioUrl),
    skills: parseSkillsInput(body.skills),
    workExperience: parseWorkExperienceList(body.workExperience),
    projects: parseProjectsList(body.projects),
    education: parseEducationList(body.education),
    certificates: parseCertificatesList(body.certificates),
    languages: parseLanguagesList(body.languages),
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

/**
 * NĐ 13/2023/NĐ-CP: Xuất toàn bộ dữ liệu cá nhân của ứng viên dạng JSON (loại bỏ tuyệt đối bí mật bảo mật)
 */
const exportCandidateData = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id)
    .select("-password -tokenVersion -googleId -__v")
    .lean();
  if (!candidate) {
    return res.status(404).json({ success: false, message: "Không tìm thấy tài khoản ứng viên." });
  }

  const cleanEmail = (candidate.email || "").toLowerCase().trim();
  const [applications, savedJobs, followedCompanies, jobAlerts] = await Promise.all([
    Application.find({ candidateId: req.user._id }).select("-__v").lean(),
    SavedJob.find({ candidateId: req.user._id }).select("-__v").lean(),
    CompanyFollow.find({ candidateId: req.user._id }).select("-__v").lean(),
    JobAlert.find({
      $or: [{ candidateId: req.user._id }, { email: cleanEmail, candidateId: null }],
    })
      .select("-unsubscribeToken -__v")
      .lean(),
  ]);

  const safeProfile = { ...candidate };
  delete safeProfile.password;
  delete safeProfile.tokenVersion;
  delete safeProfile.googleId;

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    regulation: "Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân",
    profile: safeProfile,
    itProfile: safeProfile.itProfile || {},
    applications,
    savedJobs,
    followedCompanies,
    jobAlerts,
  };

  res.setHeader("Content-Disposition", 'attachment; filename="vn-itjobs-my-data.json"');
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).json(exportPayload);
};

async function verifyAccountDeletionAuth(candidate, body) {
  if (isGoogleNoPasswordUser(candidate)) {
    const confirmText = typeof body?.confirmText === "string" ? body.confirmText.trim() : "";
    if (confirmText !== "XOA TAI KHOAN") {
      return {
        ok: false,
        message: 'Vui lòng nhập chính xác cụm từ "XOA TAI KHOAN" để xác nhận xóa tài khoản.',
      };
    }
    return { ok: true };
  }

  const rawPassword = typeof body?.password === "string" ? body.password : "";
  if (!rawPassword || !candidate.password) {
    return { ok: false, message: "Vui lòng nhập mật khẩu hiện tại để xác nhận xóa tài khoản." };
  }
  const matched = await comparePassword(rawPassword, candidate.password);
  if (!matched) {
    return { ok: false, message: "Mật khẩu xác nhận không chính xác. Không thể xóa tài khoản." };
  }
  return { ok: true };
}

/**
 * NĐ 13/2023/NĐ-CP: Tự xóa tài khoản, dọn dẹp file & dữ liệu liên quan, ẩn danh hóa hồ sơ
 */
const postDeleteAccount = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).select("+password");
  if (!candidate) {
    clearAuthCookie(res);
    return res.redirect("/");
  }

  const authCheck = await verifyAccountDeletionAuth(candidate, req.body);
  if (!authCheck.ok) {
    req.flash("error", authCheck.message);
    return res.redirect("/candidate/profile");
  }

  const avatarKey = candidate.avatar && candidate.avatar.key ? candidate.avatar.key : "";
  const cvKey = candidate.defaultCv && candidate.defaultCv.key ? candidate.defaultCv.key : "";
  const cleanEmail = (candidate.email || "").toLowerCase().trim();

  // Bắt buộc await toàn bộ tác vụ dọn dẹp file & bản ghi liên quan trước khi trả response (an toàn trên Vercel Serverless)
  const cleanupTasks = [
    avatarKey ? storageService.deleteFile(avatarKey, "avatars") : Promise.resolve(),
    cvKey ? storageService.deleteCV(cvKey) : Promise.resolve(),
    SavedJob.deleteMany({ candidateId: candidate._id }),
    CompanyFollow.deleteMany({ candidateId: candidate._id }),
    JobAlert.deleteMany({
      $or: [{ candidateId: candidate._id }, { email: cleanEmail, candidateId: null }],
    }),
    Notification.deleteMany({ recipientId: candidate._id, recipientType: "candidate" }),
    Employer.updateMany(
      { savedCandidateIds: candidate._id },
      { $pull: { savedCandidateIds: candidate._id } }
    ),
  ];

  const cleanupResults = await Promise.allSettled(cleanupTasks);
  cleanupResults.forEach((result, idx) => {
    if (result.status === "rejected") {
      logger.warn(
        { err: result.reason, taskIndex: idx, candidateId: candidate._id },
        "Lỗi dọn dẹp một phần dữ liệu khi ứng viên tự xóa tài khoản"
      );
    }
  });

  candidate.deletedAt = new Date();
  candidate.email = `deleted_${candidate._id}@anonymized.local`;
  candidate.fullName = "Tài khoản đã xóa";
  candidate.phone = "";
  candidate.googleId = null;
  candidate.avatar = { url: "", key: "" };
  candidate.defaultCv = { key: "", originalName: "", size: 0, uploadedAt: null };
  candidate.itProfile = {
    title: "",
    level: "junior",
    yearsOfExperience: 0,
    bio: "",
    githubUrl: "",
    linkedinUrl: "",
    portfolioUrl: "",
    skills: [],
    openToWork: false,
    hideFromCurrentCompany: "",
    expectedSalary: 0,
    preferredCity: "ha-noi",
    preferredWorkingForm: "",
    noticePeriod: "",
    workExperience: [],
    education: [],
    projects: [],
    certificates: [],
    languages: [],
    updatedAt: null,
  };
  candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;
  await candidate.save();

  clearAuthCookie(res);
  req.flash(
    "success",
    "Tài khoản và dữ liệu cá nhân của bạn đã được xóa và ẩn danh hóa theo quy định Nghị định 13/2023/NĐ-CP."
  );
  return res.redirect("/");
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
  exportCandidateData,
  postDeleteAccount,
  computeItProfileCompleteness,
};
