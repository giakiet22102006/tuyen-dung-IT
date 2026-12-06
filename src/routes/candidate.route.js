// src/routes/candidate.route.js
const express = require("express");
const router = express.Router();
const candidateAuth = require("../controllers/candidate/candidateAuth.controller");
const passwordReset = require("../controllers/auth/passwordReset.controller");
const candidateProfile = require("../controllers/candidate/candidateProfile.controller");
const candidateApplication = require("../controllers/candidate/candidateApplication.controller");
const candidateSavedJob = require("../controllers/candidate/candidateSavedJob.controller");
const candidateJobAlert = require("../controllers/candidate/candidateJobAlert.controller");
const candidateCompanyFollow = require("../controllers/candidate/candidateCompanyFollow.controller");
const { requireCandidate, requireGuest, bypassCsrfIfLoggedOut } = require("../middlewares/auth.middleware");
const { doubleCsrfProtection } = require("../middlewares/csrf.middleware");
const {
  loginRateLimiter,
  changePasswordRateLimiter,
  otpRateLimiter,
  otpSendRateLimiter,
  otpVerifyRateLimiter,
  candidateActionRateLimiter,
  pdfExportRateLimiter,
} = require("../middlewares/rateLimit.middleware");
const { uploadAvatarMiddleware, uploadCvMiddleware } = require("../middlewares/upload.middleware");
const asyncHandler = require("../utils/asyncHandler");
const { createValidateObjectIdParam } = require("../utils/securityHelpers");

const sendOtpLimiter = otpSendRateLimiter || otpRateLimiter;
const verifyOtpLimiter = otpVerifyRateLimiter || otpRateLimiter;

const rejectInvalidParam = createValidateObjectIdParam("/");

router.param("id", rejectInvalidParam);
router.param("jobId", rejectInvalidParam);

// Guest routes
router.get("/signup", requireGuest, candidateAuth.renderSignup);
router.post("/signup", requireGuest, sendOtpLimiter, doubleCsrfProtection, asyncHandler(candidateAuth.postSignup));

// Xác thực Email kích hoạt tài khoản
router.get("/verify-registration", requireGuest, candidateAuth.renderVerifyRegistration);
router.post("/verify-registration", requireGuest, verifyOtpLimiter, doubleCsrfProtection, asyncHandler(candidateAuth.postVerifyRegistration));
router.post("/resend-registration-otp", requireGuest, sendOtpLimiter, doubleCsrfProtection, asyncHandler(candidateAuth.postResendRegistrationOtp));

router.get("/login", requireGuest, candidateAuth.renderLogin);
router.post("/login", requireGuest, loginRateLimiter, doubleCsrfProtection, asyncHandler(candidateAuth.postLogin));

// Đăng nhập / Đăng ký nhanh với Google
router.get("/auth/google", requireGuest, candidateAuth.redirectToGoogle);
router.get("/auth/google/callback", requireGuest, asyncHandler(candidateAuth.handleGoogleCallback));

// Quên & Đặt lại mật khẩu (OTP qua Gmail)
router.get("/forgot-password", requireGuest, passwordReset.renderForgotPassword("candidate"));
router.post("/forgot-password", requireGuest, sendOtpLimiter, doubleCsrfProtection, asyncHandler(passwordReset.postForgotPassword("candidate")));

router.get("/verify-otp", requireGuest, passwordReset.renderVerifyOtp("candidate"));
router.post("/verify-otp", requireGuest, verifyOtpLimiter, doubleCsrfProtection, asyncHandler(passwordReset.postVerifyOtp("candidate")));

router.get("/reset-password", requireGuest, asyncHandler(passwordReset.renderResetPassword("candidate")));
router.post("/reset-password", requireGuest, verifyOtpLimiter, doubleCsrfProtection, asyncHandler(passwordReset.postResetPassword("candidate")));

// Authenticated routes
router.post(
  "/logout",
  bypassCsrfIfLoggedOut("candidate", "/candidate/login"),
  doubleCsrfProtection,
  asyncHandler(candidateAuth.postLogout)
);

