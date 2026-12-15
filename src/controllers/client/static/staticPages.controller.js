// src/controllers/client/static/staticPages.controller.js
const {
  getTotalPublicJobsCount,
  getLatestPublicJobs,
  getTopEmployers,
  getRecommendedJobsForCandidate,
  buildPublicActiveJobFilter,
} = require("../../../services/job.service");
const { wantsMarkdown } = require("../../../utils/securityHelpers");
const { CITIES, EMPLOYER_STATUS } = require("../../../config/constants");
const { Setting, Candidate, Employer, Job } = require("../../../models");
const { defaultAbout } = require("../../../models/setting.model");
const env = require("../../../config/env");
const logger = require("../../../utils/logger");
const {
  buildIndexMarkdown,
  buildAboutMarkdown,
  buildContactMarkdown,
  PRIVACY_MARKDOWN,
  buildDocsMarkdown,
} = require("./staticMarkdown.helper");

const ABOUT_STATS_TTL_MS = 60_000;
let cachedAboutStats = null;
let cachedAboutStatsAt = 0;

async function getLiveAboutStats() {
  if (
    process.env.NODE_ENV !== "test" &&
    cachedAboutStats &&
    Date.now() - cachedAboutStatsAt < ABOUT_STATS_TTL_MS
  ) {
    return cachedAboutStats;
  }

  const [totalActiveJobs, totalActiveEmployers, totalCandidates] = await Promise.all([
    Job.countDocuments(buildPublicActiveJobFilter()),
    Employer.countDocuments({ status: EMPLOYER_STATUS.ACTIVE, deletedAt: null }),
    Candidate.countDocuments({ deletedAt: null }),
  ]);

  const stats = { totalActiveJobs, totalActiveEmployers, totalCandidates };
  if (process.env.NODE_ENV !== "test") {
    cachedAboutStats = stats;
    cachedAboutStatsAt = Date.now();
  }
  return stats;
}

function resolveAboutStatValue(configured, fallbackDefault, liveCount) {
  const trimmed = typeof configured === "string" ? configured.trim() : "";
  if (trimmed && trimmed !== fallbackDefault) return trimmed;
  if (liveCount > 0) return liveCount.toLocaleString("vi-VN");
  return trimmed || fallbackDefault;
}

function buildResolvedAboutStats(about, liveStats) {
  return {
    jobs: resolveAboutStatValue(about.statsJobs, defaultAbout.statsJobs, liveStats.totalActiveJobs),
    jobsLabel: about.statsJobsLabel || defaultAbout.statsJobsLabel,
    companies: resolveAboutStatValue(
      about.statsCompanies,
      defaultAbout.statsCompanies,
      liveStats.totalActiveEmployers
    ),
    companiesLabel: about.statsCompaniesLabel || defaultAbout.statsCompaniesLabel,
    candidates: resolveAboutStatValue(
      about.statsCandidates,
      defaultAbout.statsCandidates,
      liveStats.totalCandidates
    ),
    candidatesLabel: about.statsCandidatesLabel || defaultAbout.statsCandidatesLabel,
  };
}

const renderIndex = async (req, res) => {
  res.vary("Accept");

  const [totalPublicJobs, marqueeEmployers, latestJobs] = await Promise.all([
    getTotalPublicJobsCount(),
    getTopEmployers(16),
    getLatestPublicJobs(6),
  ]);
  const topEmployers = (marqueeEmployers || []).slice(0, 9);

  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildIndexMarkdown(env.APP_URL, totalPublicJobs, topEmployers));
  }

  const topSkills = (res.locals.menuData && res.locals.menuData.skills) || [];
  let recommendedJobs = [];
  if (req.role === "candidate" && req.user) {
    const cand = await Candidate.findById(req.user._id).select("itProfile").lean();
    if (cand) {
      recommendedJobs = await getRecommendedJobsForCandidate(cand, 6);
    }
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/index", {
    title: "VN.ITJobs - Tuyển dụng IT & Việc làm Developer Việt Nam",
    totalPublicJobs,
    topEmployers,
    marqueeEmployers,
    latestJobs,
    recommendedJobs,
    topSkills,
    cities: CITIES,
    selectedCity: "",
    keyword: "",
  });
};

const renderAbout = async (req, res) => {
  res.vary("Accept");
  let settingDoc;
  let liveStats = { totalActiveJobs: 0, totalActiveEmployers: 0, totalCandidates: 0 };
  try {
    [settingDoc, liveStats] = await Promise.all([Setting.getSettings(), getLiveAboutStats()]);
  } catch (err) {
    logger.error({ err }, "Lỗi lấy cấu hình Setting hoặc thống kê live /about");
  }
  const about = settingDoc && settingDoc.about ? settingDoc.about : {};
  const aboutStats = buildResolvedAboutStats(about, liveStats);

  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildAboutMarkdown(about, aboutStats));
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/about", {
    title: `${about.title || "Về chúng tôi"} - VN.ITJobs | Nền tảng tuyển dụng IT hàng đầu Việt Nam`,
    about,
    aboutStats,
    liveStats,
  });
};

const renderContact = async (req, res) => {
  res.vary("Accept");
  let siteSetting = {};
  try {
    const settingDoc = await Setting.getSettings();
    siteSetting = settingDoc && settingDoc.about ? settingDoc.about : {};
  } catch (err) {
    logger.error({ err }, "Lỗi lấy cấu hình Setting (contact)");
  }
  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildContactMarkdown(siteSetting));
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/contact", {
    title: "Liên hệ - VN.ITJobs | Hỗ trợ Ứng viên & Nhà tuyển dụng công nghệ",
    siteSetting,
  });
};

const renderPrivacy = (req, res) => {
  res.vary("Accept");
  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(PRIVACY_MARKDOWN);
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/privacy", {
    title: "Chính sách bảo mật thông tin - VN.ITJobs",
  });
};

const renderDocs = (req, res) => {
  res.vary("Accept");
  if (wantsMarkdown(req)) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(buildDocsMarkdown(env.APP_URL));
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/docs", {
    title: "Tài liệu Lập trình viên & Tích hợp AI Agent - VN.ITJobs Developer Portal",
  });
};

module.exports = {
  renderIndex,
  renderAbout,
  renderContact,
  renderPrivacy,
  renderDocs,
};
