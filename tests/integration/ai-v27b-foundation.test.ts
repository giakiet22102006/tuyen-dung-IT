// @vitest-environment node
import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { aiAnalysisCache, applications, jobs, organizations, users } from "@/db/schema";
import {
  DELETE_ACCOUNT_CONFIRMATION_PHRASE,
  deleteCandidateAccount,
} from "@/features/candidate/privacy/account-ops";
import {
  buildCvAutofillCacheKeyPrefix,
  setCandidateAiCvConsent,
} from "@/features/candidate/privacy/ai-consent";
import { checkRateLimit, resetInMemoryRateLimitStore } from "@/lib/rate-limit";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];
const createdCacheKeys: string[] = [];

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof err.code === "string") {
    return err.code;
  }
  if (err.cause && typeof err.cause.code === "string") {
    return err.cause.code;
  }
  return undefined;
}

async function createTestUser(tag: string) {
  const [user] = await db
    .insert(users)
    .values({
      email: `v27b-fnd-${TEST_RUN_ID}-${tag}@vnitjobs.me`,
      name: `V27B Foundation ${tag}`,
      emailVerified: true,
    })
    .returning();

  if (!user) {
    throw new Error(`Failed to create test user ${tag}`);
  }
  createdUserIds.push(user.id);
  return user;
}

async function createTestOrgAndJob(tag: string) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `V27B Org ${TEST_RUN_ID} ${tag}`,
      slug: `v27b-org-${TEST_RUN_ID}-${tag}`,
      citySlug: "ho-chi-minh",
      verificationStatus: "verified",
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create org ${tag}`);
  }
  createdOrgIds.push(org.id);

  const [job] = await db
    .insert(jobs)
    .values({
      organizationId: org.id,
      title: `V27B Senior Engineer ${tag}`,
      slug: `v27b-job-${TEST_RUN_ID}-${tag}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      descriptionHtml: "<p>Senior TypeScript and PostgreSQL role.</p>",
      status: "published",
      headcount: 2,
      hiredCount: 0,
    })
    .returning();

  if (!job) {
    throw new Error(`Failed to create job ${tag}`);
  }

  return { org, job };
}

beforeEach(() => {
  resetInMemoryRateLimitStore();
});

