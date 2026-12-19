// @vitest-environment node
import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const requestHeaderState = {
  headers: new Headers(),
};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => requestHeaderState.headers),
}));

import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { closeDb, db } from "@/db";
import {
  applications,
  candidateBlockedCompanies,
  candidateProfiles,
  jobPipelineStages,
  jobScreeningQuestions,
  jobSkills,
  jobs,
  members,
  organizations,
  sessions,
  users,
} from "@/db/schema";
import { runSeed } from "@/db/seed";
import { SKILL_ID_BY_SLUG } from "@/db/seed/skills.seed";
import {
  SEED_DEFAULT_PASSWORD,
  SEED_ORG_IDS,
} from "@/db/seed/users-orgs.seed";
import {
  buildDeterministicRejectionDraft,
  draftPoliteRejectionNote,
  draftTalentInviteMessage,
  HrMessageDrafterError,
  type GeminiHrDrafterClient,
  type GeminiRejectionDraftPayload,
  type GeminiTalentInviteDraftPayload,
} from "@/features/ai/hr-message-drafter";
import {
  buildDeterministicKnockoutQuestions,
  generateJdFromBullets,
  suggestKnockoutQuestions,
  validateSuggestedKnockoutQuestion,
  type GeminiJdAssistantClient,
  type GeminiKnockoutClient,
} from "@/features/ai/jd-assistant";
import { AuthGuardError } from "@/features/auth/guards";
import {
  DEFAULT_JOB_PIPELINE_STAGES,
  screeningQuestionInputSchema,
} from "@/features/workspace/jobs/schemas";
import {
  HR_MESSAGE_DRAFT_MAX_CHARS,
  REJECTION_REASON_CODES,
} from "@/lib/constants";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const ORG_SLUG = "techviet-labs";

const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];
const createdJobIds: string[] = [];
const createdApplicationIds: string[] = [];

let recruiterHeaders: Headers;
let techLeadHeaders: Headers;
let crossOrgHeaders: Headers;
let unverifiedOrgHeaders: Headers;
let unverifiedOrgSlug = "";
let crossOrgSlug = "";

let activeJobId = "";
let draftJobId = "";
let activeAppId = "";
let closedAppId = "";
let openCandidateId = "";
let closedCandidateId = "";
let blockedCandidateId = "";

const PII_CANARIES = {
  name: `Nguyen Secret Canary ${TEST_RUN_ID}`,
  email: `secret.canary.${TEST_RUN_ID}@example.com`,
  phone: "0912345678",
  cvText: `CONFIDENTIAL_CV_CANARY_${TEST_RUN_ID}_TEXT`,
};

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

async function signInSeedUser(email: string): Promise<Headers> {
  const response = await authPost(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        email,
        password: SEED_DEFAULT_PASSWORD,
      }),
    })
  );
  expect(response.status).toBe(200);
  const cookie = extractCookieHeader(response);
  return new Headers({ cookie, origin: "http://localhost:3000" });
}

async function signUpTestUser(
  tag: string,
  opts?: { name?: string; email?: string; phone?: string }
) {
  const email = opts?.email ?? `v27b-2c-${TEST_RUN_ID}-${tag}@vnitjobs.me`;
  const password = `StrongPass!${TEST_RUN_ID}88`;
  const name = opts?.name ?? `V27B User ${tag} ${TEST_RUN_ID}`;

  const response = await authPost(
    new Request("http://localhost:3000/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({ email, password, name }),
    })
  );
  expect(response.status).toBe(200);
  const payload = (await response.json()) as {
    user: { id: string; email: string; name: string };
  };
  createdUserIds.push(payload.user.id);

  if (opts?.phone) {
    await db
      .update(users)
      .set({ phone: opts.phone })
      .where(eq(users.id, payload.user.id));
  }

  const cookie = extractCookieHeader(response);
  return {
    user: payload.user,
    headers: new Headers({ cookie, origin: "http://localhost:3000" }),
  };
}

