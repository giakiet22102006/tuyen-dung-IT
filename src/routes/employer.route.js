// src/routes/employer.route.js
const express = require("express");
const router = express.Router();
const employerAuth = require("../controllers/employer/employerAuth.controller");
const passwordReset = require("../controllers/auth/passwordReset.controller");
const employerJob = require("../controllers/employer/employerJob.controller");
const employerCv = require("../controllers/employer/employerCv.controller");
const employerCvActions = require("../controllers/employer/employerCvActions.controller");
const employerTalent = require("../controllers/employer/employerTalent.controller");
const employerOps = require("../controllers/employer/employerOps.controller");
const {
  requireEmployer,
  requireEmployerAdmin,
  requireActiveEmployer,
  requireGuest,
  bypassCsrfIfLoggedOut,
} = require("../middlewares/auth.middleware");
const { doubleCsrfProtection } = require("../middlewares/csrf.middleware");
const {
  loginRateLimiter,
  changePasswordRateLimiter,
  otpRateLimiter,
  otpSendRateLimiter,
  otpVerifyRateLimiter,
  aiRateLimiter,
  employerActionRateLimiter,
  pdfExportRateLimiter,
} = require("../middlewares/rateLimit.middleware");
const { uploadLogoMiddleware, uploadJobImagesMiddleware } = require("../middlewares/upload.middleware");
const asyncHandler = require("../utils/asyncHandler");
const { createValidateObjectIdParam } = require("../utils/securityHelpers");

// QA-M06: tách bộ giới hạn GỬI mã (chặt) và NHẬP mã / đặt mật khẩu (nới hơn) — fallback an toàn trước khi merge Slice 1
const sendOtpLimiter = otpSendRateLimiter || otpRateLimiter;
const verifyOtpLimiter = otpVerifyRateLimiter || otpRateLimiter;

// Validate ObjectId cho mọi tham số :id trên các route Nhà tuyển dụng (tránh CastError 500)
router.param("id", createValidateObjectIdParam("/employer/jobs"));

// Guest routes
router.get("/signup", requireGuest, employerAuth.renderSignup);
router.post("/signup", requireGuest, sendOtpLimiter, doubleCsrfProtection, asyncHandler(employerAuth.postSignup));

// Xác thực Email kích hoạt tài khoản công ty
router.get("/verify-registration", requireGuest, employerAuth.renderVerifyRegistration);
router.post("/verify-registration", requireGuest, verifyOtpLimiter, doubleCsrfProtection, asyncHandler(employerAuth.postVerifyRegistration));
router.post("/resend-registration-otp", requireGuest, sendOtpLimiter, doubleCsrfProtection, asyncHandler(employerAuth.postResendRegistrationOtp));

router.get("/login", requireGuest, employerAuth.renderLogin);
router.post("/login", requireGuest, loginRateLimiter, doubleCsrfProtection, asyncHandler(employerAuth.postLogin));

// Đăng nhập / Đăng ký nhanh với Google
router.get("/auth/google", requireGuest, employerAuth.redirectToGoogle);
router.get("/auth/google/callback", requireGuest, asyncHandler(employerAuth.handleGoogleCallback));

// Quên & Đặt lại mật khẩu (OTP qua Gmail)
router.get("/forgot-password", requireGuest, passwordReset.renderForgotPassword("employer"));
router.post("/forgot-password", requireGuest, sendOtpLimiter, doubleCsrfProtection, asyncHandler(passwordReset.postForgotPassword("employer")));

router.get("/verify-otp", requireGuest, passwordReset.renderVerifyOtp("employer"));
router.post("/verify-otp", requireGuest, verifyOtpLimiter, doubleCsrfProtection, asyncHandler(passwordReset.postVerifyOtp("employer")));

router.get("/reset-password", requireGuest, asyncHandler(passwordReset.renderResetPassword("employer")));
router.post("/reset-password", requireGuest, verifyOtpLimiter, doubleCsrfProtection, asyncHandler(passwordReset.postResetPassword("employer")));

// Authenticated routes — phiên đã hết hạn ở tab khác thì đăng xuất êm, không văng 403 CSRF
router.post("/logout", bypassCsrfIfLoggedOut("employer", "/employer/login"), doubleCsrfProtection, asyncHandler(employerAuth.postLogout));

router.get("/change-password", requireEmployer, employerAuth.renderChangePassword);
router.post("/change-password", requireEmployer, changePasswordRateLimiter, doubleCsrfProtection, asyncHandler(employerAuth.postChangePassword));

// Hồ sơ công ty (Chuyên viên recruiter chỉ được xem, không được sửa)
router.get("/company-profile", requireEmployer, asyncHandler(employerJob.renderCompanyProfile));
router.post("/company-profile", requireEmployerAdmin, uploadLogoMiddleware, doubleCsrfProtection, asyncHandler(employerJob.postCompanyProfile));