afterAll(async () => {
  if (createdCacheKeys.length > 0) {
    await db
      .delete(aiAnalysisCache)
      .where(inArray(aiAnalysisCache.cacheKey, createdCacheKeys));
  }
  if (createdOrgIds.length > 0) {
    await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closeDb();
});

describe("v2.7-B Stage 1 · Shared Foundation (Migration 0003, PDPL Cache Hygiene & Rate Limits)", () => {
  it("allows cv_profile_autofill and interview_prep in ai_analysis_cache, rejects invalid analysis_type (23514), and has partial index", async () => {
    const user = await createTestUser("mig");
    const { org, job } = await createTestOrgAndJob("mig");

    const [app] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: user.id,
        lifecycleState: "active",
      })
      .returning();
    expect(app).toBeDefined();

    const autofillKey = `${buildCvAutofillCacheKeyPrefix(user.id)}sha-mig-${TEST_RUN_ID}:v1`;
    const prepKey = `interview_prep:${app!.id}:hash-mig:v1:stage_interview:v1`;
    createdCacheKeys.push(autofillKey, prepKey);

    const [insertedAutofill] = await db
      .insert(aiAnalysisCache)
      .values({
        analysisType: "cv_profile_autofill",
        cacheKey: autofillKey,
        cvSha256: `sha-mig-${TEST_RUN_ID}`,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { headline: "Senior Backend Engineer" },
      })
      .returning();
    expect(insertedAutofill?.analysisType).toBe("cv_profile_autofill");

    const [insertedPrep] = await db
      .insert(aiAnalysisCache)
      .values({
        analysisType: "interview_prep",
        cacheKey: prepKey,
        jobId: job.id,
        applicationId: app!.id,
        cvVersionNo: 1,
        modelName: "gemini-4-hydrogen",
        resultJson: { roundSummary: "Focus on Go concurrency and PostgreSQL indexing." },
      })
      .returning();
    expect(insertedPrep?.analysisType).toBe("interview_prep");

    // Invalid analysis_type must still be rejected by chk_ai_analysis_cache_type (PG 23514)
    const invalidKey = `invalid_type:${TEST_RUN_ID}`;
    try {
      await db.execute(sql`
        INSERT INTO public.ai_analysis_cache (analysis_type, cache_key, model_name, result_json)
        VALUES ('not_a_valid_v27b_type', ${invalidKey}, 'test-model', '{}'::jsonb)
      `);
      expect.fail("Expected chk_ai_analysis_cache_type to reject invalid analysis_type");
    } catch (error) {
      expect(getPgErrorCode(error)).toBe("23514");
    }

    // Verify partial index idx_ai_cache_autofill_key exists
    const idxResult = await db.execute<{ indexname: string; indexdef: string }>(sql`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'ai_analysis_cache'
        AND indexname = 'idx_ai_cache_autofill_key'
    `);
    expect(idxResult.rows).toHaveLength(1);
    expect(idxResult.rows[0]?.indexdef).toContain("text_pattern_ops");
    expect(idxResult.rows[0]?.indexdef).toContain("cv_profile_autofill");
  });

  it("purges both cv_profile_autofill and interview_prep caches on setCandidateAiCvConsent(granted: false) with strict user isolation", async () => {
    const candidateA = await createTestUser("consent-a");
    const candidateB = await createTestUser("consent-b");
    const candidateNoApps = await createTestUser("consent-noapps");
    const { org, job } = await createTestOrgAndJob("consent");

    const [appA] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: candidateA.id,
        lifecycleState: "active",
      })
      .returning();

    const [appB] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: candidateB.id,
        lifecycleState: "active",
      })
      .returning();

    const keyAFill = `${buildCvAutofillCacheKeyPrefix(candidateA.id)}sha-a:v1`;
    const keyAPrep = `interview_prep:${appA!.id}:hash:v1:stage_interview:v1`;
    const keyAScreen = `screening_summary:${appA!.id}:v1`;
    const keyBFill = `${buildCvAutofillCacheKeyPrefix(candidateB.id)}sha-b:v1`;
    const keyBPrep = `interview_prep:${appB!.id}:hash:v1:stage_interview:v1`;
    const keyNoAppsFill = `${buildCvAutofillCacheKeyPrefix(candidateNoApps.id)}sha-noapps:v1`;
    createdCacheKeys.push(keyAFill, keyAPrep, keyAScreen, keyBFill, keyBPrep, keyNoAppsFill);

    await db.insert(aiAnalysisCache).values([
      {
        analysisType: "cv_profile_autofill",
        cacheKey: keyAFill,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { headline: "A" },
      },
      {
        analysisType: "interview_prep",
        cacheKey: keyAPrep,
        jobId: job.id,
        applicationId: appA!.id,
        modelName: "gemini-4-hydrogen",
        resultJson: { roundSummary: "A" },
      },
      {
        analysisType: "screening_summary",
        cacheKey: keyAScreen,
        jobId: job.id,
        applicationId: appA!.id,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { executiveSummary: "A" },
      },
      {
        analysisType: "cv_profile_autofill",
        cacheKey: keyBFill,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { headline: "B" },
      },
      {
        analysisType: "interview_prep",
        cacheKey: keyBPrep,
        jobId: job.id,
        applicationId: appB!.id,
        modelName: "gemini-4-hydrogen",
        resultJson: { roundSummary: "B" },
      },
      {
        analysisType: "cv_profile_autofill",
        cacheKey: keyNoAppsFill,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { headline: "NoApps" },
      },
    ]);

    // Grant then revoke for candidateA
    await setCandidateAiCvConsent({ userId: candidateA.id, granted: true });
    const revokeA = await setCandidateAiCvConsent({ userId: candidateA.id, granted: false });
    expect(revokeA.granted).toBe(false);
    expect(revokeA.changed).toBe(true);
    expect(revokeA.clearedCacheCount).toBe(3);

    const remainingA = await db
      .select({ cacheKey: aiAnalysisCache.cacheKey })
      .from(aiAnalysisCache)
      .where(inArray(aiAnalysisCache.cacheKey, [keyAFill, keyAPrep, keyAScreen]));
    expect(remainingA).toHaveLength(0);

    // Candidate B's caches MUST remain intact
    const remainingB = await db
      .select({ cacheKey: aiAnalysisCache.cacheKey })
      .from(aiAnalysisCache)
      .where(inArray(aiAnalysisCache.cacheKey, [keyBFill, keyBPrep]));
    expect(remainingB).toHaveLength(2);

    // Candidate with ZERO applications still clears cv_profile_autofill cache on revoke
    await setCandidateAiCvConsent({ userId: candidateNoApps.id, granted: true });
    const revokeNoApps = await setCandidateAiCvConsent({
      userId: candidateNoApps.id,
      granted: false,
    });
    expect(revokeNoApps.clearedCacheCount).toBe(1);
    const remainingNoApps = await db
      .select({ cacheKey: aiAnalysisCache.cacheKey })
      .from(aiAnalysisCache)
      .where(eq(aiAnalysisCache.cacheKey, keyNoAppsFill));
    expect(remainingNoApps).toHaveLength(0);
  });

  it("purges cv_profile_autofill and interview_prep caches (including hired application) on deleteCandidateAccount", async () => {
    const candidateDel = await createTestUser("acct-del");
    const candidateKeep = await createTestUser("acct-keep");
    const { org, job: jobActive } = await createTestOrgAndJob("del-active");
    const { org: orgHired, job: jobHired } = await createTestOrgAndJob("del-hired");

    const [activeApp] = await db
      .insert(applications)
      .values({
        jobId: jobActive.id,
        organizationId: org.id,
        candidateUserId: candidateDel.id,
        lifecycleState: "active",
      })
      .returning();

    const [hiredApp] = await db
      .insert(applications)
      .values({
        jobId: jobHired.id,
        organizationId: orgHired.id,
        candidateUserId: candidateDel.id,
        lifecycleState: "hired",
      })
      .returning();

    const [keepApp] = await db
      .insert(applications)
      .values({
        jobId: jobActive.id,
        organizationId: org.id,
        candidateUserId: candidateKeep.id,
        lifecycleState: "active",
      })
      .returning();

    const keyDelFill = `${buildCvAutofillCacheKeyPrefix(candidateDel.id)}sha-del:v1`;
    const keyDelActivePrep = `interview_prep:${activeApp!.id}:hash:v1:stage_interview:v1`;
    const keyDelHiredPrep = `interview_prep:${hiredApp!.id}:hash:v1:stage_interview:v1`;
    const keyKeepFill = `${buildCvAutofillCacheKeyPrefix(candidateKeep.id)}sha-keep:v1`;
    const keyKeepPrep = `interview_prep:${keepApp!.id}:hash:v1:stage_interview:v1`;
    createdCacheKeys.push(
      keyDelFill,
      keyDelActivePrep,
      keyDelHiredPrep,
      keyKeepFill,
      keyKeepPrep
    );

    await db.insert(aiAnalysisCache).values([
      {
        analysisType: "cv_profile_autofill",
        cacheKey: keyDelFill,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { headline: "Deleted User" },
      },
      {
        analysisType: "interview_prep",
        cacheKey: keyDelActivePrep,
        jobId: jobActive.id,
        applicationId: activeApp!.id,
        modelName: "gemini-4-hydrogen",
        resultJson: { roundSummary: "Active app prep" },
      },
      {
        analysisType: "interview_prep",
        cacheKey: keyDelHiredPrep,
        jobId: jobHired.id,
        applicationId: hiredApp!.id,
        modelName: "gemini-4-hydrogen",
        resultJson: { roundSummary: "Hired app prep" },
      },
      {
        analysisType: "cv_profile_autofill",
        cacheKey: keyKeepFill,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { headline: "Keep User" },
      },
      {
        analysisType: "interview_prep",
        cacheKey: keyKeepPrep,
        jobId: jobActive.id,
        applicationId: keepApp!.id,
        modelName: "gemini-4-hydrogen",
        resultJson: { roundSummary: "Keep app prep" },
      },
    ]);

    const result = await deleteCandidateAccount({
      userId: candidateDel.id,
      confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE,
      deleteObject: async () => {},
    });
    expect(result.userId).toBe(candidateDel.id);

    const remainingDeleted = await db
      .select({ cacheKey: aiAnalysisCache.cacheKey })
      .from(aiAnalysisCache)
      .where(
        inArray(aiAnalysisCache.cacheKey, [keyDelFill, keyDelActivePrep, keyDelHiredPrep])
      );
    expect(remainingDeleted).toHaveLength(0);

    const remainingKept = await db
      .select({ cacheKey: aiAnalysisCache.cacheKey })
      .from(aiAnalysisCache)
      .where(inArray(aiAnalysisCache.cacheKey, [keyKeepFill, keyKeepPrep]));
    expect(remainingKept).toHaveLength(2);
  });

  it("enforces v2.7-B rate-limit bucket policies (ai_cv_autofill=10, ai_interview_prep=15, ai_hr_drafter=30)", async () => {
    const key = `v27b-rl-${TEST_RUN_ID}`;
    for (let i = 0; i < 10; i += 1) {
      const res = await checkRateLimit("ai_cv_autofill", key);
      expect(res.allowed).toBe(true);
    }
    expect((await checkRateLimit("ai_cv_autofill", key)).allowed).toBe(false);

    for (let i = 0; i < 15; i += 1) {
      const res = await checkRateLimit("ai_interview_prep", key);
      expect(res.allowed).toBe(true);
    }
    expect((await checkRateLimit("ai_interview_prep", key)).allowed).toBe(false);

    for (let i = 0; i < 30; i += 1) {
      const res = await checkRateLimit("ai_hr_drafter", key);
      expect(res.allowed).toBe(true);
    }
    expect((await checkRateLimit("ai_hr_drafter", key)).allowed).toBe(false);
  });
});
