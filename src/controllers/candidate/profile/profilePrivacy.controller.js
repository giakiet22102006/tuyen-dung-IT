// src/controllers/candidate/profile/profilePrivacy.controller.js
const {
  Candidate,
  Application,
  SavedJob,
  CompanyFollow,
  JobAlert,
  Notification,
  Employer,
} = require("../../../models");
const storageService = require("../../../services/storage.service");
const { comparePassword } = require("../../../services/auth.service");
const { clearAuthCookie, isGoogleNoPasswordUser } = require("../../../utils/authFlowHelpers");
const logger = require("../../../utils/logger");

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

function anonymizeCandidateDoc(candidate) {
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

  anonymizeCandidateDoc(candidate);
  await candidate.save();

  clearAuthCookie(res);
  req.flash(
    "success",
    "Tài khoản và dữ liệu cá nhân của bạn đã được xóa và ẩn danh hóa theo quy định Nghị định 13/2023/NĐ-CP."
  );
  return res.redirect("/");
};

module.exports = {
  exportCandidateData,
  postDeleteAccount,
};
