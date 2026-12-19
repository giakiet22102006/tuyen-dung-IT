// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { maxDuration as dailyCronMaxDuration } from "@/app/api/cron/daily/route";
import { maxDuration as interviewCronMaxDuration } from "@/app/api/cron/interview-reminders/route";
import { closeDb, db } from "@/db";
import {
  aiAnalysisCache,
  applicationEvents,
  applications,
  jobAlerts,
  jobs,
  organizations,
  users,
} from "@/db/schema";
import { runSeed } from "@/db/seed";
import {
  createJobAlert,
  dispatchDueJobAlerts,
} from "@/features/candidate/engagement/service";
import {
  purgeExpiredAiAnalysisCache,
  purgeExpiredRejectedCvs,
} from "@/features/pdpl/purge-service";
import { MAX_DAILY_JOB_ALERT_EMAILS } from "@/lib/constants";

const TEST_RUN_ID = randomUUID().slice(0, 8);
const createdOrgIds: string[] = [];
const createdJobIds: string[] = [];
const createdUserIds: string[] = [];
const createdAppIds: string[] = [];
const createdAlertIds: string[] = [];
const createdCacheKeys: string[] = [];

beforeAll(async () => {
  await runSeed();
  vi.stubEnv("RESEND_API_KEY", "");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  try {
    if (createdCacheKeys.length > 0) {
      await db
        .delete(aiAnalysisCache)
        .where(inArray(aiAnalysisCache.cacheKey, createdCacheKeys));
    }
    if (createdAlertIds.length > 0) {
      await db.delete(jobAlerts).where(inArray(jobAlerts.id, createdAlertIds));
    }
    if (createdAppIds.length > 0) {
      await db.delete(applications).where(inArray(applications.id, createdAppIds));
    }
    if (createdJobIds.length > 0) {
      await db.delete(jobs).where(inArray(jobs.id, createdJobIds));
    }
    if (createdOrgIds.length > 0) {
      await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
  } finally {
    await closeDb();
  }
});

describe("Track 5 — PDPL 30d Purge (offer_declined + coverLetter/screeningAnswers scrub)", () => {
  it("purges offer_declined applications older than 30 days and scrubs coverLetter & screeningAnswersJson", async () => {
    const orgId = randomUUID();
    const jobId = randomUUID();
    const userId = randomUUID();
    const appId = randomUUID();
    const storageKey = `applications/${appId}/declined-cv.pdf`;

    await db.insert(organizations).values({
      id: orgId,
      name: `RT PDPL Corp ${TEST_RUN_ID}`,
      slug: `rt-pdpl-corp-${TEST_RUN_ID}`,
      citySlug: "ho-chi-minh",
      companyModel: "product",
      companySize: "50_149",
      verificationStatus: "verified",
    });
    createdOrgIds.push(orgId);

    await db.insert(jobs).values({
      id: jobId,
      organizationId: orgId,
      title: `PDPL Test Engineer ${TEST_RUN_ID}`,
      slug: `rt-pdpl-job-${TEST_RUN_ID}`,
      level: "senior",
      workingForm: "remote",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 40_000_000,
      salaryMax: 60_000_000,
      salaryMinVndGrossEquiv: 40_000_000,
      salaryMaxVndGrossEquiv: 60_000_000,
      descriptionHtml: "<p>PDPL test role</p>",
      headcount: 1,
      hiredCount: 0,
      status: "published",
      publishedAt: new Date("2026-01-01T00:00:00Z"),
      firstPublishedAt: new Date("2026-01-01T00:00:00Z"),
      deadlineAt: new Date("2028-12-31T00:00:00Z"),
    });
    createdJobIds.push(jobId);

    await db.insert(users).values({
      id: userId,
      email: `rt-pdpl-${TEST_RUN_ID}@example.com`,
      emailVerified: true,
      name: "PDPL Candidate",
    });
    createdUserIds.push(userId);

    const closedAt = new Date("2026-01-10T00:00:00Z");
    await db.insert(applications).values({
      id: appId,
      jobId,
      organizationId: orgId,
      candidateUserId: userId,
      lifecycleState: "offer_declined",
      cvSnapshotStorageKey: storageKey,
      cvSnapshotFilename: "declined-cv.pdf",
      cvSnapshotSha256: createHash("sha256").update("declined-cv").digest("hex"),
      cvExtractedTextSnapshot: "Sensitive CV text with phone 0901234567",
      coverLetter: "Sensitive cover letter with personal details",
      screeningAnswersJson: { q1: "Sensitive screening answer" },
      cvRetentionConsent: false,
      closedAt,
    });
    createdAppIds.push(appId);

    const deletedKeys: string[] = [];
    const purgeNow = new Date("2026-02-20T00:00:00Z");
    const result = await purgeExpiredRejectedCvs(purgeNow, {
      deleteObject: async (key) => {
        deletedKeys.push(key);
      },
    });

    expect(result.purgedApplicationIds).toContain(appId);
    expect(deletedKeys).toContain(storageKey);

    const [purgedRow] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, appId));
    expect(purgedRow).toBeDefined();
    expect(purgedRow?.lifecycleState).toBe("offer_declined");
    expect(purgedRow?.closedAt?.toISOString()).toBe(closedAt.toISOString());
    expect(purgedRow?.cvSnapshotStorageKey).toBeNull();
    expect(purgedRow?.cvSnapshotFilename).toBeNull();
    expect(purgedRow?.cvSnapshotSha256).toBeNull();
    expect(purgedRow?.cvExtractedTextSnapshot).toBeNull();
    expect(purgedRow?.coverLetter).toBeNull();
    expect(purgedRow?.screeningAnswersJson).toBeNull();
    expect(purgedRow?.cvPurgedAt?.toISOString()).toBe(purgeNow.toISOString());

    const events = await db
      .select()
      .from(applicationEvents)
      .where(eq(applicationEvents.applicationId, appId));
    expect(events.some((e) => e.eventType === "cv_purged_pdpl")).toBe(true);
  });
});

