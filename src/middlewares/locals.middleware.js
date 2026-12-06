// src/middlewares/locals.middleware.js
const { generateToken } = require("./csrf.middleware");
const { getMenuData } = require("../services/menu.service");
const formatSalary = require("../utils/formatSalary");
const formatJobDescription = require("../utils/formatJobDescription");
const labels = require("../utils/labels");
const { safeUrl, safeJsonForScript } = require("../utils/securityHelpers");
const env = require("../config/env");
const { SavedJob, Setting } = require("../models");
const notificationService = require("../services/notification.service");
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

function isNonHtmlDataPath(p) {
  return (
    p.endsWith("/pdf") ||
    p.endsWith("/export.csv") ||
    p.endsWith("/interview.ics") ||
    p.includes("/pdf/")
  );
}

function setBaseLocals(req, res) {
  res.locals.currentUser = sanitizeLocalUser(req.user);
  res.locals.role = req.role || null;
  res.locals.currentAdmin = sanitizeLocalUser(req.admin);
  res.locals.adminPath = env.ADMIN_PATH || "admin";
  res.locals.currentPath = req.path;
  res.locals.appUrl = String(env.APP_URL || "").replace(/\/+$/, "");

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

  try {
    res.locals.csrfToken = generateToken(req, res);
  } catch (err) {
    logger.error({ err }, "Lỗi generateToken");
    res.locals.csrfToken = "";
  }
}

async function loadViewOnlyLocals(req) {
  const isCandidate = req.role === "candidate" && req.user && req.user._id;
  const hasNotificationUser = req.user && req.user._id && (req.role === "candidate" || req.role === "employer");

  const [savedJobIds, unreadNotificationCount, menuData, siteSetting] = await Promise.all([
    isCandidate
      ? SavedJob.find({ candidateId: req.user._id })
          .select("jobId")
          .lean()
          .then((docs) => new Set(docs.map((s) => s.jobId.toString())))
          .catch((err) => {
            logger.warn({ err, candidateId: req.user._id }, "Failed to load savedJobIds in localsMiddleware");
            return new Set();
          })
      : Promise.resolve(new Set()),
    hasNotificationUser
      ? notificationService
          .getUnreadCount(req.user._id, req.role)
          .catch((err) => {
            logger.warn({ err, userId: req.user._id, role: req.role }, "Failed to load unreadNotificationCount in localsMiddleware");
            return 0;
          })
      : Promise.resolve(0),
    getMenuData().catch((err) => {
      logger.debug({ err }, "Failed to load menuData in localsMiddleware");
      return { skills: [], topEmployers: [], cities: [] };
    }),
    Setting.getSettings()
      .then((s) => s.about || {})
      .catch((err) => {
        logger.debug({ err }, "Failed to load siteSetting in localsMiddleware");
        return {};
      }),
  ]);

  return { savedJobIds, unreadNotificationCount, menuData, siteSetting };
}

async function localsMiddleware(req, res, next) {
  if (shouldSkipLocalsMiddleware(req)) {
    return next();
  }

  setBaseLocals(req, res);

  // Bỏ qua các truy vấn view-only trên request non-GET (POST/PUT/DELETE) hoặc endpoint trả binary/CSV để giảm latency
  if ((req.method !== "GET" && req.method !== "HEAD") || isNonHtmlDataPath(req.path || "")) {
    res.locals.savedJobIds = new Set();
    res.locals.unreadNotificationCount = 0;
    res.locals.menuData = { skills: [], topEmployers: [], cities: [] };
    res.locals.siteSetting = {};
    return next();
  }

  const viewLocals = await loadViewOnlyLocals(req);
  Object.assign(res.locals, viewLocals);

  next();
}

module.exports = localsMiddleware;
