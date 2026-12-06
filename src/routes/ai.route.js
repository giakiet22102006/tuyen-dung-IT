// src/routes/ai.route.js
const express = require("express");
const router = express.Router();
const aiController = require("../controllers/ai/ai.controller");
const {
  requireEmployer,
  requireEmployerAdmin,
  requireActiveEmployer,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const { doubleCsrfProtection } = require("../middlewares/csrf.middleware");
const { uploadCvMiddleware } = require("../middlewares/upload.middleware");
const { aiRateLimiter } = require("../middlewares/rateLimit.middleware");
const asyncHandler = require("../utils/asyncHandler");

// Chống spam & đốt quota AI cho toàn bộ endpoints /api/ai/*
router.use(aiRateLimiter);

// 1. Phân tích độ phù hợp CV (Công khai / Ứng viên — kiểm tra CSRF trước khi Multer buffer file PDF vào RAM)
router.post("/match-cv", doubleCsrfProtection, uploadCvMiddleware, asyncHandler(aiController.postMatchCv));

// 2. Luyện phỏng vấn với AI (Công khai / Ứng viên)
router.post("/interview-prep", doubleCsrfProtection, asyncHandler(aiController.postInterviewPrep));

// 3. AI sinh mô tả việc làm JD (Quản trị viên NTD đã được duyệt — chặn recruiter & tài khoản pending đốt quota AI)
router.post(
  "/generate-jd",
  requireEmployer,
  requireEmployerAdmin,
  requireActiveEmployer,
  doubleCsrfProtection,
  asyncHandler(aiController.postGenerateJobDescription)
);

// 4. AI sàng lọc & tóm tắt CV (Nhà tuyển dụng đã được duyệt)
router.post("/screen-cv/:applicationId", requireEmployer, requireActiveEmployer, doubleCsrfProtection, asyncHandler(aiController.postScreenCv));

// 5. AI kiểm tra gian lận & vi phạm chính sách tin tuyển dụng (Admin)
router.post("/moderate-job/:jobId", requireAdmin, doubleCsrfProtection, asyncHandler(aiController.postModerateJob));

// 6. AI báo cáo xu hướng thị trường IT (Admin)
router.get("/market-insights", requireAdmin, asyncHandler(aiController.getMarketInsights));

module.exports = router;
