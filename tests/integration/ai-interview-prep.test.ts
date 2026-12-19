// @vitest-environment node
import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import {
  aiAnalysisCache,
  applicationEvents,
  applications,
  dataConsentLogs,
  interviewRoundInterviewers,
  interviewRounds,
  interviewScorecards,
  jobPipelineStages,
  jobs,
  jobSkills,
  organizations,
  skills,
  users,
} from "@/db/schema";
import {
  DETERMINISTIC_INTERVIEW_PREP_MODEL,
  generateCandidateInterviewPrep,
  getCachedInterviewPrep,
  InterviewPrepError,
  type GeminiInterviewPrepCallOptions,
  type GeminiInterviewPrepClient,
  type GeminiInterviewPrepOutput,
  type GeminiInterviewPrepPayload,
} from "@/features/ai/interview-prep";
import { setCandidateAiCvConsent } from "@/features/candidate/privacy/ai-consent";
import { resolveGeminiModel } from "@/lib/gemini";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];
const createdSkillIds: string[] = [];

async function createTestUser(tag: string, name?: string) {
  const [user] = await db
    .insert(users)
    .values({
      email: `v27b-prep-${TEST_RUN_ID}-${tag}@vnitjobs.me`,
      name: name ?? `Nguyen Van Prep ${tag}`,
      emailVerified: true,
    })
    .returning();
  if (!user) {
    throw new Error(`Failed to create user ${tag}`);
  }
  createdUserIds.push(user.id);
  return user;
}

async function createTestSkill(slugSuffix: string, name: string) {
  const [skill] = await db
    .insert(skills)
    .values({
      name,
      canonicalSlug: `v27b-prep-${TEST_RUN_ID}-${slugSuffix}`,
      category: "framework",
      aliases: [],
    })
    .returning();
  if (!skill) {
    throw new Error(`Failed to create skill ${slugSuffix}`);
  }
  createdSkillIds.push(skill.id);
  return skill;
}

