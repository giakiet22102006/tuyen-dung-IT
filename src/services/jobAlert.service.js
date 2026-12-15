// src/services/jobAlert.service.js
const { JobAlert, Employer, Job } = require("../models");
const { buildPublicActiveJobFilter } = require("./job/jobSearch.helper");
const mailService = require("./mail.service");
const logger = require("../utils/logger");

const FREQUENCY_COOLDOWN_MS = {
  instant: 0,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

const MAX_ALERTS_PER_RUN = 50;
const MAX_DIGEST_JOBS_PER_ALERT = 10;
const SCHEDULED_ALERT_CONCURRENCY = 5;
const SCHEDULED_ALERT_TIME_BUDGET_MS = 38000;

/**
 * Kiểm tra xem thông báo việc làm đã đủ chu kỳ gửi tiếp theo (instant / daily / weekly) hay chưa
 */
function isAlertEligibleByFrequency(alert, nowMs = Date.now()) {
  const freq = alert?.frequency || "instant";
  const cooldownMs = FREQUENCY_COOLDOWN_MS[freq] ?? 0;
  if (cooldownMs <= 0 || !alert?.lastSentAt) {
    return true;
  }
  const lastSentMs = new Date(alert.lastSentAt).getTime();
  if (Number.isNaN(lastSentMs)) return true;
  return nowMs - lastSentMs >= cooldownMs;
}

/**
 * Kiểm tra một job cụ thể có khớp với tiêu chí (city, position, keyword) của alert hay không
 */
function doesJobMatchAlert(job, alert) {
  const jobCity = job.city || "";
  const jobPosition = job.position || "";

  if (alert.city && alert.city !== jobCity) {
    return false;
  }

  if (alert.position && alert.position !== jobPosition) {
    return false;
  }

  if (alert.keyword) {
    const kw = alert.keyword.toLowerCase().trim();
    if (kw) {
      const jobTitleLower = (job.title || "").toLowerCase();
      const jobSkills = (job.skills || []).map((s) =>
        (typeof s === "string" ? s : s.name || s.slug || "").toLowerCase()
      );
      const matchesTitle = jobTitleLower.includes(kw);
      const matchesSkill = jobSkills.some((s) => s.includes(kw));
      if (!matchesTitle && !matchesSkill) {
        return false;
      }
    }
  }

  return true;
}

async function resolveAlertCompanyName(job, employer) {
  if (employer && employer.companyName) return employer.companyName;
  if (!job.employerId) return "";
  const emp = await Employer.findById(job.employerId).select("companyName").lean();
  return emp ? emp.companyName : "Công ty IT";
}

async function dispatchInstantAlertEmails(targets, job, companyName) {
  const sentAt = new Date();
  const bulkOps = [];

  for (const alert of targets) {
    try {
      const result = await mailService.sendJobAlertEmail({
        toEmail: alert.email,
        alert,
        job,
        companyName,
      });
      if (result?.success !== false) {
        bulkOps.push({
          updateOne: {
            filter: { _id: alert._id },
            update: { $set: { lastSentAt: sentAt } },
          },
        });
      }
    } catch (sendErr) {
      logger.error({ err: sendErr, email: alert.email }, "Lỗi gửi Job Alert");
    }
  }

  if (bulkOps.length > 0) {
    await JobAlert.bulkWrite(bulkOps);
  }
}

/**
 * Quét các thuê bao Job Alert đang kích hoạt và gửi email khi có job mới phù hợp
 * Chạy bất đồng bộ trong background để không chặn luồng đăng việc của NTD.
 */
async function notifyMatchingSubscribers(job, employer = null) {
  try {
    if (!job) return;

    const companyName = await resolveAlertCompanyName(job, employer);
    const jobCity = job.city || "";
    const jobPosition = job.position || "";

    // Đẩy bộ lọc isActive, frequency: "instant", city, position xuống MongoDB (tận dụng compound index)
    // Đảm bảo chỉ subscriber chọn "instant" nhận email ngay khi đăng tin — không spam daily/weekly
    const alerts = await JobAlert.find({
      isActive: true,
      frequency: "instant",
      city: { $in: Array.from(new Set(["", jobCity])) },
      position: { $in: Array.from(new Set(["", jobPosition])) },
    })
      .limit(500)
      .lean();
    if (!alerts || alerts.length === 0) return;

    const nowMs = Date.now();
    const matchingAlerts = alerts.filter(
      (alert) => isAlertEligibleByFrequency(alert, nowMs) && doesJobMatchAlert(job, alert)
    );

    logger.info(
      { matchCount: matchingAlerts.length, jobTitle: job.title },
      "Tìm thấy ứng viên phù hợp với job để gửi Alert"
    );

    // Gửi email cho từng subscriber (giới hạn tối đa 50 email mỗi lần để tránh rate limit)
    await dispatchInstantAlertEmails(matchingAlerts.slice(0, MAX_ALERTS_PER_RUN), job, companyName);
  } catch (err) {
    logger.error({ err }, "Lỗi trong notifyMatchingSubscribers");
  }
}

async function sendScheduledAlertBatch(batch, frequency, sentAt) {
  const results = await Promise.all(
    batch.map(async ({ alert, jobs }) => {
      try {
        const result = await mailService.sendJobAlertDigestEmail({
          toEmail: alert.email,
          alert,
          jobs,
          frequency,
        });
        if (result?.success !== false) {
          return {
            updateOne: {
              filter: { _id: alert._id },
              update: { $set: { lastSentAt: sentAt } },
            },
          };
        }
      } catch (sendErr) {
        logger.error({ err: sendErr, frequency, email: alert.email }, "Lỗi gửi Scheduled Job Alert");
      }
      return null;
    })
  );
  return results.filter(Boolean);
}

function collectMatchedAlertDigests(eligibleAlerts, recentJobs) {
  const matchedPairs = [];
  for (const alert of eligibleAlerts) {
    const matchedJobs = recentJobs
      .filter((job) => doesJobMatchAlert(job, alert))
      .slice(0, MAX_DIGEST_JOBS_PER_ALERT);
    if (matchedJobs.length > 0) {
      matchedPairs.push({ alert, jobs: matchedJobs });
    }
  }
  return matchedPairs;
}

async function dispatchScheduledDigests(targets, frequency) {
  const sentAt = new Date();
  const bulkOps = [];
  const deadlineMs = Date.now() + SCHEDULED_ALERT_TIME_BUDGET_MS;

  for (let i = 0; i < targets.length; i += SCHEDULED_ALERT_CONCURRENCY) {
    if (Date.now() >= deadlineMs) {
      logger.warn(
        { frequency, processed: i, totalTargets: targets.length },
        "[JobAlert] Stopping scheduled alert batch early due to serverless time budget"
      );
      break;
    }
    const ops = await sendScheduledAlertBatch(
      targets.slice(i, i + SCHEDULED_ALERT_CONCURRENCY),
      frequency,
      sentAt
    );
    bulkOps.push(...ops);
  }

  if (bulkOps.length > 0) {
    await JobAlert.bulkWrite(bulkOps);
  }
  return bulkOps.length;
}

/**
 * Chạy cron gửi Job Alert theo lịch (daily / weekly / all):
 * - Lấy các job đang mở công khai (buildPublicActiveJobFilter) trong 24h (daily) hoặc 7d (weekly)
 * - Gom tối đa 10 job khớp cho mỗi alert và gửi 1 email digest qua sendJobAlertDigestEmail
 * - Hỗ trợ frequency === "all" để 1 Vercel Cron chạy lần lượt daily + weekly
 */
async function runScheduledJobAlerts(frequency = "daily") {
  if (frequency === "all") {
    const daily = await runScheduledJobAlerts("daily");
    const weekly = await runScheduledJobAlerts("weekly");
    return {
      frequency: "all",
      daily,
      weekly,
      matchedAlerts: (daily.matchedAlerts || 0) + (weekly.matchedAlerts || 0),
      emailsSent: (daily.emailsSent || 0) + (weekly.emailsSent || 0),
    };
  }

  if (frequency !== "daily" && frequency !== "weekly") {
    throw new Error(`Invalid scheduled job alert frequency: ${frequency}`);
  }

  const windowStart = new Date(Date.now() - FREQUENCY_COOLDOWN_MS[frequency]);
  const jobFilter = buildPublicActiveJobFilter();
  jobFilter.createdAt = { $gte: windowStart };

  const recentJobs = await Job.find(jobFilter)
    .populate("employerId", "companyName")
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  if (!recentJobs?.length) {
    return { frequency, matchedAlerts: 0, emailsSent: 0 };
  }

  const eligibleAlerts = await JobAlert.find({
    isActive: true,
    frequency,
    $or: [{ lastSentAt: null }, { lastSentAt: { $lte: windowStart } }],
  })
    .limit(500)
    .lean();

  if (!eligibleAlerts?.length) {
    return { frequency, matchedAlerts: 0, emailsSent: 0 };
  }

  const matchedPairs = collectMatchedAlertDigests(eligibleAlerts, recentJobs);
  const emailsSent = await dispatchScheduledDigests(
    matchedPairs.slice(0, MAX_ALERTS_PER_RUN),
    frequency
  );

  return {
    frequency,
    matchedAlerts: matchedPairs.length,
    emailsSent,
  };
}

module.exports = {
  notifyMatchingSubscribers,
  isAlertEligibleByFrequency,
  runScheduledJobAlerts,
};