beforeAll(async () => {
  await runSeed();

  recruiterHeaders = await signInSeedUser("recruiter@techviet.vn");
  techLeadHeaders = await signInSeedUser("techlead@techviet.vn");

  // Create a cross-org recruiter + org
  const crossRecruiter = await signUpTestUser("cross-recruiter");
  crossOrgHeaders = crossRecruiter.headers;
  crossOrgSlug = `v27b-cross-org-${TEST_RUN_ID}`;
  const [crossOrg] = await db
    .insert(organizations)
    .values({
      name: `Cross Org ${TEST_RUN_ID}`,
      slug: crossOrgSlug,
      verificationStatus: "verified",
      citySlug: "ho-chi-minh",
    })
    .returning({ id: organizations.id });
  createdOrgIds.push(crossOrg!.id);
  await db.insert(members).values({
    organizationId: crossOrg!.id,
    userId: crossRecruiter.user.id,
    role: "owner",
  });

  // Create an unverified org + owner
  const unverifiedOwner = await signUpTestUser("unverified-owner");
  unverifiedOrgHeaders = unverifiedOwner.headers;
  unverifiedOrgSlug = `v27b-unverified-org-${TEST_RUN_ID}`;
  const [unverifiedOrg] = await db
    .insert(organizations)
    .values({
      name: `Unverified Org ${TEST_RUN_ID}`,
      slug: unverifiedOrgSlug,
      verificationStatus: "unverified",
      citySlug: "ha-noi",
    })
    .returning({ id: organizations.id });
  createdOrgIds.push(unverifiedOrg!.id);
  await db.insert(members).values({
    organizationId: unverifiedOrg!.id,
    userId: unverifiedOwner.user.id,
    role: "owner",
  });

  // Create active published job + draft job under TechViet Labs
  const futureDeadline = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const [activeJob] = await db
    .insert(jobs)
    .values({
      organizationId: SEED_ORG_IDS.techvietLabs,
      slug: `v27b-active-go-job-${TEST_RUN_ID}`,
      title: "Senior Go Backend Engineer",
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 45_000_000,
      salaryMax: 65_000_000,
      isNegotiable: false,
      descriptionHtml: "<p>Build distributed Go microservices with PostgreSQL and Redis.</p>",
      status: "published",
      publishedAt: new Date(),
      deadlineAt: futureDeadline,
      headcount: 2,
      hiredCount: 0,
    })
    .returning({ id: jobs.id });
  activeJobId = activeJob!.id;
  createdJobIds.push(activeJobId);

  const stageRows = await db
    .insert(jobPipelineStages)
    .values(
      DEFAULT_JOB_PIPELINE_STAGES.map((stage) => ({
        jobId: activeJobId,
        name: stage.name,
        stageType: stage.stageType,
        sortOrder: stage.sortOrder,
        isSystemLocked: stage.isSystemLocked,
      }))
    )
    .returning({ id: jobPipelineStages.id, stageType: jobPipelineStages.stageType });

  const screeningStageId = stageRows.find((s) => s.stageType === "screening")!.id;
  const rejectedStageId = stageRows.find((s) => s.stageType === "rejected")!.id;

  const goSkillId = SKILL_ID_BY_SLUG["go"];
  const pgSkillId = SKILL_ID_BY_SLUG["postgresql"];
  if (goSkillId && pgSkillId) {
    await db.insert(jobSkills).values([
      { jobId: activeJobId, skillId: goSkillId, requirementType: "must_have" },
      { jobId: activeJobId, skillId: pgSkillId, requirementType: "must_have" },
    ]);
  }

  const [draftJob] = await db
    .insert(jobs)
    .values({
      organizationId: SEED_ORG_IDS.techvietLabs,
      slug: `v27b-draft-job-${TEST_RUN_ID}`,
      title: "Draft Rust Engineer",
      level: "senior",
      workingForm: "remote",
      citySlug: "ha-noi",
      descriptionHtml: "<p>Draft job not published yet.</p>",
      status: "draft",
      headcount: 1,
    })
    .returning({ id: jobs.id });
  draftJobId = draftJob!.id;
  createdJobIds.push(draftJobId);

  // Create 3 candidates: openToWork, closedToWork, blocked
  const openCandidate = await signUpTestUser("cand-open", {
    name: PII_CANARIES.name,
    email: PII_CANARIES.email,
    phone: PII_CANARIES.phone,
  });
  openCandidateId = openCandidate.user.id;
  await db.insert(candidateProfiles).values({
    userId: openCandidateId,
    headline: `Senior Go & PostgreSQL Engineer (${PII_CANARIES.email})`,
    level: "senior",
    yearsOfExperience: 5,
    preferredWorkingForm: "hybrid",
    openToWork: true,
    skillsJson: [
      { slug: "go", name: "Go", years: 5 },
      { slug: "postgresql", name: "PostgreSQL", years: 4 },
    ],
  });

  const closedCandidate = await signUpTestUser("cand-closed");
  closedCandidateId = closedCandidate.user.id;
  await db.insert(candidateProfiles).values({
    userId: closedCandidateId,
    headline: "Backend Engineer (Closed)",
    level: "middle",
    yearsOfExperience: 3,
    openToWork: false,
    skillsJson: [{ slug: "go", name: "Go", years: 3 }],
  });

  const blockedCandidate = await signUpTestUser("cand-blocked");
  blockedCandidateId = blockedCandidate.user.id;
  await db.insert(candidateProfiles).values({
    userId: blockedCandidateId,
    headline: "Senior Go Engineer (Blocked Org)",
    level: "senior",
    yearsOfExperience: 6,
    openToWork: true,
    skillsJson: [{ slug: "go", name: "Go", years: 6 }],
  });
  await db.insert(candidateBlockedCompanies).values({
    candidateUserId: blockedCandidateId,
    organizationId: SEED_ORG_IDS.techvietLabs,
  });

  // Create active and closed applications for TechViet Labs
  const [activeApp] = await db
    .insert(applications)
    .values({
      jobId: activeJobId,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: openCandidateId,
      currentStageId: screeningStageId,
      lifecycleState: "active",
      cvVersionNo: 1,
      cvExtractedTextSnapshot: PII_CANARIES.cvText,
    })
    .returning({ id: applications.id });
  activeAppId = activeApp!.id;
  createdApplicationIds.push(activeAppId);

  const [closedApp] = await db
    .insert(applications)
    .values({
      jobId: activeJobId,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: closedCandidateId,
      currentStageId: rejectedStageId,
      lifecycleState: "rejected",
      cvVersionNo: 1,
    })
    .returning({ id: applications.id });
  closedAppId = closedApp!.id;
  createdApplicationIds.push(closedAppId);
});