router.get("/change-password", requireCandidate, candidateAuth.renderChangePassword);
router.post("/change-password", requireCandidate, changePasswordRateLimiter, doubleCsrfProtection, asyncHandler(candidateAuth.postChangePassword));

// Hồ sơ cá nhân
router.get("/profile", requireCandidate, asyncHandler(candidateProfile.renderProfile));
router.post("/profile", requireCandidate, uploadAvatarMiddleware, doubleCsrfProtection, asyncHandler(candidateProfile.postProfile));
router.post("/profile/default-cv", requireCandidate, uploadCvMiddleware, doubleCsrfProtection, asyncHandler(candidateProfile.postUploadDefaultCv));
router.post("/profile/default-cv/delete", requireCandidate, doubleCsrfProtection, asyncHandler(candidateProfile.postDeleteDefaultCv));
router.get("/profile/default-cv/pdf", requireCandidate, asyncHandler(candidateProfile.streamDefaultCvPdf));
router.get("/profile/export-data", requireCandidate, candidateActionRateLimiter, asyncHandler(candidateProfile.exportCandidateData));
router.post("/profile/delete-account", requireCandidate, candidateActionRateLimiter, doubleCsrfProtection, asyncHandler(candidateProfile.postDeleteAccount));

// Hồ sơ IT Profile trực tuyến (Chuẩn ITviec Profile Builder)
router.get("/it-profile", requireCandidate, asyncHandler(candidateProfile.renderItProfile));
router.post("/it-profile", requireCandidate, doubleCsrfProtection, asyncHandler(candidateProfile.postItProfile));
router.get("/it-profile/pdf", requireCandidate, pdfExportRateLimiter, asyncHandler(candidateProfile.streamItProfilePdf));

// Quản lý CV đã nộp (Ứng tuyển)
router.get("/applied-jobs", requireCandidate, asyncHandler(candidateApplication.renderAppliedJobs));
router.post("/applied-jobs/:id/delete", requireCandidate, doubleCsrfProtection, asyncHandler(candidateApplication.postWithdrawApplication));
router.post("/applied-jobs/:id/respond-interview", requireCandidate, candidateActionRateLimiter, doubleCsrfProtection, asyncHandler(candidateApplication.postRespondInterview));
router.post("/applied-jobs/:id/respond-offer", requireCandidate, candidateActionRateLimiter, doubleCsrfProtection, asyncHandler(candidateApplication.postRespondOffer));
router.get("/applied-jobs/:id/pdf", requireCandidate, asyncHandler(candidateApplication.streamCandidateCv));
router.get("/applied-jobs/:id/ics", requireCandidate, asyncHandler(candidateApplication.downloadInterviewIcs));

// Quản lý Việc làm đã lưu (Saved Jobs)
router.get("/saved-jobs", requireCandidate, asyncHandler(candidateSavedJob.renderSavedJobs));
router.post("/saved-jobs/:jobId/toggle", requireCandidate, doubleCsrfProtection, asyncHandler(candidateSavedJob.toggleSaveJob));
router.post("/saved-jobs/:id/remove", requireCandidate, doubleCsrfProtection, asyncHandler(candidateSavedJob.postRemoveSavedJob));

// Quản lý Thông báo việc làm (Job Alerts)
router.get("/job-alerts", requireCandidate, asyncHandler(candidateJobAlert.renderCandidateJobAlerts));
router.post("/job-alerts", requireCandidate, candidateActionRateLimiter, doubleCsrfProtection, asyncHandler(candidateJobAlert.postCreateJobAlert));
router.post("/job-alerts/:id/frequency", requireCandidate, candidateActionRateLimiter, doubleCsrfProtection, asyncHandler(candidateJobAlert.postUpdateJobAlertFrequency));
router.post("/job-alerts/:id/toggle", requireCandidate, doubleCsrfProtection, asyncHandler(candidateJobAlert.postToggleJobAlert));
router.post("/job-alerts/:id/delete", requireCandidate, doubleCsrfProtection, asyncHandler(candidateJobAlert.postDeleteJobAlert));

// Quản lý Công ty đang theo dõi (Followed Companies)
router.get("/followed-companies", requireCandidate, asyncHandler(candidateCompanyFollow.renderFollowedCompanies));

module.exports = router;
