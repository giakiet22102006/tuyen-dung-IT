// src/middlewares/locals.middleware.js
const { generateToken } = require("./csrf.middleware");
const { getMenuData } = require("../services/menu.service");
const formatSalary = require("../utils/formatSalary");
const formatJobDescription = require("../utils/formatJobDescription");
const labels = require("../utils/labels");
const { safeUrl, safeJsonForScript } = require("../utils/securityHelpers");
const env = require("../config/env");
const { SavedJob, Setting } = require("../models");
const logger = require("../utils/logger");

function sanitizeLocalUser(user) {
  if (!user || typeof user !== "object") return null;
  const plain = typeof user.toObject === "function" ? user.toObject() : { ...user };
  delete plain.password;
  if (Array.isArray(plain.teamMembers)) {
    plain.teamMembers = plain.teamMembers.map((member) => {
      if (!member || typeof member !== "object") return member;
      const copy = { ...member };
      delete copy.password;
      return copy;
    });
  }
  if (plain.currentMember && typeof plain.currentMember === "object") {
    const memberCopy = { ...plain.currentMember };
    delete memberCopy.password;
    plain.currentMember = memberCopy;
  }
  return plain;
}

const STATIC_OR_MACHINE_PATHS = new Set([
  "/mcp",
  "/sitemap.xml",
  "/robots.txt",
  "/llms.txt",
  "/llms-full.txt",
  "/openapi.json",
  "/favicon.ico",
  "/health",
  "/healthz",
]);

function shouldSkipLocalsMiddleware(req) {
  const p = req.path || "/";
  if (STATIC_OR_MACHINE_PATHS.has(p)) return true;
  if (
    p.startsWith("/api/") ||
    p.startsWith("/.well-known/") ||
    p.startsWith("/uploads/") ||
    p.startsWith("/assets/")
  ) {
    return true;
  }
  return false;
}

async function localsMiddleware(req, res, next) {
  if (shouldSkipLocalsMiddleware(req)) {
    return next();
  }

  res.locals.currentUser = sanitizeLocalUser(req.user);
  res.locals.role = req.role || null;
  res.locals.currentAdmin = sanitizeLocalUser(req.admin);
  res.locals.adminPath = env.ADMIN_PATH || "admin";
  res.locals.currentPath = req.path;

  // Helpers
  res.locals.formatSalary = formatSalary;
  res.locals.formatJobDescription = formatJobDescription;
  res.locals.labels = labels;
  res.locals.safeUrl = safeUrl;
  res.locals.safeJson = safeJsonForScript;
  res.locals.formatDate = (date) => {
    if (!date) return "";
    return new Date(date).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  };
  res.locals.formatDateTime = (date) => {
    if (!date) return "";
    return new Date(date).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  };

  // CSRF token
  try {
    res.locals.csrfToken = generateToken(req, res);
  } catch (err) {
    logger.error({ err }, "Lỗi generateToken");
    res.locals.csrfToken = "";
  }

  // Bỏ qua các truy vấn view-only trên request non-GET (POST/PUT/DELETE) để giảm latency
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.locals.savedJobIds = new Set();
    res.locals.unreadNotificationCount = 0;
    res.locals.menuData = { skills: [], topEmployers: [], cities: [] };
    res.locals.siteSetting = {};
    return next();
  }

  const isCandidate = req.role === "candidate" && req.user && req.user._id;
  const hasNotificationUser = req.user && req.user._id && (req.role === "candidate" || req.role === "employer");

  const [savedJobIds, unreadNotificationCount, menuData, siteSetting] = await Promise.all([
    isCandidate
      ? SavedJob.find({ candidateId: req.user._id })
          .select("jobId")
          .lean()
          .then((docs) => new Set(docs.map((s) => s.jobId.toString())))
          .catch(() => new Set())
      : Promise.resolve(new Set()),
    hasNotificationUser
      ? require("../services/notification.service")
          .getUnreadCount(req.user._id, req.role)
          .catch(() => 0)
      : Promise.resolve(0),
    getMenuData().catch(() => ({ skills: [], topEmployers: [], cities: [] })),
    Setting.getSettings()
      .then((s) => s.about || {})
      .catch(() => ({})),
  ]);

  res.locals.savedJobIds = savedJobIds;
  res.locals.unreadNotificationCount = unreadNotificationCount;
  res.locals.menuData = menuData;
  res.locals.siteSetting = siteSetting;

  next();
}

module.exports = localsMiddleware;