beforeEach(() => {
  resetInMemoryRateLimitStore();
});

afterAll(async () => {
  if (createdApplicationIds.length > 0) {
    await db
      .delete(applications)
      .where(inArray(applications.id, createdApplicationIds));
  }
  if (createdJobIds.length > 0) {
    await db
      .delete(jobScreeningQuestions)
      .where(inArray(jobScreeningQuestions.jobId, createdJobIds));
    await db.delete(jobs).where(inArray(jobs.id, createdJobIds));
  }
  if (createdOrgIds.length > 0) {
    await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(sessions).where(inArray(sessions.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closeDb();
});

describe("Feature 3 — AI Knockout Questions (Piggyback & Standalone)", () => {
  it("piggybacks 2-3 schema-valid knockout questions inside generateJdFromBullets and rejects short_text", async () => {
    const mockJdClient: GeminiJdAssistantClient = {
      async generateJd() {
        return {
          descriptionHtml:
            "<h3>Tổng quan</h3><p>Xây dựng hệ thống backend Go phân tán, tối ưu hiệu năng cao với PostgreSQL và Redis.</p>",
          mustHaveSkillSlugs: ["go", "postgresql"],
          niceToHaveSkillSlugs: ["redis"],
          suggestedBenefits: ["Lương tháng 13", "Bảo hiểm sức khỏe PVI"],
          suggestedKnockoutQuestions: [
            // Invalid short_text must be filtered out!
            {
              questionText: "Hãy mô tả kiến trúc hệ thống bạn từng làm?",
              answerType: "short_text",
              knockoutExpectedAnswer: "microservices",
              rationale: "Không hợp lệ vì là short_text",
            },
            // Valid number knockout
            {
              questionText: "Bạn có bao nhiêu năm kinh nghiệm Go production?",
              answerType: "number",
              knockoutExpectedAnswer: "4",
              rationale: "Đảm bảo thâm niên Senior Go.",
            },
            // Invalid single_choice (expected not in options) must be filtered out!
            {
              questionText: "Bạn chọn khung giờ nào?",
              answerType: "single_choice",
              options: ["Sáng", "Chiều"],
              knockoutExpectedAnswer: "Tối",
              rationale: "Không khớp option",
            },
          ],
        };
      },
    };

    const result = await generateJdFromBullets(
      ORG_SLUG,
      {
        title: "Senior Go Backend Engineer",
        level: "senior",
        workingForm: "hybrid",
        citySlug: "ho-chi-minh",
        bullets: [
          "Xây dựng microservice Go chịu tải cao",
          "Tối ưu truy vấn PostgreSQL và Redis",
          "Review code và mentor các kỹ sư Junior",
        ],
        salaryMin: 45_000_000,
        salaryMax: 65_000_000,
      },
      { headers: recruiterHeaders, geminiClient: mockJdClient, skipRateLimit: true }
    );

    expect(result.source).toBe("gemini");
    expect(result.suggestedKnockoutQuestions).toBeDefined();
    const qs = result.suggestedKnockoutQuestions!;
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs.length).toBeLessThanOrEqual(3);

    // Must keep the valid Gemini number question and top up deterministically (never short_text)
    expect(qs[0]?.questionText).toContain("Go production");
    for (const q of qs) {
      expect(["yes_no", "number", "single_choice"]).toContain(q.answerType);
      expect(q.isKnockout).toBe(true);
      expect(q.isRequired).toBe(true);
      const parsed = screeningQuestionInputSchema.safeParse(q);
      expect(parsed.success).toBe(true);

      // Verify evaluator contract from applications/service.ts:228-239
      if (q.answerType === "yes_no") {
        expect(["yes", "no"]).toContain(q.knockoutExpectedAnswer);
      } else if (q.answerType === "number") {
        const n = Number(q.knockoutExpectedAnswer);
        expect(Number.isInteger(n) && n >= 1 && n <= 20).toBe(true);
      } else if (q.answerType === "single_choice") {
        expect(Array.isArray(q.options) && q.options.length >= 2).toBe(true);
        expect(q.options).toContain(q.knockoutExpectedAnswer);
      }
    }
  });

  it("validates knockout rules strictly and produces deterministic questions across levels/workingForms", () => {
    expect(
      validateSuggestedKnockoutQuestion({
        questionText: "Câu hỏi mở?",
        answerType: "short_text",
        knockoutExpectedAnswer: "abc",
      })
    ).toBeNull();

    const remoteDet = buildDeterministicKnockoutQuestions({
      title: "Middle React Engineer",
      level: "middle",
      workingForm: "remote",
      citySlug: "ha-noi",
      mustHaveSkillNames: ["React", "TypeScript"],
    });
    expect(remoteDet.length).toBe(3);
    for (const q of remoteDet) {
      expect(screeningQuestionInputSchema.safeParse(q).success).toBe(true);
    }
  });

  it("blocks hiring_manager and cross-org members in suggestKnockoutQuestions and excludes existing questions", async () => {
    await expect(
      suggestKnockoutQuestions(
        ORG_SLUG,
        {
          title: "Senior Go Backend Engineer",
          level: "senior",
          workingForm: "hybrid",
          citySlug: "ho-chi-minh",
        },
        { headers: techLeadHeaders, skipRateLimit: true }
      )
    ).rejects.toThrow(AuthGuardError);

    await expect(
      suggestKnockoutQuestions(
        ORG_SLUG,
        {
          title: "Senior Go Backend Engineer",
          level: "senior",
          workingForm: "hybrid",
          citySlug: "ho-chi-minh",
        },
        { headers: crossOrgHeaders, skipRateLimit: true }
      )
    ).rejects.toThrow(AuthGuardError);

    const mockKnockoutClient: GeminiKnockoutClient = {
      async suggestKnockoutQuestions() {
        return {
          questions: [
            {
              questionText: "Bạn có sẵn sàng làm Hybrid tại TP.HCM không?",
              answerType: "yes_no",
              knockoutExpectedAnswer: "yes",
              rationale: "Đảm bảo hình thức làm việc.",
            },
            {
              questionText: "Bạn có thể onboard trong bao lâu?",
              answerType: "single_choice",
              options: ["Trong 30 ngày", "Sau 30 ngày"],
              knockoutExpectedAnswer: "Trong 30 ngày",
              rationale: "Khớp tiến độ dự án.",
            },
          ],
        };
      },
    };

    const standalone = await suggestKnockoutQuestions(
      ORG_SLUG,
      {
        title: "Senior Go Backend Engineer",
        level: "senior",
        workingForm: "hybrid",
        citySlug: "ho-chi-minh",
        mustHaveSkillIds: [SKILL_ID_BY_SLUG["go"]!],
        existingQuestionTexts: ["Bạn có sẵn sàng làm Hybrid tại TP.HCM không?"],
      },
      { headers: recruiterHeaders, geminiClient: mockKnockoutClient, skipRateLimit: true }
    );

    expect(standalone.source).toBe("gemini");
    expect(
      standalone.questions.some(
        (q) => q.questionText === "Bạn có sẵn sàng làm Hybrid tại TP.HCM không?"
      )
    ).toBe(false);
    expect(standalone.questions.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Feature 4 — Polite Rejection & Talent Invite HR Drafter", () => {
  it("blocks hiring_manager, cross-org, and closed applications in draftPoliteRejectionNote", async () => {
    await expect(
      draftPoliteRejectionNote(
        ORG_SLUG,
        {
          applicationId: activeAppId,
          rejectionReasonCode: "skills_mismatch",
          tone: "warm",
        },
        { headers: techLeadHeaders, skipRateLimit: true }
      )
    ).rejects.toThrow(AuthGuardError);

    await expect(
      draftPoliteRejectionNote(
        crossOrgSlug,
        {
          applicationId: activeAppId,
          rejectionReasonCode: "skills_mismatch",
          tone: "warm",
        },
        { headers: crossOrgHeaders, skipRateLimit: true }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    await expect(
      draftPoliteRejectionNote(
        ORG_SLUG,
        {
          applicationId: closedAppId,
          rejectionReasonCode: "position_filled",
          tone: "concise",
        },
        { headers: recruiterHeaders, skipRateLimit: true }
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "APPLICATION_NOT_ACTIVE" });
  });

  it("sends ZERO PII to Gemini in draftPoliteRejectionNote and strips HTML / enforces <= 900 chars", async () => {
    let capturedPayload: GeminiRejectionDraftPayload | null = null;
    const mockClient: GeminiHrDrafterClient = {
      async draftRejection(payload) {
        capturedPayload = payload;
        return {
          messagePlain:
            "<p>Chào [Tên], cảm ơn bạn đã ứng tuyển Senior Go Backend Engineer tại TechViet Labs. Rất tiếc kỹ năng hiện tại chưa khớp nhu cầu dự án.</p>",
        };
      },
    };

    const result = await draftPoliteRejectionNote(
      ORG_SLUG,
      {
        applicationId: activeAppId,
        rejectionReasonCode: "skills_mismatch",
        tone: "constructive",
        hrHint: "Liên hệ hr@example.com hoặc 0912345678 để trao đổi thêm",
      },
      { headers: recruiterHeaders, geminiClient: mockClient, skipRateLimit: true }
    );

    expect(result.source).toBe("gemini");
    expect(result.redactedPiiApplied).toBe(true);
    expect(result.messagePlain.length).toBeLessThanOrEqual(HR_MESSAGE_DRAFT_MAX_CHARS);
    expect(result.messagePlain).not.toMatch(/<\/?[a-z][^>]*>/i);
    expect(result.messagePlain).not.toContain("[Tên]");

    const serializedPayload = JSON.stringify(capturedPayload);
    expect(serializedPayload).not.toContain(PII_CANARIES.name);
    expect(serializedPayload).not.toContain(PII_CANARIES.email);
    expect(serializedPayload).not.toContain(PII_CANARIES.phone);
    expect(serializedPayload).not.toContain(PII_CANARIES.cvText);
    expect(serializedPayload).not.toContain("hr@example.com");
    expect(serializedPayload).not.toContain("0912345678");
  });

  it("produces polite plain-text deterministic drafts <= 900 chars for all 7 REJECTION_REASON_CODES", () => {
    for (const reasonCode of REJECTION_REASON_CODES) {
      for (const tone of ["warm", "concise", "constructive"] as const) {
        const draft = buildDeterministicRejectionDraft({
          organizationName: "TechViet Labs",
          jobTitle: "Senior Go Backend Engineer",
          currentStageName: "Phỏng vấn kỹ thuật",
          rejectionReasonCode: reasonCode,
          tone,
        });
        expect(draft.length).toBeGreaterThanOrEqual(40);
        expect(draft.length).toBeLessThanOrEqual(HR_MESSAGE_DRAFT_MAX_CHARS);
        expect(draft).not.toMatch(/<\/?[a-z][^>]*>/i);
        expect(draft).toContain("Chào bạn,");
      }
    }
  });

  it("enforces verified org, active job, RBAC, anti-oracle 404 CANDIDATE_UNAVAILABLE, and ZERO PII in draftTalentInviteMessage", async () => {
    // 1. Blocks hiring_manager
    await expect(
      draftTalentInviteMessage(
        ORG_SLUG,
        { candidateUserId: openCandidateId, jobId: activeJobId, tone: "friendly" },
        { headers: techLeadHeaders, skipRateLimit: true }
      )
    ).rejects.toThrow(AuthGuardError);

    // 2. Blocks unverified org
    await expect(
      draftTalentInviteMessage(
        unverifiedOrgSlug,
        { candidateUserId: openCandidateId, jobId: activeJobId, tone: "friendly" },
        { headers: unverifiedOrgHeaders, skipRateLimit: true }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "ORG_NOT_VERIFIED" });

    // 3. Blocks draft/inactive job
    await expect(
      draftTalentInviteMessage(
        ORG_SLUG,
        { candidateUserId: openCandidateId, jobId: draftJobId, tone: "friendly" },
        { headers: recruiterHeaders, skipRateLimit: true }
      )
    ).rejects.toMatchObject({ statusCode: 404, code: "JOB_NOT_ACTIVE" });

    // 4. Anti-oracle: identical 404 CANDIDATE_UNAVAILABLE for closed-to-work AND blocked candidate
    let closedErr: HrMessageDrafterError | null = null;
    try {
      await draftTalentInviteMessage(
        ORG_SLUG,
        { candidateUserId: closedCandidateId, jobId: activeJobId, tone: "direct" },
        { headers: recruiterHeaders, skipRateLimit: true }
      );
    } catch (err) {
      closedErr = err as HrMessageDrafterError;
    }

    let blockedErr: HrMessageDrafterError | null = null;
    try {
      await draftTalentInviteMessage(
        ORG_SLUG,
        { candidateUserId: blockedCandidateId, jobId: activeJobId, tone: "direct" },
        { headers: recruiterHeaders, skipRateLimit: true }
      );
    } catch (err) {
      blockedErr = err as HrMessageDrafterError;
    }

    expect(closedErr).toBeInstanceOf(HrMessageDrafterError);
    expect(blockedErr).toBeInstanceOf(HrMessageDrafterError);
    expect(closedErr?.statusCode).toBe(404);
    expect(blockedErr?.statusCode).toBe(404);
    expect(closedErr?.code).toBe("CANDIDATE_UNAVAILABLE");
    expect(blockedErr?.code).toBe("CANDIDATE_UNAVAILABLE");
    expect(closedErr?.message).toBe(blockedErr?.message);

    // 5. Happy path with mock Gemini: ZERO PII in payload, greeting "Chào bạn,", <= 900 chars
    let capturedInvitePayload: GeminiTalentInviteDraftPayload | null = null;
    const mockInviteClient: GeminiHrDrafterClient = {
      async draftTalentInvite(payload) {
        capturedInvitePayload = payload;
        return {
          messagePlain:
            "Chào bạn, TechViet Labs rất ấn tượng với kinh nghiệm Go và PostgreSQL của bạn. Mời bạn tìm hiểu vị trí Senior Go Backend Engineer (Hybrid TP.HCM).",
        };
      },
    };

    const inviteRes = await draftTalentInviteMessage(
      ORG_SLUG,
      { candidateUserId: openCandidateId, jobId: activeJobId, tone: "executive" },
      { headers: recruiterHeaders, geminiClient: mockInviteClient, skipRateLimit: true }
    );

    expect(inviteRes.source).toBe("gemini");
    expect(inviteRes.redactedPiiApplied).toBe(true);
    expect(inviteRes.messagePlain).toContain("Chào bạn,");
    expect(inviteRes.messagePlain.length).toBeLessThanOrEqual(HR_MESSAGE_DRAFT_MAX_CHARS);

    const serializedInvite = JSON.stringify(capturedInvitePayload);
    expect(serializedInvite).not.toContain(PII_CANARIES.name);
    expect(serializedInvite).not.toContain(PII_CANARIES.email);
    expect(serializedInvite).not.toContain(PII_CANARIES.phone);
    expect(capturedInvitePayload!.matchedSkills).toContain("Go");
    expect(capturedInvitePayload!.matchedSkills).toContain("PostgreSQL");
  });
});
