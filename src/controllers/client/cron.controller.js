// src/controllers/client/cron.controller.js
const crypto = require("crypto");
const env = require("../../config/env");
const jobAlertService = require("../../services/jobAlert.service");

const ALLOWED_FREQUENCIES = new Set(["daily", "weekly", "all"]);

/**
 * Constant-time comparison for Bearer token vs CRON_SECRET.
 */
function isValidCronToken(authHeader, expectedSecret) {
  if (!authHeader || typeof authHeader !== "string") return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const provided = match[1].trim();
  if (!provided) return false;

  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * GET / POST /api/cron/job-alerts?frequency=daily|weekly
 * Invoked by Vercel Cron (GET) or external scheduler (POST) with Authorization: Bearer <CRON_SECRET>.
 */
exports.triggerJobAlertsCron = async (req, res) => {
  const cronSecret = env.CRON_SECRET;
  if (!cronSecret || typeof cronSecret !== "string" || !cronSecret.trim()) {
    return res.status(503).json({
      success: false,
      error: "CRON_SECRET is not configured",
    });
  }

  const authHeader = req.get("authorization") || req.headers?.authorization || "";
  if (!isValidCronToken(authHeader, cronSecret.trim())) {
    return res.status(401).json({
      success: false,
      error: "Unauthorized",
    });
  }

  const rawFrequency = req.query?.frequency ?? req.body?.frequency ?? "daily";
  const frequency = typeof rawFrequency === "string" ? rawFrequency.trim().toLowerCase() : "";
  if (!ALLOWED_FREQUENCIES.has(frequency)) {
    return res.status(400).json({
      success: false,
      error: "Invalid frequency. Allowed values: daily, weekly, all.",
    });
  }

  const summary = await jobAlertService.runScheduledJobAlerts(frequency);
  const payload = {
    success: true,
    frequency,
    matchedAlerts: summary.matchedAlerts,
    emailsSent: summary.emailsSent,
  };
  if (frequency === "all") {
    payload.daily = summary.daily;
    payload.weekly = summary.weekly;
  }
  return res.status(200).json(payload);
};