async function createJobFixture(tag: string) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `PrepTech ${TEST_RUN_ID} ${tag}`,
      slug: `preptech-${TEST_RUN_ID}-${tag}`,
      citySlug: "ho-chi-minh",
      companyModel: "product",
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
      title: `Senior Backend Go/TypeScript Engineer ${tag}`,
      slug: `prep-job-${TEST_RUN_ID}-${tag}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      descriptionHtml:
        "<p>Xây dựng hệ thống backend chịu tải cao với TypeScript, PostgreSQL và Kubernetes.</p>",
      status: "published",
      headcount: 2,
      hiredCount: 0,
      contentHash: `hash-${TEST_RUN_ID}-${tag}`,
    })
    .returning();
  if (!job) {
    throw new Error(`Failed to create job ${tag}`);
  }

  const [appliedStage, interviewStage] = await db
    .insert(jobPipelineStages)
    .values([
      {
        jobId: job.id,
        name: "Đã nộp",
        stageType: "applied",
        sortOrder: 0,
        isSystemLocked: true,
      },
      {
        jobId: job.id,
        name: "Phỏng vấn kỹ thuật",
        stageType: "interview",
        sortOrder: 1,
        isSystemLocked: false,
      },
    ])
    .returning();

  const tsSkill = await createTestSkill(`${tag}-ts`, "TypeScript");
  const pgSkill = await createTestSkill(`${tag}-pg`, "PostgreSQL");
  const k8sSkill = await createTestSkill(`${tag}-k8s`, "Kubernetes");

  await db.insert(jobSkills).values([
    { jobId: job.id, skillId: tsSkill.id, requirementType: "must_have" },
    { jobId: job.id, skillId: pgSkill.id, requirementType: "must_have" },
    { jobId: job.id, skillId: k8sSkill.id, requirementType: "must_have" },
  ]);

  return {
    org,
    job,
    appliedStage: appliedStage!,
    interviewStage: interviewStage!,
  };
}

function createValidMockGeminiOutput(): GeminiInterviewPrepOutput {
  return {
    roundSummary:
      "Vòng phỏng vấn tập trung kiểm tra chiều sâu TypeScript, tối ưu truy vấn PostgreSQL và hướng tiếp cận Kubernetes thực tế.",
    focusAreas: [
      {
        topic: "Tối ưu PostgreSQL & indexing",
        tag: "strength",
        rationale: "Kinh nghiệm xử lý transaction và query plan đã xuất hiện rõ trong CV của bạn.",
      },
      {
        topic: "Triển khai Kubernetes cơ bản",
        tag: "gap",
        rationale: "Kỹ năng bắt buộc chưa nêu trong CV; cần chuẩn bị nguyên lý Pod/Deployment/Probe.",
      },
      {
        topic: "Kiến trúc TypeScript chịu lỗi",
        tag: "strength",
        rationale: "Điểm mạnh cốt lõi phù hợp vị trí Senior Backend tại doanh nghiệp sản phẩm.",
      },
    ],
    practiceQuestions: [
      {
        question: "Bạn đã tối ưu một truy vấn PostgreSQL chậm như thế nào bằng EXPLAIN ANALYZE?",
        whyAsked: "Đánh giá năng lực đọc query plan và chọn composite index hợp lý.",
        answerFramework: "Nêu ngữ cảnh bảng lớn -> nút thắt seq scan -> cách tạo index & kết quả latency.",
        pitfallToAvoid: "Chỉ nói thêm index mà không nhắc chi phí ghi và thứ tự cột.",
      },
      {
        question: "Với Kubernetes, sự khác biệt giữa livenessProbe và readinessProbe là gì?",
        whyAsked: "Kiểm tra nền tảng vận hành container khi CV chưa nêu rõ K8s.",
        answerFramework: "Giải thích hành vi restart vs cắt traffic và liên hệ với healthcheck dịch vụ.",
        pitfallToAvoid: "Nhầm lẫn hai loại probe gây vòng lặp restart dây chuyền.",
      },
      {
        question: "Cách bạn xử lý idempotency cho API thanh toán hoặc webhook trong TypeScript?",
        whyAsked: "Kiểm tra tư duy thiết kế API an toàn ở cấp bậc Senior.",
        answerFramework: "Idempotency key + unique constraint + transaction boundary + retry có trần.",
        pitfallToAvoid: "Chỉ kiểm tra trên RAM không dùng khóa bền vững ở DB/Redis.",
      },
      {
        question: "Hãy mô tả một sự cố memory leak hoặc deadlock bạn từng điều tra trên production.",
        whyAsked: "Đánh giá kỹ năng root-cause analysis và phòng ngừa tái diễn.",
        answerFramework: "Triệu chứng -> heap snapshot/lock graph -> nguyên nhân gốc -> regression test.",
        pitfallToAvoid: "Chỉ khởi động lại server mà không tìm gốc lỗi.",
      },
      {
        question: "Bạn cân bằng giữa tốc độ bàn giao và chất lượng code review trong nhóm thế nào?",
        whyAsked: "Đánh giá năng lực phối hợp và tác phong Senior Engineer.",
        answerFramework: "Phân loại rủi ro -> tự động hóa lint/test -> góp ý PR dựa trên dữ liệu.",
        pitfallToAvoid: "Bỏ qua test khi gấp deadline hoặc phản hồi cảm tính.",
      },
    ],
    questionsToAskInterviewer: [
      "Bài toán kỹ thuật ưu tiên nhất của team trong 6 tháng tới là gì?",
      "Quy trình CI/CD và observability hiện tại của hệ thống backend tổ chức ra sao?",
      "Tiêu chí đánh giá thành công cho vị trí này sau 90 ngày đầu tiên là gì?",
    ],
    preparationChecklist: [
      "Kiểm tra micro, camera và đường truyền mạng trước 15 phút.",
      "Ôn lại 2 dự án nổi bật nhất với TypeScript và PostgreSQL kèm số liệu đo lường.",
      "Ôn lại kiến thức nền tảng Kubernetes (Pod, Service, Deployment, Probes).",
      "Chuẩn bị sẵn 3 câu hỏi chuyên sâu để trao đổi ngược với hội đồng.",
    ],
  };
}

beforeEach(() => {
  resetInMemoryRateLimitStore();
});

afterAll(async () => {
  if (createdOrgIds.length > 0) {
    await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
  }
  if (createdSkillIds.length > 0) {
    await db.delete(skills).where(inArray(skills.id, createdSkillIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closeDb();
});

describe("v2.7-B Stage 2B · Post-Invite Personalized Interview Prep", () => {
  it("enforces strict ownership (404) and eligibility gate (403 for applied, cancelled/expired rounds, or rejected)", async () => {
    const owner = await createTestUser("elig-owner");
    const stranger = await createTestUser("elig-stranger");
    const { org, job, appliedStage, interviewStage } = await createJobFixture("elig");

    await setCandidateAiCvConsent({ userId: owner.id, granted: true });
    await setCandidateAiCvConsent({ userId: stranger.id, granted: true });

    // 1. Application in applied stage with no rounds -> 403
    const [appliedApp] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: owner.id,
        currentStageId: appliedStage.id,
        lifecycleState: "active",
        cvVersionNo: 1,
        cvExtractedTextSnapshot: "Senior TypeScript PostgreSQL engineer with 5 years experience.",
      })
      .returning();

    // Stranger cannot access -> 404 APPLICATION_NOT_FOUND
    await expect(
      generateCandidateInterviewPrep(stranger.id, appliedApp!.id)
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "APPLICATION_NOT_FOUND",
    });
    expect(await getCachedInterviewPrep(stranger.id, appliedApp!.id)).toBeNull();

    // Owner at applied stage -> 403 INTERVIEW_PREP_NOT_ELIGIBLE
    await expect(
      generateCandidateInterviewPrep(owner.id, appliedApp!.id)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "INTERVIEW_PREP_NOT_ELIGIBLE",
    });

    // Add cancelled and expired rounds ONLY -> still 403
    await db.insert(interviewRounds).values([
      {
        applicationId: appliedApp!.id,
        roundNumber: 1,
        title: "Vòng bị hủy",
        locationType: "online",
        status: "cancelled",
        icsUid: `ics-cancel-${TEST_RUN_ID}@vnitjobs.me`,
      },
      {
        applicationId: appliedApp!.id,
        roundNumber: 2,
        title: "Vòng hết hạn",
        locationType: "online",
        status: "expired",
        icsUid: `ics-exp-${TEST_RUN_ID}@vnitjobs.me`,
      },
    ]);

    await expect(
      generateCandidateInterviewPrep(owner.id, appliedApp!.id)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "INTERVIEW_PREP_NOT_ELIGIBLE",
    });

    // Rejected application even with interview stage -> 403
    const [rejectedApp] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: owner.id,
        currentStageId: interviewStage.id,
        lifecycleState: "rejected",
        cvVersionNo: 1,
        cvExtractedTextSnapshot: "TypeScript PostgreSQL",
      })
      .returning();

    await expect(
      generateCandidateInterviewPrep(owner.id, rejectedApp!.id)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "INTERVIEW_PREP_NOT_ELIGIBLE",
    });
  });

  it("enforces PDPL ai_cv_processing consent gate and supports inline grantAiConsentNow opt-in", async () => {
    const candidate = await createTestUser("consent");
    const { org, job, interviewStage } = await createJobFixture("consent");

    const [app] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: candidate.id,
        currentStageId: interviewStage.id,
        lifecycleState: "active",
        cvVersionNo: 1,
        cvExtractedTextSnapshot: "5 years building TypeScript and PostgreSQL services.",
      })
      .returning();

    // Missing consent -> 403 AI_CONSENT_REQUIRED
    await expect(generateCandidateInterviewPrep(candidate.id, app!.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "AI_CONSENT_REQUIRED",
    });

    // Grant inline via grantAiConsentNow: true -> logs consent and succeeds
    const mockClient: GeminiInterviewPrepClient = {
      generatePrep: vi.fn().mockResolvedValue(createValidMockGeminiOutput()),
    };
    const result = await generateCandidateInterviewPrep(
      candidate.id,
      app!.id,
      { grantAiConsentNow: true },
      { geminiClient: mockClient }
    );

    expect(result.source).toBe("gemini");
    expect(result.practiceQuestions).toHaveLength(5);
    expect(result.questionsToAskInterviewer).toHaveLength(3);

    const [consentRow] = await db
      .select()
      .from(dataConsentLogs)
      .where(
        and(
          eq(dataConsentLogs.userId, candidate.id),
          eq(dataConsentLogs.consentType, "ai_cv_processing")
        )
      )
      .orderBy(desc(dataConsentLogs.createdAt))
      .limit(1);

    expect(consentRow?.granted).toBe(true);
    expect(consentRow?.targetEntityId).toBe(app!.id);
  });

  it("guarantees ZERO HR data leakage (scorecards, internal events, HR cache, round notes/meetingLink, interviewers) and redacts candidate PII", async () => {
    const candidate = await createTestUser("leak-cand", "Tran Minh Leakage");
    const interviewer = await createTestUser("leak-iv", "CANARY_INTERVIEWER_SECRET_NAME");
    const { org, job, interviewStage } = await createJobFixture("leak");
    await setCandidateAiCvConsent({ userId: candidate.id, granted: true });

    const CANARIES = [
      "CANARY_SCORECARD_STRENGTH_991",
      "CANARY_SCORECARD_CONCERN_992",
      "CANARY_INTERNAL_EVENT_NOTE_993",
      "CANARY_ROUND_NOTES_PLAIN_994",
      "https://meet.google.com/canary-secret-995",
      "Tang 99 Phong Bi Mat CANARY_ADDR_996",
      "CANARY_INTERVIEWER_SECRET_NAME",
      "CANARY_HR_SCREENING_SUMMARY_997",
      "CANARY_HR_INTERVIEW_KIT_998",
    ];

    const [app] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: candidate.id,
        currentStageId: interviewStage.id,
        lifecycleState: "active",
        cvVersionNo: 1,
        cvExtractedTextSnapshot:
          "Tran Minh Leakage | Email: secret.candidate@gmail.com | Phone: 0912345678 | Skills: TypeScript, PostgreSQL",
      })
      .returning();

    const [round] = await db
      .insert(interviewRounds)
      .values({
        applicationId: app!.id,
        stageId: interviewStage.id,
        roundNumber: 1,
        title: "Vòng 1 — Phỏng vấn Kỹ thuật",
        locationType: "online",
        meetingLink: "https://meet.google.com/canary-secret-995",
        locationAddress: "Tang 99 Phong Bi Mat CANARY_ADDR_996",
        notesPlain: "CANARY_ROUND_NOTES_PLAIN_994",
        status: "scheduled",
        icsUid: `ics-leak-${TEST_RUN_ID}@vnitjobs.me`,
      })
      .returning();

    await db.insert(interviewRoundInterviewers).values({
      interviewRoundId: round!.id,
      interviewerUserId: interviewer.id,
    });

    await db.insert(interviewScorecards).values({
      interviewRoundId: round!.id,
      applicationId: app!.id,
      evaluatorUserId: interviewer.id,
      technicalScore: 4,
      problemSolvingScore: 4,
      communicationScore: 5,
      cultureFitScore: 4,
      recommendation: "hire",
      strengthsPlain: "CANARY_SCORECARD_STRENGTH_991",
      concernsPlain: "CANARY_SCORECARD_CONCERN_992",
    });

    await db.insert(applicationEvents).values({
      applicationId: app!.id,
      eventType: "internal_note_added",
      visibility: "internal_only",
      actorUserId: interviewer.id,
      payloadJson: { note: "CANARY_INTERNAL_EVENT_NOTE_993" },
    });

    await db.insert(aiAnalysisCache).values([
      {
        analysisType: "screening_summary",
        cacheKey: `screening_summary:${app!.id}:v1`,
        applicationId: app!.id,
        jobId: job.id,
        cvVersionNo: 1,
        modelName: "gemini-3.5-flash-lite",
        resultJson: { executiveSummary: "CANARY_HR_SCREENING_SUMMARY_997" },
      },
      {
        analysisType: "interview_kit",
        cacheKey: `interview_kit:${app!.id}:v1`,
        applicationId: app!.id,
        jobId: job.id,
        cvVersionNo: 1,
        modelName: "gemini-4-hydrogen",
        resultJson: { questions: [{ question: "CANARY_HR_INTERVIEW_KIT_998" }] },
      },
    ]);

    let capturedPayload: GeminiInterviewPrepPayload | null = null;
    const mockClient: GeminiInterviewPrepClient = {
      generatePrep: vi.fn().mockImplementation(async (payload: GeminiInterviewPrepPayload) => {
        capturedPayload = payload;
        return createValidMockGeminiOutput();
      }),
    };

    const result = await generateCandidateInterviewPrep(
      candidate.id,
      app!.id,
      {},
      { geminiClient: mockClient }
    );

    expect(capturedPayload).not.toBeNull();
    const serializedPayload = JSON.stringify(capturedPayload);
    const serializedResult = JSON.stringify(result);

    for (const canary of CANARIES) {
      expect(serializedPayload).not.toContain(canary);
      expect(serializedResult).not.toContain(canary);
    }

    // Candidate PII must be redacted before sending to Gemini
    expect(serializedPayload).not.toContain("secret.candidate@gmail.com");
    expect(serializedPayload).not.toContain("0912345678");
    expect(serializedPayload).not.toContain("Tran Minh Leakage");
    expect(capturedPayload!.mustHaveMatched).toEqual(
      expect.arrayContaining(["TypeScript", "PostgreSQL"])
    );
    expect(capturedPayload!.mustHaveMissing).toContain("Kubernetes");
  });

  it("performs 1-step Smart 503 -> Lite fallback, persists actual Lite modelName, caches across calls, and invalidates on cvVersionNo bump", async () => {
    const candidate = await createTestUser("fallback-cache");
    const { org, job, interviewStage } = await createJobFixture("fbcache");
    await setCandidateAiCvConsent({ userId: candidate.id, granted: true });

    const [app] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: candidate.id,
        currentStageId: interviewStage.id,
        lifecycleState: "active",
        cvVersionNo: 1,
        cvExtractedTextSnapshot: "Experienced TypeScript and PostgreSQL developer.",
      })
      .returning();

    const calls: GeminiInterviewPrepCallOptions[] = [];
    const smartThenLiteClient: GeminiInterviewPrepClient = {
      generatePrep: vi
        .fn()
        .mockImplementation(
          async (_payload: GeminiInterviewPrepPayload, opts: GeminiInterviewPrepCallOptions) => {
            calls.push(opts);
            if (opts.tier === "smart") {
              const err = new Error("503 Service Unavailable — high demand") as Error & {
                status: number;
              };
              err.status = 503;
              throw err;
            }
            return createValidMockGeminiOutput();
          }
        ),
    };

    const smartModel = resolveGeminiModel("smart");
    const liteModel = resolveGeminiModel("lite");

    const first = await generateCandidateInterviewPrep(
      candidate.id,
      app!.id,
      {},
      { geminiClient: smartThenLiteClient }
    );

    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ model: smartModel, tier: "smart", thinkingLevel: "medium" });
    expect(calls[1]).toMatchObject({ model: liteModel, tier: "lite", thinkingLevel: "low" });
    expect(first.source).toBe("gemini");
    expect(first.modelName).toBe(liteModel);

    // Verify DB cache row stores actual fallback modelName (Lite)
    const [cacheRow] = await db
      .select()
      .from(aiAnalysisCache)
      .where(
        and(
          eq(aiAnalysisCache.applicationId, app!.id),
          eq(aiAnalysisCache.analysisType, "interview_prep")
        )
      )
      .limit(1);
    expect(cacheRow).toBeDefined();
    expect(cacheRow?.modelName).toBe(liteModel);
    expect(cacheRow?.cvVersionNo).toBe(1);

    // Second call returns cached result without calling Gemini
    const cachedViaGenerate = await generateCandidateInterviewPrep(
      candidate.id,
      app!.id,
      {},
      { geminiClient: smartThenLiteClient }
    );
    expect(cachedViaGenerate.source).toBe("cache");
    expect(cachedViaGenerate.modelName).toBe(liteModel);
    expect(calls).toHaveLength(2);

    // SSR helper getCachedInterviewPrep also returns the cached result
    const cachedViaSsr = await getCachedInterviewPrep(candidate.id, app!.id);
    expect(cachedViaSsr?.source).toBe("cache");
    expect(cachedViaSsr?.modelName).toBe(liteModel);

    // Bump cvVersionNo to 2 -> cache key changes, misses v1 cache
    await db
      .update(applications)
      .set({ cvVersionNo: 2 })
      .where(eq(applications.id, app!.id));

    expect(await getCachedInterviewPrep(candidate.id, app!.id)).toBeNull();

    const v2Client: GeminiInterviewPrepClient = {
      generatePrep: vi.fn().mockResolvedValue(createValidMockGeminiOutput()),
    };
    const v2Result = await generateCandidateInterviewPrep(
      candidate.id,
      app!.id,
      {},
      { geminiClient: v2Client }
    );
    expect(v2Result.source).toBe("gemini");
    expect(v2Result.modelName).toBe(smartModel);
  });

  it("returns grounded deterministic fallback on Gemini failure without poison-caching, and enforces rate limit on misses", async () => {
    const candidate = await createTestUser("det-rl");
    const { org, job, interviewStage } = await createJobFixture("detrl");
    await setCandidateAiCvConsent({ userId: candidate.id, granted: true });

    const [app] = await db
      .insert(applications)
      .values({
        jobId: job.id,
        organizationId: org.id,
        candidateUserId: candidate.id,
        currentStageId: interviewStage.id,
        lifecycleState: "active",
        cvVersionNo: 1,
        cvExtractedTextSnapshot: "Backend engineer with TypeScript experience.",
      })
      .returning();

    const failingClient: GeminiInterviewPrepClient = {
      generatePrep: vi.fn().mockRejectedValue(new Error("Upstream network error")),
    };

    const fallback = await generateCandidateInterviewPrep(
      candidate.id,
      app!.id,
      {},
      { geminiClient: failingClient }
    );

    expect(fallback.source).toBe("deterministic_fallback");
    expect(fallback.modelName).toBe(DETERMINISTIC_INTERVIEW_PREP_MODEL);
    expect(fallback.focusAreas.length).toBeGreaterThanOrEqual(3);
    expect(fallback.focusAreas.length).toBeLessThanOrEqual(5);
    expect(fallback.practiceQuestions).toHaveLength(5);
    expect(fallback.questionsToAskInterviewer).toHaveLength(3);
    expect(fallback.preparationChecklist.length).toBeGreaterThanOrEqual(4);
    expect(fallback.preparationChecklist.length).toBeLessThanOrEqual(5);

    // Must NEVER write deterministic fallback to ai_analysis_cache
    const cachedRows = await db
      .select()
      .from(aiAnalysisCache)
      .where(
        and(
          eq(aiAnalysisCache.applicationId, app!.id),
          eq(aiAnalysisCache.analysisType, "interview_prep")
        )
      );
    expect(cachedRows).toHaveLength(0);

    // Exhaust remaining 14 requests of ai_interview_prep (15/hour) -> 16th throws 429
    for (let i = 0; i < 14; i += 1) {
      await generateCandidateInterviewPrep(
        candidate.id,
        app!.id,
        {},
        { geminiClient: failingClient }
      );
    }

    await expect(
      generateCandidateInterviewPrep(
        candidate.id,
        app!.id,
        {},
        { geminiClient: failingClient }
      )
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof InterviewPrepError &&
        err.statusCode === 429 &&
        err.code === "AI_INTERVIEW_PREP_RATE_LIMITED"
    );
  });
});
