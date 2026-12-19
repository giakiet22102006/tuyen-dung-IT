import { and, desc, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { aiAnalysisCache, applications, dataConsentLogs } from "@/db/schema";
import { extractRequestConsentMeta } from "@/lib/consent-context";
import { PDPL_POLICY_VERSION } from "@/lib/constants";

export interface CandidateAiCvConsentStatus {
  granted: boolean;
  updatedAt: Date | null;
  policyVersion: string | null;
}

export interface SetCandidateAiCvConsentParams {
  userId: string;
  granted: boolean;
  targetEntityId?: string | null;
  headers?: Headers;
  now?: Date;
}

export interface SetCandidateAiCvConsentResult extends CandidateAiCvConsentStatus {
  changed: boolean;
  clearedCacheCount: number;
}

/**
 * Builds the deterministic cache key prefix for CV-to-Profile Auto-Fill rows owned by `userId`.
 * Matches partial index `idx_ai_cache_autofill_key` (`cache_key text_pattern_ops`).
 */
export function buildCvAutofillCacheKeyPrefix(userId: string): string {
  return `cv_profile_autofill:${userId}:`;
}

/**
 * Reads the latest append-only `ai_cv_processing` consent record for `userId`
 * ordered deterministically by `(created_at DESC, id DESC)`.
 */
export async function getCandidateAiCvConsentStatus(
  userId: string
): Promise<CandidateAiCvConsentStatus> {
  const [latest] = await db
    .select({
      granted: dataConsentLogs.granted,
      createdAt: dataConsentLogs.createdAt,
      policyVersion: dataConsentLogs.policyVersion,
    })
    .from(dataConsentLogs)
    .where(
      and(
        eq(dataConsentLogs.userId, userId),
        eq(dataConsentLogs.consentType, "ai_cv_processing")
      )
    )
    .orderBy(desc(dataConsentLogs.createdAt), desc(dataConsentLogs.id))
    .limit(1);

  if (!latest) {
    return {
      granted: false,
      updatedAt: null,
      policyVersion: null,
    };
  }

  return {
    granted: Boolean(latest.granted),
    updatedAt: latest.createdAt,
    policyVersion: latest.policyVersion,
  };
}

/**
 * Idempotently updates the candidate's PDPL `ai_cv_processing` consent state.
 * Only appends a new `data_consent_logs` row when `granted` actually changes,
 * preventing table bloat. When revoking (`granted: false`), immediately purges
 * `ai_analysis_cache` rows linked to the candidate's applications.
 */
export async function setCandidateAiCvConsent(
  params: SetCandidateAiCvConsentParams
): Promise<SetCandidateAiCvConsentResult> {
  const current = await getCandidateAiCvConsentStatus(params.userId);
  const now = params.now ?? new Date();
  let changed = false;
  let updatedAt = current.updatedAt;
  let policyVersion = current.policyVersion;

  if (current.granted !== params.granted) {
    const meta = extractRequestConsentMeta(params.headers);
    const [inserted] = await db
      .insert(dataConsentLogs)
      .values({
        userId: params.userId,
        consentType: "ai_cv_processing",
        targetEntityId: params.targetEntityId ?? null,
        policyVersion: PDPL_POLICY_VERSION,
        granted: params.granted,
        ipHash: meta.ipHash,
        userAgent: meta.userAgent,
        createdAt: now,
      })
      .returning({
        createdAt: dataConsentLogs.createdAt,
        policyVersion: dataConsentLogs.policyVersion,
      });

    changed = true;
    updatedAt = inserted?.createdAt ?? now;
    policyVersion = inserted?.policyVersion ?? PDPL_POLICY_VERSION;
  }

  let clearedCacheCount = 0;
  if (!params.granted) {
    const userApps = await db
      .select({ id: applications.id })
      .from(applications)
      .where(eq(applications.candidateUserId, params.userId));

    // Execute sequentially (PM-011): never pipeline concurrent queries on a single DB connection/tx.
    if (userApps.length > 0) {
      const appIds = userApps.map((app) => app.id);
      const deletedAppCaches = await db
        .delete(aiAnalysisCache)
        .where(inArray(aiAnalysisCache.applicationId, appIds))
        .returning({ id: aiAnalysisCache.id });
      clearedCacheCount += deletedAppCaches.length;
    }

    const autofillPrefix = buildCvAutofillCacheKeyPrefix(params.userId);
    const deletedAutofillCaches = await db
      .delete(aiAnalysisCache)
      .where(
        and(
          eq(aiAnalysisCache.analysisType, "cv_profile_autofill"),
          like(aiAnalysisCache.cacheKey, `${autofillPrefix}%`)
        )
      )
      .returning({ id: aiAnalysisCache.id });
    clearedCacheCount += deletedAutofillCaches.length;
  }

  return {
    granted: params.granted,
    updatedAt,
    policyVersion,
    changed,
    clearedCacheCount,
  };
}
