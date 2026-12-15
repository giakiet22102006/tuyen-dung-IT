// src/routes/client.route.js
const express = require("express");
const path = require("path");
const router = express.Router();
const clientController = require("../controllers/client/client.controller");
const clientCompanyController = require("../controllers/client/clientCompany.controller");
const salaryController = require("../controllers/client/salary.controller");
const jobAlertController = require("../controllers/client/jobAlert.controller");
const cronController = require("../controllers/client/cron.controller");
const candidateCompanyFollow = require("../controllers/candidate/candidateCompanyFollow.controller");
const blogController = require("../controllers/client/blog.controller");
const notificationController = require("../controllers/client/notification.controller");
const sitemapController = require("../controllers/sitemap.controller");
const mcpController = require("../controllers/mcp.controller");
const agentDiscoveryController = require("../controllers/agentDiscovery.controller");
const asyncHandler = require("../utils/asyncHandler");
const {
  requireCandidate,
  requireEmployer,
  requireEmployerAdmin,
} = require("../middlewares/auth.middleware");
const { uploadCvMiddleware } = require("../middlewares/upload.middleware");
const { doubleCsrfProtection } = require("../middlewares/csrf.middleware");
const {
  jobAlertLimiter,
  aiRateLimiter,
  feedbackLimiter,
  candidateActionRateLimiter,
  employerActionRateLimiter,
} = require("../middlewares/rateLimit.middleware");

router.get("/", asyncHandler(clientController.renderIndex));
router.get("/search", asyncHandler(clientController.renderSearch));
router.get("/api/search/suggestions", asyncHandler(clientController.getSearchSuggestions));
router.get("/api/v1/search/suggestions", asyncHandler(clientController.getSearchSuggestions));
router.get("/companies", asyncHandler(clientController.renderCompanyList));
router.get("/companies/:slug", asyncHandler(clientController.renderCompanyDetails));

// Trust Anchor Pages (About, Contact, Privacy) & Developer Portal
router.get("/about", asyncHandler(clientController.renderAbout));
router.get("/contact", asyncHandler(clientController.renderContact));
router.get("/privacy", asyncHandler(clientController.renderPrivacy));
router.get("/docs", asyncHandler(clientController.renderDocs));

// Machine-readable discovery & Agent resources
router.get("/sitemap.xml", asyncHandler(sitemapController.renderSitemap));

router.get("/robots.txt", (req, res) => {
  res.type("text/plain");
  res.sendFile(path.join(__dirname, "../../public/robots.txt"));
});

router.get("/llms.txt", (req, res) => {
  res.type("text/plain; charset=utf-8");
  res.sendFile(path.join(__dirname, "../../public/llms.txt"));
});

router.get("/llms-full.txt", (req, res) => {
  res.type("text/plain; charset=utf-8");
  res.sendFile(path.join(__dirname, "../../public/llms-full.txt"));
});

router.get("/.well-known/agent-instructions.md", (req, res) => {
  res.type("text/markdown; charset=utf-8");
  res.sendFile(path.join(__dirname, "../../public/.well-known/agent-instructions.md"));
});

router.get("/openapi.json", (req, res) => {
  res.type("application/json; charset=utf-8");
  res.sendFile(path.join(__dirname, "../../public/openapi.json"));
});

