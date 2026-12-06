// src/routes/admin.route.js
const express = require("express");
const router = express.Router();

const adminAuth = require("../controllers/admin/adminAuth.controller");
const adminDashboard = require("../controllers/admin/adminDashboard.controller");
const adminEmployer = require("../controllers/admin/adminEmployer.controller");
const adminCandidate = require("../controllers/admin/adminCandidate.controller");
const adminJob = require("../controllers/admin/adminJob.controller");
const adminSkill = require("../controllers/admin/adminSkill.controller");
const adminLog = require("../controllers/admin/adminLog.controller");
const adminFeedback = require("../controllers/admin/adminFeedback.controller");
const adminReview = require("../controllers/admin/adminReview.controller");
const adminArticle = require("../controllers/admin/adminArticle.controller");
const adminSetting = require("../controllers/admin/adminSetting.controller");
const adminAccount = require("../controllers/admin/adminAccount.controller");

const {
  requireAdmin,
  requireSuperAdmin,
  adminSecurityHeaders,
  bypassCsrfIfLoggedOut,
} = require("../middlewares/auth.middleware");
const { doubleCsrfProtection } = require("../middlewares/csrf.middleware");
const { uploadArticleThumbnailMiddleware } = require("../middlewares/upload.middleware");
const {
  adminLoginRateLimiter,
  admin2faVerifyRateLimiter,
  aiRateLimiter,
} = require("../middlewares/rateLimit.middleware");
const asyncHandler = require("../utils/asyncHandler");
const { createValidateObjectIdParam } = require("../utils/securityHelpers");
const env = require("../config/env");

// Áp dụng header bảo mật chống robot cho toàn bộ trang Admin
router.use(adminSecurityHeaders);

// Validate ObjectId cho mọi tham số :id trên trang Admin (tránh CastError 500)
router.param("id", createValidateObjectIdParam(() => `/${env.ADMIN_PATH || "admin"}`));

// Auth routes
router.get("/login", adminAuth.renderLogin);
router.post("/login", adminLoginRateLimiter, doubleCsrfProtection, asyncHandler(adminAuth.postLogin));
router.get("/verify-2fa", adminAuth.renderVerify2Fa);
router.post("/verify-2fa", admin2faVerifyRateLimiter, doubleCsrfProtection, asyncHandler(adminAuth.postVerify2Fa));
router.post("/resend-2fa", adminLoginRateLimiter, doubleCsrfProtection, asyncHandler(adminAuth.postResend2Fa));
router.get("/change-password", requireAdmin, adminAuth.renderChangePassword);
router.post("/change-password", requireAdmin, adminLoginRateLimiter, doubleCsrfProtection, asyncHandler(adminAuth.postChangePassword));
router.post(
  "/logout",
  bypassCsrfIfLoggedOut("admin", "/" + (env.ADMIN_PATH || "admin") + "/login"),
  doubleCsrfProtection,
  asyncHandler(adminAuth.postLogout)
);

// Dashboard
router.get("/", requireAdmin, asyncHandler(adminDashboard.renderDashboard));

// Quản lý Nhà tuyển dụng
router.get("/employers", requireAdmin, asyncHandler(adminEmployer.renderList));
router.get("/employers/create", requireAdmin, adminEmployer.renderCreate);
router.post("/employers/create", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postCreate));
router.post("/employers/bulk", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postBulkAction));
router.get("/employers/:id", requireAdmin, asyncHandler(adminEmployer.renderDetail));
router.get("/employers/:id/edit", requireAdmin, asyncHandler(adminEmployer.renderEdit));
router.post("/employers/:id/edit", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postEdit));
router.post("/employers/:id/approve", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postApprove));
router.post("/employers/:id/reject", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postReject));
router.post("/employers/:id/ban", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postBan));
router.post("/employers/:id/unban", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postUnban));
router.post("/employers/:id/reset-password", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postResetPassword));
router.post("/employers/:id/delete", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postSoftDelete));
router.post("/employers/:id/restore", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postRestore));
router.post("/employers/:id/hard-delete", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postHardDelete));

// Quản lý Tin tuyển dụng tập trung (đăng ký /jobs/bulk TRƯỚC /jobs/:id/...)
router.get("/jobs", requireAdmin, asyncHandler(adminJob.renderList));
router.post("/jobs/bulk", requireAdmin, doubleCsrfProtection, asyncHandler(adminJob.postBulkAction));
router.get("/jobs/:id", requireAdmin, asyncHandler(adminJob.renderDetail));
router.post("/jobs/:id/restore", requireAdmin, doubleCsrfProtection, asyncHandler(adminJob.postRestore));
router.post("/jobs/:id/moderation", requireAdmin, doubleCsrfProtection, asyncHandler(adminEmployer.postToggleJobModeration));

