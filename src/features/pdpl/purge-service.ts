import { and, asc, eq, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { aiAnalysisCache, applicationEvents, applications } from "@/db/schema";
import { PDPL_CV_PURGE_DAYS, PDPL_PURGE_BATCH_SIZE } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { deletePrivateObject } from "@/lib/storage";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface PdplPurgeOptions {
  batchSize?: number;
  retentionDays?: number;
  deleteObject?: (key: string) => Promise<void>;
}

export interface PdplPurgeResult {
  scannedCount: number;
  purgedCount: number;
  storageDeletedCount: number;
  storageFailedCount: number;
  purgedApplicationIds: string[];
  failedApplicationIds: string[];
}

/**
 * PDPL 91/2025/QH15 Article 25 Auto-Purge (PM-004 compliant):
 * - Bounded batch (`LIMIT PDPL_PURGE_BATCH_SIZE = 100`) ordered deterministically by `(closed_at ASC, id ASC)`.
 * - Selects rejected/withdrawn/offer_declined applications older than 30 days without `cv_retention_consent`.
 * - Deletes private storage object per row (catching storage errors per row so one failure never
 *   starves remaining eligible rows in the batch).
 * - Atomically scrubs CV fields (`WHERE id = $id AND cv_purged_at IS NULL`), removes linked
 *   `ai_analysis_cache` rows, and logs an `internal_only` `cv_purged_pdpl` event.
 * - Preserves `applications` row metadata (`closedAt`, `lifecycleState`, `firstRespondedAt`) so
 *   30-day reapply cooldown and 90-day Company Trust Metrics remain accurate.
 */
export async function purgeExpiredRejectedCvs(
  now: Date = new Date(),
  options: PdplPurgeOptions = {}
): Promise<PdplPurgeResult> {
  const batchSize = Math.min(
    Math.max(Math.trunc(options.batchSize ?? PDPL_PURGE_BATCH_SIZE), 1),
    PDPL_PURGE_BATCH_SIZE
  );
  const retentionDays = Math.max(1, Math.trunc(options.retentionDays ?? PDPL_CV_PURGE_DAYS));
  const deleteObject = options.deleteObject ?? deletePrivateObject;
  const cutoff = new Date(now.getTime() - retentionDays * MS_PER_DAY);

  const candidates = await db
    .select({
      id: applications.id,
      lifecycleState: applications.lifecycleState,
      closedAt: applications.closedAt,
      cvSnapshotStorageKey: applications.cvSnapshotStorageKey,
      cvExtractedTextSnapshot: applications.cvExtractedTextSnapshot,
    })
    .from(applications)
    .where(
      and(
        inArray(applications.lifecycleState, ["rejected", "withdrawn", "offer_declined"]),
        eq(applications.cvRetentionConsent, false),
        isNull(applications.cvPurgedAt),
        isNotNull(applications.closedAt),
        lte(applications.closedAt, cutoff),
        or(
          isNotNull(applications.cvSnapshotStorageKey),
          isNotNull(applications.cvExtractedTextSnapshot),
          isNotNull(applications.coverLetter),
          isNotNull(applications.screeningAnswersJson)
        )
      )
    )
    .orderBy(asc(applications.closedAt), asc(applications.id))
    .limit(batchSize);

  let purgedCount = 0;
  let storageDeletedCount = 0;
  let storageFailedCount = 0;
  const purgedApplicationIds: string[] = [];
  const failedApplicationIds: string[] = [];

  for (const row of candidates) {
    if (row.cvSnapshotStorageKey) {
      try {
        await deleteObject(row.cvSnapshotStorageKey);
        storageDeletedCount += 1;
      } catch (storageError) {
        storageFailedCount += 1;
        failedApplicationIds.push(row.id);
        logger.error(
          {
            err: storageError,
            applicationId: row.id,
            storageKey: row.cvSnapshotStorageKey,
          },
          "PDPL purge: failed to delete CV storage object; skipping row without aborting batch"
        );
        continue;
      }
    }

    const wasPurged = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(applications)
        .set({
          cvSnapshotStorageKey: null,
          cvSnapshotFilename: null,
          cvSnapshotSha256: null,
          cvExtractedTextSnapshot: null,
          coverLetter: null,
          screeningAnswersJson: null,
          cvPurgedAt: now,
          updatedAt: now,
        })
        .where(and(eq(applications.id, row.id), isNull(applications.cvPurgedAt)))
        .returning({ id: applications.id });

      if (!updated) {
        return false;
      }

      await tx
        .delete(aiAnalysisCache)
        .where(eq(aiAnalysisCache.applicationId, row.id));

      await tx.insert(applicationEvents).values({
        applicationId: row.id,
        eventType: "cv_purged_pdpl",
        visibility: "internal_only",
        actorUserId: null,
        payloadJson: {
          policy: "PDPL_91_2025_QH15_ART_25",
          retentionDays,
          lifecycleState: row.lifecycleState,
          closedAt: row.closedAt?.toISOString() ?? null,
          hadStorageKey: row.cvSnapshotStorageKey !== null,
          hadExtractedText: row.cvExtractedTextSnapshot !== null,
          purgedAt: now.toISOString(),
        },
        createdAt: now,
      });

      return true;
    });

    if (wasPurged) {
      purgedCount += 1;
      purgedApplicationIds.push(row.id);
    }
  }

  return {
    scannedCount: candidates.length,
    purgedCount,
    storageDeletedCount,
    storageFailedCount,
    purgedApplicationIds,
    failedApplicationIds,
  };
}

export interface ExpiredAiCachePurgeOptions {
  batchSize?: number;
}

export interface ExpiredAiCachePurgeResult {
  deletedCount: number;
}

/**
 * Deletes expired rows from `ai_analysis_cache` (`expires_at IS NOT NULL AND expires_at <= now`)
 * in a bounded deterministic batch so daily cron keeps cache storage lean without long table locks.
 */
export async function purgeExpiredAiAnalysisCache(
  now: Date = new Date(),
  options: ExpiredAiCachePurgeOptions = {}
): Promise<ExpiredAiCachePurgeResult> {
  const batchSize = Math.min(Math.max(Math.trunc(options.batchSize ?? 500), 1), 1_000);

  const expiredRows = await db
    .select({ id: aiAnalysisCache.id })
    .from(aiAnalysisCache)
    .where(and(isNotNull(aiAnalysisCache.expiresAt), lte(aiAnalysisCache.expiresAt, now)))
    .orderBy(asc(aiAnalysisCache.expiresAt), asc(aiAnalysisCache.id))
    .limit(batchSize);

  if (expiredRows.length === 0) {
    return { deletedCount: 0 };
  }

  const deleted = await db
    .delete(aiAnalysisCache)
    .where(
      inArray(
        aiAnalysisCache.id,
        expiredRows.map((row) => row.id)
      )
    )
    .returning({ id: aiAnalysisCache.id });

  return { deletedCount: deleted.length };
}