// PWA Native Splash & Offline Shell assets
router.get("/manifest.webmanifest", (req, res) => {
  res.type("application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.sendFile(path.join(__dirname, "../../public/manifest.webmanifest"));
});

router.get("/sw.js", (req, res) => {
  res.type("application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.setHeader("Service-Worker-Allowed", "/");
  res.sendFile(path.join(__dirname, "../../public/sw.js"));
});

router.get("/offline.html", (req, res) => {
  res.type("text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.sendFile(path.join(__dirname, "../../public/offline.html"));
});

// Agent Readiness Discovery (RFC 9727 API Catalog, ARD AI Catalog, Agent Skills, Search for Agents)
router.get("/.well-known/api-catalog", agentDiscoveryController.getApiCatalog);
router.get("/.well-known/ai-catalog.json", agentDiscoveryController.getAiCatalog);
router.get("/.well-known/ard.json", agentDiscoveryController.getAiCatalog);
router.get("/.well-known/agent-skills/index.json", agentDiscoveryController.getAgentSkillsIndex);
router.get("/.well-known/skills/index.json", agentDiscoveryController.getAgentSkillsIndex);
router.get(
  "/.well-known/agent-skills/:skillName/SKILL.md",
  agentDiscoveryController.getAgentSkillMarkdown
);
router.get(
  "/.well-known/skills/:skillName/SKILL.md",
  agentDiscoveryController.getAgentSkillMarkdown
);
router.all("/.well-known/search", (req, res, next) => {
  if (!["GET", "HEAD", "POST", "QUERY"].includes(req.method)) {
    res.setHeader("Allow", "GET, HEAD, POST, QUERY");
    return res.status(405).type("text/plain").send("Method Not Allowed");
  }
  return asyncHandler(agentDiscoveryController.handleAgentSearch)(req, res, next);
});

// Model Context Protocol (MCP) endpoints
router.get("/.well-known/mcp", mcpController.getMcpManifest);
router.get("/.well-known/mcp.json", mcpController.getMcpManifest);
router.get("/.well-known/mcp/server-card.json", mcpController.getMcpManifest);
router.post("/.well-known/mcp", asyncHandler(mcpController.postMcp));

router.get("/mcp", mcpController.getMcp);
router.post("/mcp", asyncHandler(mcpController.postMcp));
router.get("/api/v1/mcp", mcpController.getMcp);
router.post("/api/v1/mcp", asyncHandler(mcpController.postMcp));
router.post(
  "/companies/:id/follow",
  requireCandidate,
  doubleCsrfProtection,
  asyncHandler(candidateCompanyFollow.postToggleFollowCompany)
);
router.post(
  "/companies/:slug/reviews",
  candidateActionRateLimiter,
  doubleCsrfProtection,
  asyncHandler(clientController.postCompanyReview)
);
router.post(
  "/companies/:slug/reviews/:reviewId/helpful",
  requireCandidate,
  candidateActionRateLimiter,
  doubleCsrfProtection,
  asyncHandler(clientCompanyController.postToggleReviewHelpful)
);
router.post(
  "/companies/:slug/reviews/:reviewId/reply",
  requireEmployer,
  requireEmployerAdmin,
  employerActionRateLimiter,
  doubleCsrfProtection,
  asyncHandler(clientCompanyController.postEmployerReviewReply)
);

// Tra cứu lương IT (Salary Benchmark & Calculator)
router.get("/salary", asyncHandler(salaryController.renderSalaryBenchmark));
router.get("/api/salary/calculate", asyncHandler(salaryController.getSalaryApi));
router.get("/api/v1/salary/calculate", asyncHandler(salaryController.getSalaryApi));
router.get("/api/salary/gross-net", asyncHandler(salaryController.getGrossNetApi));
router.get("/api/v1/salary/gross-net", asyncHandler(salaryController.getGrossNetApi));

// Đăng ký nhận thông báo việc làm mới (Job Alert)
router.post("/job-alerts", jobAlertLimiter, doubleCsrfProtection, asyncHandler(jobAlertController.postSubscribeJobAlert));
router.get("/job-alerts/unsubscribe/:token", asyncHandler(jobAlertController.getUnsubscribeJobAlert));

// Cron endpoint chạy lịch gửi Job Alert (Vercel Cron gọi GET + Authorization: Bearer $CRON_SECRET)
router.get("/api/cron/job-alerts", asyncHandler(cronController.triggerJobAlertsCron));
router.post("/api/cron/job-alerts", asyncHandler(cronController.triggerJobAlertsCron));

// IT Blog & Cẩm nang nghề nghiệp lập trình viên
router.get("/blog", asyncHandler(blogController.renderBlogList));
router.get("/blog/:slug", asyncHandler(blogController.renderBlogDetails));

// API Thông báo trực tiếp In-App
router.get("/api/notifications", asyncHandler(notificationController.getNotificationsApi));
router.post("/api/notifications/:id/read", doubleCsrfProtection, asyncHandler(notificationController.markReadApi));
router.post("/api/notifications/read-all", doubleCsrfProtection, asyncHandler(notificationController.markAllReadApi));

router.post(
  "/api/feedback",
  feedbackLimiter,
  doubleCsrfProtection,
  asyncHandler(clientController.postSubmitFeedback)
);
router.post(
  "/api/v1/feedback",
  feedbackLimiter,
  doubleCsrfProtection,
  asyncHandler(clientController.postSubmitFeedback)
);
router.post(
  "/api/chat-assistant",
  aiRateLimiter,
  doubleCsrfProtection,
  asyncHandler(clientController.postChatAssistant)
);
router.get("/jobs/:slug", asyncHandler(clientController.renderJobDetails));
router.post(
  "/jobs/:slug/report",
  feedbackLimiter,
  doubleCsrfProtection,
  asyncHandler(clientController.postReportJob)
);
router.post(
  "/jobs/:slug/apply",
  requireCandidate,
  candidateActionRateLimiter,
  uploadCvMiddleware,
  doubleCsrfProtection,
  asyncHandler(clientController.postApplyJob)
);

module.exports = router;
