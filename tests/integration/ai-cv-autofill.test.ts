// @vitest-environment node
import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { aiAnalysisCache, candidateCvs, dataConsentLogs, skills, users } from "@/db/schema";
import {
  CvAutofillError,
  extractProfileDraftFromCv,
  type GeminiCvAutofillClient,
  type GeminiCvAutofillPayload,
} from "@/features/ai/cv-profile-autofill";
import { buildCvAutofillCacheKeyPrefix } from "@/features/candidate/privacy/ai-consent";
import { checkRateLimit, resetInMemoryRateLimitStore } from "@/lib/rate-limit";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdSkillIds: string[] = [];
const createdCacheKeys: string[] = [];

async function createTestUser(tag: string, name: string) {
  const [user] = await db
    .insert(users)
    .values({
      email: `v27b-autofill-${TEST_RUN_ID}-${tag}@vnitjobs.me`,
      name,
      emailVerified: true,
    })
    .returning();

  if (!user) {
    throw new Error(`Failed to create user ${tag}`);
  }
  createdUserIds.push(user.id);
  return user;
}

async function ensureCatalogSkill(params: {
  name: string;
  canonicalSlug: string;
  aliases: string[];
  category: "language" | "framework" | "database" | "cloud_devops";
}) {
  const [existing] = await db
    .select()
    .from(skills)
    .where(eq(skills.canonicalSlug, params.canonicalSlug))
    .limit(1);

  if (existing) {
    return existing;
  }

  const [inserted] = await db
    .insert(skills)
    .values({
      name: params.name,
      canonicalSlug: params.canonicalSlug,
      aliases: params.aliases,
      category: params.category,
    })
    .returning();

  if (!inserted) {
    throw new Error(`Failed to seed skill ${params.canonicalSlug}`);
  }
  createdSkillIds.push(inserted.id);
  return inserted;
}

async function createTestCv(params: {
  userId: string;
  label: string;
  extractedText: string;
  sha256Hash?: string;
  isDefault?: boolean;
}) {
  const sha =
    params.sha256Hash ??
    crypto
      .createHash("sha256")
      .update(`${TEST_RUN_ID}:${params.userId}:${params.label}:${params.extractedText}`)
      .digest("hex");

  const [cv] = await db
    .insert(candidateCvs)
    .values({
      candidateUserId: params.userId,
      label: params.label,
      source: "uploaded_pdf",
      storageKey: `candidates/${params.userId}/cvs/${crypto.randomUUID()}.pdf`,
      originalFilename: `${params.label.toLowerCase().replace(/\s+/g, "-")}.pdf`,
      fileSizeBytes: 120_000,
      sha256Hash: sha,
      extractedText: params.extractedText,
      isDefault: params.isDefault ?? true,
    })
    .returning();

  if (!cv) {
    throw new Error(`Failed to create CV ${params.label}`);
  }
  return cv;
}

const SAMPLE_RICH_CV_TEXT = [
  "Nguyễn Hoàng Minh",
  "Senior Fullstack Engineer",
  "Email: minh.nguyen.secret@gmail.com | Phone: 0909888777 | CCCD: 079095001234",
  "GitHub: https://github.com/hoangminh-dev?tab=repositories&token=supersecret",
  "LinkedIn: linkedin.com/in/hoang-minh-it/?trk=public_profile_topcard",
  "Malicious link: javascript:alert('github.com/evil')",
  "Spoofed link: https://evil.example.com/?next=https://github.com/victim",
  "5 years of experience building scalable web applications with TypeScript, Next.js, PostgreSQL and Docker.",
  "Work Experience:",
  "- TechViet Labs | Senior Software Engineer | 2022-01 - Present: Built Mini-ATS and search engine.",
  "Education:",
  "- Đại học Bách Khoa TP.HCM — Software Engineering (2016 - 2020)",
  "Languages: English IELTS 7.5",
].join("\n");

beforeEach(() => {
  resetInMemoryRateLimitStore();
});

