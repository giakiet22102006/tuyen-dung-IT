// src/controllers/sitemap.controller.js
const { Job, Employer, Article } = require("../models");
const { EMPLOYER_STATUS } = require("../config/constants");
const { buildPublicActiveJobFilter } = require("../services/job/jobSearch.helper");
const { stripTrailingSlash } = require("../utils/httpHelpers");
const env = require("../config/env");
const logger = require("../utils/logger");

const BASE_URL = stripTrailingSlash(env.APP_URL);

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildStaticSitemapUrls(today) {
  return [
    { loc: `${BASE_URL}/`, priority: "1.0", changefreq: "daily", lastmod: today },
    { loc: `${BASE_URL}/search`, priority: "0.9", changefreq: "hourly", lastmod: today },
    { loc: `${BASE_URL}/companies`, priority: "0.8", changefreq: "daily", lastmod: today },
    { loc: `${BASE_URL}/salary`, priority: "0.8", changefreq: "weekly", lastmod: today },
    { loc: `${BASE_URL}/blog`, priority: "0.8", changefreq: "daily", lastmod: today },
    { loc: `${BASE_URL}/about`, priority: "0.7", changefreq: "monthly", lastmod: "2026-10-28" },
    { loc: `${BASE_URL}/contact`, priority: "0.7", changefreq: "monthly", lastmod: "2026-10-28" },
    { loc: `${BASE_URL}/privacy`, priority: "0.7", changefreq: "monthly", lastmod: "2026-10-28" },
    { loc: `${BASE_URL}/docs`, priority: "0.7", changefreq: "weekly", lastmod: "2026-10-28" },
    { loc: `${BASE_URL}/llms.txt`, priority: "0.7", changefreq: "weekly", lastmod: "2026-10-28" },
    { loc: `${BASE_URL}/openapi.json`, priority: "0.6", changefreq: "weekly", lastmod: "2026-10-28" },
  ];
}

function mapEntitiesToSitemapUrls(items, { prefix, priority, changefreq }) {
  return (items || []).map((item) => ({
    loc: `${BASE_URL}${prefix}${encodeURIComponent(item.slug)}`,
    priority,
    changefreq,
    lastmod: (item.updatedAt || new Date()).toISOString().split("T")[0],
  }));
}

async function fetchDynamicSitemapUrls() {
  try {
    const [jobs, employers, articles] = await Promise.all([
      Job.find(buildPublicActiveJobFilter())
        .select("slug updatedAt")
        .sort({ updatedAt: -1 })
        .limit(200)
        .lean(),

      Employer.find({ status: EMPLOYER_STATUS.ACTIVE, deletedAt: null })
        .select("slug updatedAt")
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean(),

      Article.find({ isPublished: true })
        .select("slug updatedAt")
        .sort({ updatedAt: -1 })
        .limit(50)
        .lean(),
    ]);

    return [
      ...mapEntitiesToSitemapUrls(jobs, { prefix: "/jobs/", priority: "0.8", changefreq: "daily" }),
      ...mapEntitiesToSitemapUrls(employers, { prefix: "/companies/", priority: "0.7", changefreq: "weekly" }),
      ...mapEntitiesToSitemapUrls(articles, { prefix: "/blog/", priority: "0.6", changefreq: "monthly" }),
    ];
  } catch (err) {
    logger.warn({ err }, "Sitemap database query fallback");
    return [];
  }
}

function formatXmlUrlEntry(u) {
  return `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>${escapeXml(u.changefreq)}</changefreq>
    <priority>${escapeXml(u.priority)}</priority>
  </url>`;
}

async function renderSitemap(req, res) {
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");

  const today = new Date().toISOString().split("T")[0];
  const allUrls = [...buildStaticSitemapUrls(today), ...(await fetchDynamicSitemapUrls())];
  const xmlEntries = allUrls.map(formatXmlUrlEntry).join("\n");

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlEntries}
</urlset>`;

  return res.send(sitemapXml);
}

module.exports = {
  renderSitemap,
};