// Quản lý Danh mục Kỹ năng IT
router.get("/skills", requireAdmin, asyncHandler(adminSkill.renderList));
router.post("/skills", requireAdmin, doubleCsrfProtection, asyncHandler(adminSkill.postCreate));
router.post("/skills/:id/edit", requireAdmin, doubleCsrfProtection, asyncHandler(adminSkill.postEdit));
router.post("/skills/:id/delete", requireAdmin, doubleCsrfProtection, asyncHandler(adminSkill.postDelete));
router.post("/skills/:id/merge", requireAdmin, doubleCsrfProtection, asyncHandler(adminSkill.postMerge));

// Quản lý Ứng viên
router.get("/candidates", requireAdmin, asyncHandler(adminCandidate.renderList));
router.get("/candidates/create", requireAdmin, adminCandidate.renderCreate);
router.post("/candidates/create", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postCreate));
router.post("/candidates/bulk", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postBulkAction));
router.get("/candidates/:id", requireAdmin, asyncHandler(adminCandidate.renderDetail));
router.get("/candidates/:id/edit", requireAdmin, asyncHandler(adminCandidate.renderEdit));
router.post("/candidates/:id/edit", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postEdit));
router.post("/candidates/:id/ban", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postBan));
router.post("/candidates/:id/unban", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postUnban));
router.post("/candidates/:id/reset-password", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postResetPassword));
router.post("/candidates/:id/delete", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postSoftDelete));
router.post("/candidates/:id/restore", requireAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postRestore));
router.post("/candidates/:id/hard-delete", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminCandidate.postHardDelete));

// Nhật ký hệ thống (Audit Logs)
router.get("/logs", requireAdmin, asyncHandler(adminLog.renderLogs));

// Quản lý Báo cáo sự cố & Đánh giá web
router.get("/feedbacks", requireAdmin, asyncHandler(adminFeedback.renderFeedbacks));
router.post("/feedbacks/:id/status", requireAdmin, doubleCsrfProtection, asyncHandler(adminFeedback.postUpdateStatus));
router.post("/feedbacks/:id/delete", requireAdmin, doubleCsrfProtection, asyncHandler(adminFeedback.postDeleteFeedback));

// Kiểm duyệt Đánh giá công ty (Company Reviews)
router.get("/reviews", requireAdmin, asyncHandler(adminReview.renderReviews));
router.post("/reviews/:id/toggle", requireAdmin, doubleCsrfProtection, asyncHandler(adminReview.postToggleReview));
router.post("/reviews/:id/delete", requireAdmin, doubleCsrfProtection, asyncHandler(adminReview.postDeleteReview));

// Quản lý Cẩm nang IT & Trợ lý AI Biên tập
router.get("/articles", requireAdmin, asyncHandler(adminArticle.renderList));
router.get("/articles/create", requireAdmin, adminArticle.renderCreate);
router.post("/articles/create", requireAdmin, uploadArticleThumbnailMiddleware, doubleCsrfProtection, asyncHandler(adminArticle.postCreate));
router.get("/articles/:id/edit", requireAdmin, asyncHandler(adminArticle.renderEdit));
router.post("/articles/:id/edit", requireAdmin, uploadArticleThumbnailMiddleware, doubleCsrfProtection, asyncHandler(adminArticle.postEdit));
router.post("/articles/:id/toggle-publish", requireAdmin, doubleCsrfProtection, asyncHandler(adminArticle.postTogglePublish));
router.post("/articles/:id/delete", requireAdmin, doubleCsrfProtection, asyncHandler(adminArticle.postDelete));
router.post("/articles/ai-generate", requireAdmin, aiRateLimiter, doubleCsrfProtection, asyncHandler(adminArticle.postAiGenerate));
router.post("/articles/ai-curate", requireAdmin, aiRateLimiter, doubleCsrfProtection, asyncHandler(adminArticle.postAiCurate));

// Cấu hình hệ thống & Trang Về chúng tôi
router.get("/settings/about", requireAdmin, asyncHandler(adminSetting.renderAboutSettings));
router.post("/settings/about", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminSetting.postAboutSettings));

// Quản lý tài khoản Quản trị viên (Chỉ Superadmin)
router.get("/admins", requireAdmin, requireSuperAdmin, asyncHandler(adminAccount.renderList));
router.post("/admins/create", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminAccount.postCreate));
router.post("/admins/:id/ban", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminAccount.postBan));
router.post("/admins/:id/unban", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminAccount.postUnban));
router.post("/admins/:id/reset-password", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminAccount.postResetPassword));
router.post("/admins/:id/delete", requireAdmin, requireSuperAdmin, doubleCsrfProtection, asyncHandler(adminAccount.postDelete));

module.exports = router;