describe("Track 5 — Job Alert Resend-Safe Daily Cap & Cron maxDuration", () => {
  it("caps daily job alert dispatch at MAX_DAILY_JOB_ALERT_EMAILS (40)", async () => {
    const orgId = randomUUID();
    const jobId = randomUUID();
    const uniqueKeyword = `rtcap${TEST_RUN_ID}`;

    await db.insert(organizations).values({
      id: orgId,
      name: `RT Cap Corp ${TEST_RUN_ID}`,
      slug: `rt-cap-corp-${TEST_RUN_ID}`,
      citySlug: "ho-chi-minh",
      companyModel: "product",
      companySize: "50_149",
      verificationStatus: "verified",
    });
    createdOrgIds.push(orgId);

    const jobPublishedAt = new Date("2026-07-10T01:00:00Z");
    await db.insert(jobs).values({
      id: jobId,
      organizationId: orgId,
      title: `Senior ${uniqueKeyword} Engineer`,
      slug: `rt-cap-job-${TEST_RUN_ID}`,
      level: "senior",
      workingForm: "remote",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 45_000_000,
      salaryMax: 65_000_000,
      salaryMinVndGrossEquiv: 45_000_000,
      salaryMaxVndGrossEquiv: 65_000_000,
      descriptionHtml: `<p>Role for ${uniqueKeyword}</p>`,
      headcount: 2,
      hiredCount: 0,
      status: "published",
      publishedAt: jobPublishedAt,
      firstPublishedAt: jobPublishedAt,
      deadlineAt: new Date("2028-12-31T00:00:00Z"),
    });
    createdJobIds.push(jobId);

    const userId = randomUUID();
    await db.insert(users).values({
      id: userId,
      email: `rt-cap-owner-${TEST_RUN_ID}@example.com`,
      emailVerified: true,
      name: "Cap Test Owner",
    });
    createdUserIds.push(userId);

    const totalAlertsToSeed = MAX_DAILY_JOB_ALERT_EMAILS + 2;
    const alertCreatedAt = new Date("2026-07-09T00:00:00Z");

    for (let i = 0; i < totalAlertsToSeed; i += 1) {
      const created = await createJobAlert(
        {
          email: `rt-cap-${TEST_RUN_ID}-${i}@example.com`,
          frequency: "daily",
          filters: { q: uniqueKeyword },
        },
        { userId, userEmailVerified: true, skipRateLimit: true }
      );
      createdAlertIds.push(created.id);
    }

    await db
      .update(jobAlerts)
      .set({ createdAt: alertCreatedAt, lastSentAt: null })
      .where(inArray(jobAlerts.id, createdAlertIds));

    const dispatchNow = new Date("2026-07-10T06:00:00Z");
    const result = await dispatchDueJobAlerts(dispatchNow);

    expect(result.sentCount).toBe(MAX_DAILY_JOB_ALERT_EMAILS);
    expect(result.failedCount).toBe(0);
  });

  it("exports maxDuration = 60 on both cron routes", () => {
    expect(dailyCronMaxDuration).toBe(60);
    expect(interviewCronMaxDuration).toBe(60);
  });

  it("purges expired ai_analysis_cache rows while preserving unexpired and null-expiry rows", async () => {
    const now = new Date("2026-08-01T00:00:00Z");
    const expiredKey = `rt-cache-expired-${TEST_RUN_ID}`;
    const activeKey = `rt-cache-active-${TEST_RUN_ID}`;
    const nullExpiryKey = `rt-cache-null-${TEST_RUN_ID}`;
    createdCacheKeys.push(expiredKey, activeKey, nullExpiryKey);

    await db.insert(aiAnalysisCache).values([
      {
        analysisType: "scam_moderation",
        cacheKey: expiredKey,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { riskLevel: "low", reasons: [] },
        expiresAt: new Date("2026-07-15T00:00:00Z"),
      },
      {
        analysisType: "scam_moderation",
        cacheKey: activeKey,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { riskLevel: "low", reasons: [] },
        expiresAt: new Date("2026-08-15T00:00:00Z"),
      },
      {
        analysisType: "scam_moderation",
        cacheKey: nullExpiryKey,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { riskLevel: "low", reasons: [] },
        expiresAt: null,
      },
    ]);

    const purgeRes = await purgeExpiredAiAnalysisCache(now);
    expect(purgeRes.deletedCount).toBeGreaterThanOrEqual(1);

    const remaining = await db
      .select({ cacheKey: aiAnalysisCache.cacheKey })
      .from(aiAnalysisCache)
      .where(inArray(aiAnalysisCache.cacheKey, [expiredKey, activeKey, nullExpiryKey]));

    const remainingKeys = remaining.map((row) => row.cacheKey);
    expect(remainingKeys).not.toContain(expiredKey);
    expect(remainingKeys).toContain(activeKey);
    expect(remainingKeys).toContain(nullExpiryKey);
  });
});