afterAll(async () => {
  if (createdCacheKeys.length > 0) {
    await db
      .delete(aiAnalysisCache)
      .where(inArray(aiAnalysisCache.cacheKey, createdCacheKeys));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  if (createdSkillIds.length > 0) {
    await db.delete(skills).where(inArray(skills.id, createdSkillIds));
  }
  await closeDb();
});

describe("v2.7-B Stage 2A · CV PDF -> IT Profile Auto-Fill Integration", () => {
  it("enforces ownership (404 CV_NOT_FOUND), minimum extracted text (422), and PDPL consent gate (403 -> opt-in log)", async () => {
    const owner = await createTestUser("owner", "Nguyễn Hoàng Minh");
    const intruder = await createTestUser("intruder", "Trần Quốc Bảo");

    const richCv = await createTestCv({
      userId: owner.id,
      label: "Senior Fullstack CV",
      extractedText: SAMPLE_RICH_CV_TEXT,
    });
    const scanCv = await createTestCv({
      userId: owner.id,
      label: "Scanned Image CV",
      extractedText: "Scan only",
      isDefault: false,
    });

    // 1. Intruder accessing owner's CV -> 404 CV_NOT_FOUND
    await expect(
      extractProfileDraftFromCv({
        userId: intruder.id,
        cvId: richCv.id,
        grantAiConsentNow: true,
      })
    ).rejects.toMatchObject({
      name: "CvAutofillError",
      statusCode: 404,
      code: "CV_NOT_FOUND",
    });

    // 2. CV with extracted text < 40 chars -> 422 CV_TEXT_INSUFFICIENT
    await expect(
      extractProfileDraftFromCv({
        userId: owner.id,
        cvId: scanCv.id,
        grantAiConsentNow: true,
      })
    ).rejects.toMatchObject({
      name: "CvAutofillError",
      statusCode: 422,
      code: "CV_TEXT_INSUFFICIENT",
    });

    // 3. Missing PDPL consent -> 403 AI_CONSENT_REQUIRED
    await expect(
      extractProfileDraftFromCv({
        userId: owner.id,
        cvId: richCv.id,
        grantAiConsentNow: false,
      })
    ).rejects.toMatchObject({
      name: "CvAutofillError",
      statusCode: 403,
      code: "AI_CONSENT_REQUIRED",
    });

    // 4. Granting consent inline writes append-only row to data_consent_logs
    const mockClient: GeminiCvAutofillClient = {
      extract: vi.fn(async () => ({
        headline: "Senior Fullstack Engineer",
        level: "senior" as const,
        yearsOfExperience: 5,
        bio: "Kỹ sư Fullstack TypeScript và PostgreSQL.",
        skills: [{ name: "TypeScript", years: 5 }],
        workExperience: [
          {
            company: "TechViet Labs",
            role: "Senior Software Engineer",
            period: "2022-01 – Hiện tại",
            summary: "Phát triển hệ thống Mini-ATS.",
          },
        ],
        projects: [],
        education: [{ school: "Đại học Bách Khoa TP.HCM", degree: "Software Engineering", period: "2016 – 2020" }],
        certificates: [],
        languages: [{ language: "Tiếng Anh", proficiency: "IELTS 7.5" }],
      })),
    };

    const cacheKey = `${buildCvAutofillCacheKeyPrefix(owner.id)}${richCv.sha256Hash}:v1`;
    createdCacheKeys.push(cacheKey);

    const res = await extractProfileDraftFromCv(
      {
        userId: owner.id,
        cvId: richCv.id,
        grantAiConsentNow: true,
        headers: new Headers({
          "x-forwarded-for": "203.113.10.25",
          "user-agent": "Vitest-Autofill/1.0",
        }),
      },
      { geminiClient: mockClient }
    );

    expect(res.source).toBe("gemini");
    expect(res.consentGrantedNow).toBe(true);

    const consentRows = await db
      .select()
      .from(dataConsentLogs)
      .where(
        and(
          eq(dataConsentLogs.userId, owner.id),
          eq(dataConsentLogs.consentType, "ai_cv_processing")
        )
      );
    expect(consentRows).toHaveLength(1);
    expect(consentRows[0]?.granted).toBe(true);
    expect(consentRows[0]?.targetEntityId).toBe(richCv.id);
  });

  it("extracts GitHub/LinkedIn locally before redactCvPii, maps canonical DB skills, and serves cache hits without consuming rate limit", async () => {
    const tsSkill = await ensureCatalogSkill({
      name: "TypeScript",
      canonicalSlug: "typescript",
      aliases: ["TS", "TypeScript"],
      category: "language",
    });
    const nextSkill = await ensureCatalogSkill({
      name: "Next.js",
      canonicalSlug: "nextjs",
      aliases: ["NextJS", "Next.js"],
      category: "framework",
    });
    const pgSkill = await ensureCatalogSkill({
      name: "PostgreSQL",
      canonicalSlug: "postgresql",
      aliases: ["Postgres", "PG"],
      category: "database",
    });

    const user = await createTestUser("cache-pii", "Nguyễn Hoàng Minh");
    const cv = await createTestCv({
      userId: user.id,
      label: "PII & Skills CV",
      extractedText: SAMPLE_RICH_CV_TEXT,
    });

    const cacheKey = `${buildCvAutofillCacheKeyPrefix(user.id)}${cv.sha256Hash}:v1`;
    createdCacheKeys.push(cacheKey);

    let capturedPayload: GeminiCvAutofillPayload | null = null;
    const mockExtract = vi.fn(async (payload: GeminiCvAutofillPayload) => {
      capturedPayload = payload;
      return {
        headline: "Senior Fullstack Engineer · minh.nguyen.secret@gmail.com",
        level: "senior" as const,
        yearsOfExperience: 5,
        bio: "5 năm phát triển sản phẩm Web hiệu năng cao. Liên hệ 0909888777.",
        skills: [
          { name: "ts", slug: "raw-ts-slug", years: 5 },
          { name: "NextJS", years: 3 },
          { name: "Postgres", years: 4 },
        ],
        workExperience: [
          {
            company: "TechViet Labs",
            role: "Senior Software Engineer",
            period: "2022 – Hiện tại",
            summary: "Thiết kế kiến trúc backend và tối ưu p95.",
          },
        ],
        projects: [
          {
            name: "VN.ITJobs ATS",
            role: "Lead Developer",
            techStack: "TypeScript, Next.js, PostgreSQL",
            summary: "Hệ thống tuyển dụng IT.",
            url: "javascript:alert(1)",
          },
        ],
        education: [
          {
            school: "Đại học Bách Khoa TP.HCM",
            degree: "Kỹ thuật Phần mềm",
            graduationYear: 2020,
          },
        ],
        certificates: [{ name: "AWS Solutions Architect", issuer: "AWS", year: 2024 }],
        languages: [{ language: "Tiếng Anh", proficiency: "IELTS 7.5" }],
      };
    });

    const firstResult = await extractProfileDraftFromCv(
      {
        userId: user.id,
        cvId: cv.id,
        grantAiConsentNow: true,
      },
      { geminiClient: { extract: mockExtract } }
    );

    expect(firstResult.source).toBe("gemini");
    expect(mockExtract).toHaveBeenCalledTimes(1);
    expect(capturedPayload).not.toBeNull();

    // Assert PII & personal social URLs were redacted BEFORE reaching Gemini
    const sentPrompt = capturedPayload!.redactedCvText;
    expect(sentPrompt).not.toContain("Nguyễn Hoàng Minh");
    expect(sentPrompt).not.toContain("minh.nguyen.secret@gmail.com");
    expect(sentPrompt).not.toContain("0909888777");
    expect(sentPrompt).not.toContain("079095001234");
    expect(sentPrompt).not.toContain("hoangminh-dev");
    expect(sentPrompt).not.toContain("hoang-minh-it");

    // Local URLs extracted cleanly with query strings stripped & unsafe schemes ignored
    expect(firstResult.draft.githubUrl).toBe("https://github.com/hoangminh-dev");
    expect(firstResult.draft.linkedinUrl).toBe("https://www.linkedin.com/in/hoang-minh-it");

    // Output strings scrubbed of any accidental PII
    expect(firstResult.draft.headline).not.toContain("minh.nguyen.secret@gmail.com");
    expect(firstResult.draft.bio).not.toContain("0909888777");
    // Unsafe project URL stripped
    expect(firstResult.draft.projects[0]?.url).toBeNull();

    // Canonical DB skills mapping (anti-regression for v2.6 [P0-2])
    expect(firstResult.draft.skills).toEqual([
      { slug: tsSkill.canonicalSlug, name: tsSkill.name, years: 5 },
      { slug: nextSkill.canonicalSlug, name: nextSkill.name, years: 3 },
      { slug: pgSkill.canonicalSlug, name: pgSkill.name, years: 4 },
    ]);

    // Verify cached JSON does NOT persist personal social URLs
    const [cachedRow] = await db
      .select()
      .from(aiAnalysisCache)
      .where(eq(aiAnalysisCache.cacheKey, cacheKey))
      .limit(1);
    expect(cachedRow).toBeDefined();
    expect(cachedRow?.analysisType).toBe("cv_profile_autofill");
    expect(JSON.stringify(cachedRow?.resultJson)).not.toContain("hoangminh-dev");
    expect(JSON.stringify(cachedRow?.resultJson)).not.toContain("hoang-minh-it");

    // Exhaust the user's ai_cv_autofill rate limit bucket completely (10/10 used)
    for (let i = 0; i < 10; i += 1) {
      await checkRateLimit("ai_cv_autofill", `user:${user.id}`);
    }
    const exhaustedCheck = await checkRateLimit("ai_cv_autofill", `user:${user.id}`);
    expect(exhaustedCheck.allowed).toBe(false);

    // Second call hits cache BEFORE rate limiter -> succeeds with source: "cache" and merged local URLs!
    const secondResult = await extractProfileDraftFromCv(
      {
        userId: user.id,
        cvId: cv.id,
      },
      { geminiClient: { extract: mockExtract } }
    );

    expect(secondResult.source).toBe("cache");
    expect(mockExtract).toHaveBeenCalledTimes(1);
    expect(secondResult.draft.githubUrl).toBe("https://github.com/hoangminh-dev");
    expect(secondResult.draft.linkedinUrl).toBe("https://www.linkedin.com/in/hoang-minh-it");
    expect(secondResult.draft.skills).toEqual(firstResult.draft.skills);
  });

  it("falls back deterministically without poison-caching on Gemini failure, and enforces 429 on cache misses", async () => {
    await ensureCatalogSkill({
      name: "TypeScript",
      canonicalSlug: "typescript",
      aliases: ["TS"],
      category: "language",
    });
    await ensureCatalogSkill({
      name: "Docker",
      canonicalSlug: "docker",
      aliases: [],
      category: "cloud_devops",
    });

    const user = await createTestUser("fallback-rl", "Lê Văn Cường");
    const cv = await createTestCv({
      userId: user.id,
      label: "Fallback Test CV",
      extractedText: SAMPLE_RICH_CV_TEXT,
    });

    const cacheKey = `${buildCvAutofillCacheKeyPrefix(user.id)}${cv.sha256Hash}:v1`;
    createdCacheKeys.push(cacheKey);

    const failingClient: GeminiCvAutofillClient = {
      extract: vi.fn(async () => {
        throw new Error("503 service_unavailable");
      }),
    };

    const fallbackResult = await extractProfileDraftFromCv(
      {
        userId: user.id,
        cvId: cv.id,
        grantAiConsentNow: true,
      },
      { geminiClient: failingClient }
    );

    expect(fallbackResult.source).toBe("deterministic_fallback");
    expect(fallbackResult.draft.githubUrl).toBe("https://github.com/hoangminh-dev");
    expect(fallbackResult.draft.linkedinUrl).toBe("https://www.linkedin.com/in/hoang-minh-it");
    expect(fallbackResult.draft.yearsOfExperience).toBe(5);
    expect(fallbackResult.draft.level).toBe("senior");
    expect(fallbackResult.draft.skills.some((s) => s.slug === "typescript" && s.name === "TypeScript")).toBe(true);
    expect(fallbackResult.draft.skills.some((s) => s.slug === "docker" && s.name === "Docker")).toBe(true);
    expect(fallbackResult.draft.languages.some((l) => l.proficiency === "IELTS 7.5")).toBe(true);

    // MUST NOT poison-cache deterministic_fallback into ai_analysis_cache
    const cachedRows = await db
      .select()
      .from(aiAnalysisCache)
      .where(eq(aiAnalysisCache.cacheKey, cacheKey));
    expect(cachedRows).toHaveLength(0);

    // Exhaust remaining 9 calls (1st call consumed 1 token on cache miss -> 9 more reach 10/10)
    for (let i = 0; i < 9; i += 1) {
      const res = await extractProfileDraftFromCv(
        { userId: user.id, cvId: cv.id },
        { geminiClient: failingClient }
      );
      expect(res.source).toBe("deterministic_fallback");
    }

    // 11th cache-miss call MUST fail with 429 RATE_LIMITED
    try {
      await extractProfileDraftFromCv(
        { userId: user.id, cvId: cv.id },
        { geminiClient: failingClient }
      );
      expect.fail("Expected 429 RATE_LIMITED");
    } catch (error) {
      expect(error).toBeInstanceOf(CvAutofillError);
      expect((error as CvAutofillError).statusCode).toBe(429);
      expect((error as CvAutofillError).code).toBe("RATE_LIMITED");
    }
  });
});