// Quản lý việc làm
router.get("/post-job", (req, res) => res.redirect("/employer/jobs/create"));
router.get("/jobs", requireEmployer, asyncHandler(employerJob.renderManageJobs));
router.get("/jobs/create", requireEmployerAdmin, requireActiveEmployer, employerJob.renderCreateJob);
router.post("/jobs/create", requireEmployerAdmin, requireActiveEmployer, uploadJobImagesMiddleware, doubleCsrfProtection, asyncHandler(employerJob.postCreateJob));
router.get("/jobs/:id/edit", requireEmployerAdmin, requireActiveEmployer, asyncHandler(employerJob.renderEditJob));
router.post("/jobs/:id/edit", requireEmployerAdmin, requireActiveEmployer, uploadJobImagesMiddleware, doubleCsrfProtection, asyncHandler(employerJob.postEditJob));
router.post("/jobs/:id/delete", requireEmployerAdmin, doubleCsrfProtection, asyncHandler(employerJob.postDeleteJob));
router.post("/jobs/:id/toggle-active", requireEmployerAdmin, requireActiveEmployer, doubleCsrfProtection, asyncHandler(employerJob.postToggleJobActive));
router.post("/jobs/:id/duplicate", requireEmployerAdmin, requireActiveEmployer, doubleCsrfProtection, asyncHandler(employerJob.postDuplicateJob));

// Quản lý CV ứng tuyển & Hiring Pipeline
router.get("/cvs", requireEmployer, asyncHandler(employerCv.renderManageCv));
router.get("/pipeline", requireEmployer, asyncHandler(employerCv.renderHiringPipeline));
router.post("/cvs/bulk-status", requireEmployer, requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerCv.postBulkCvStatus));
router.get("/cvs/export.csv", requireEmployerAdmin, pdfExportRateLimiter, asyncHandler(employerCv.exportCvsCsv));
router.get("/cvs/:id", requireEmployer, asyncHandler(employerCv.renderCvDetails));
router.post("/cvs/:id/status", requireEmployer, requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerCv.postCvStatus));
router.post("/cvs/:id/ai-draft-invite", requireEmployer, requireActiveEmployer, aiRateLimiter, doubleCsrfProtection, asyncHandler(employerCv.postAiDraftInterviewInvite));
router.post("/cvs/:id/ai-draft-rejection", requireEmployer, requireActiveEmployer, aiRateLimiter, doubleCsrfProtection, asyncHandler(employerCv.postAiDraftRejection));
router.post("/cvs/:id/notes", requireEmployer, doubleCsrfProtection, asyncHandler(employerCv.postAddInternalNote));
router.post("/cvs/:id/rating", requireEmployer, doubleCsrfProtection, asyncHandler(employerCv.postUpdateRating));
router.post("/cvs/:id/schedule", requireEmployer, requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerCv.postScheduleInterview));
router.post("/cvs/:id/cancel-interview", requireEmployer, requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerCvActions.postCancelInterview));
router.get("/cvs/:id/ics", requireEmployer, asyncHandler(employerCv.downloadEmployerInterviewIcs));
router.post("/cvs/:id/delete", requireEmployerAdmin, doubleCsrfProtection, asyncHandler(employerCv.postDeleteCv));
router.get("/cvs/:id/pdf", requireEmployer, asyncHandler(employerCv.streamEmployerCvPdf));

// Kho Ứng viên IT & Săn đầu người (Talent Pool)
router.get("/candidates", requireEmployer, asyncHandler(employerTalent.renderTalentPool));
router.get("/candidates/:id", requireActiveEmployer, asyncHandler(employerTalent.renderCandidateProfile));
router.get("/candidates/:id/pdf", requireActiveEmployer, pdfExportRateLimiter, asyncHandler(employerTalent.streamCandidateProfilePdf));
router.post("/candidates/:id/invite", requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerTalent.postInviteCandidate));
router.post("/candidates/:id/shortlist", requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerTalent.postToggleShortlist));

// Báo cáo & Phân tích tuyển dụng (Analytics)
router.get("/analytics", requireEmployer, asyncHandler(employerOps.renderAnalytics));

// Quản lý Đội ngũ Tuyển dụng (Multi-Recruiter Team) — chỉ Admin công ty đã duyệt mới được thao tác
router.get("/team", requireEmployer, requireEmployerAdmin, requireActiveEmployer, asyncHandler(employerOps.renderTeam));
router.post("/team", requireEmployer, requireEmployerAdmin, requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerOps.postAddTeamMember));
router.post("/team/:memberId/delete", requireEmployer, requireEmployerAdmin, requireActiveEmployer, doubleCsrfProtection, asyncHandler(employerOps.postRemoveTeamMember));
router.post("/team/:memberId/reset-password", requireEmployer, requireEmployerAdmin, requireActiveEmployer, employerActionRateLimiter, doubleCsrfProtection, asyncHandler(employerOps.postResetTeamMemberPassword));

module.exports = router;