describe("Track 5 — PWA Service Worker v4, Offline Fallback & Root Manifest", () => {
  it("verifies public/sw.js v4 PRECACHE_URLS all exist in public/ and offline.html uses v2 DESIGN tokens", () => {
    const root = process.cwd();
    const swContent = readFileSync(path.join(root, "public/sw.js"), "utf8");

    expect(swContent).toContain('CACHE_NAME = "vnitjobs-shell-v4"');
    expect(swContent).not.toContain("/assets/images/");

    const precacheMatch = swContent.match(/PRECACHE_URLS\s*=\s*\[([\s\S]*?)\]/);
    expect(precacheMatch).not.toBeNull();

    const offlineUrlMatch = swContent.match(/OFFLINE_URL\s*=\s*"([^"]+)"/);
    expect(offlineUrlMatch?.[1]).toBe("/offline.html");

    const rawEntries = (precacheMatch?.[1] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const resolvedUrls = rawEntries.map((entry) => {
      if (entry === "OFFLINE_URL") {
        return offlineUrlMatch![1]!;
      }
      return entry.replace(/^["']|["']$/g, "");
    });

    expect(resolvedUrls).toEqual([
      "/offline.html",
      "/icons/icon-192.png",
      "/favicon.ico",
    ]);

    for (const urlPath of resolvedUrls) {
      const cleanRelPath = urlPath.split("?")[0]!.replace(/^\//, "");
      const fullPath = path.join(root, "public", cleanRelPath);
      expect(existsSync(fullPath), `Missing precache file: ${fullPath}`).toBe(true);
    }

    const offlineHtml = readFileSync(path.join(root, "public/offline.html"), "utf8");
    expect(offlineHtml).toContain("#0B101B");
    expect(offlineHtml).toContain("#FAFAFA");
    expect(offlineHtml).toContain("#FFFFFF");
    expect(offlineHtml).toContain("#E4E4E7");
    expect(offlineHtml).toContain("#059669");
    expect(offlineHtml).toContain("#09090B");
    expect(offlineHtml).toContain("/icons/icon-192.png");
    expect(offlineHtml).not.toContain("#1D4ED8");
    expect(offlineHtml).not.toContain("#FAFAF8");
    expect(offlineHtml).not.toContain("#000071");
    expect(offlineHtml).not.toContain("#0088FF");
    expect(offlineHtml).not.toContain("/assets/images/");

    // Root layout metadata links manifest without setting alternates.canonical (PM-001)
    const layoutSource = readFileSync(path.join(root, "src/app/layout.tsx"), "utf8");
    expect(layoutSource).toContain('manifest: "/manifest.webmanifest"');
    expect(layoutSource).not.toContain("canonical");
  });
});
