// @vitest-environment node
import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const requestHeaderState = {
  headers: new Headers(),
};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => requestHeaderState.headers),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { closeDb, db } from "@/db";
import {
  applicationEvents,
  applications,
  candidateBlockedCompanies,
  candidateBlockedDomains,
  candidateCvs,
  candidateProfiles,
  dataConsentLogs,
  jobPipelineStages,
  jobs,
  members,
  notifications,
  organizations,
  talentInvites,
  users,
} from "@/db/schema";
import { SEED_ORG_IDS, SEED_USER_IDS } from "@/db/seed/users-orgs.seed";
import { requireOrgMember } from "@/features/auth/guards";
import {
  acceptTalentInviteAction,
  cancelTalentInviteAction,
  declineTalentInviteAction,
  sendTalentInviteAction,
} from "@/features/talent-pool/actions";
import {
  listCandidateTalentInvites,
  listOrgSentTalentInvites,
  searchAnonymizedTalentPool,
} from "@/features/talent-pool/queries";
import {
  acceptTalentInvite,
  sendTalentInvite,
  TALENT_POOL_ROLES,
  TalentPoolServiceError,
} from "@/features/talent-pool/service";
import * as mailModule from "@/lib/mail";
import { deletePrivateObject, getPrivateObject, putPrivateObject } from "@/lib/storage";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];
const createdStorageKeys: string[] = [];

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

function setActiveRequestHeaders(headers: Headers): void {
  requestHeaderState.headers = headers;
}

async function signUpTestUser(tag: string, options?: { name?: string; phone?: string }) {
  const email = `m3-tp-${TEST_RUN_ID}-${tag}@vnitjobs.me`;
  const password = `StrongPass!${TEST_RUN_ID}99`;
  const fullName = options?.name ?? `M3 Talent ${tag} ${TEST_RUN_ID}`;

  const response = await authPost(
    new Request("http://localhost:3000/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        email,
        password,
        name: fullName,
      }),
    })
  );

  expect(response.status).toBe(200);
  const payload = (await response.json()) as {
    user: { id: string; email: string; name: string };
  };
  createdUserIds.push(payload.user.id);

  if (options?.phone) {
    await db.update(users).set({ phone: options.phone }).where(eq(users.id, payload.user.id));
  }

  const cookieHeader = extractCookieHeader(response);
  expect(cookieHeader).toContain("better-auth.session_token=");

  return {
    user: { ...payload.user, phone: options?.phone ?? null },
    headers: new Headers({
      cookie: cookieHeader,
      "x-forwarded-for": "203.113.152.42",
      "user-agent": "Vitest-M3-TalentPool/1.0",
    }),
  };
}

async function createTestOrg(params: {
  tag: string;
  verificationStatus?: "unverified" | "pending" | "verified" | "rejected" | "suspended";
  verifiedEmailDomains?: string[];
  websiteUrl?: string;
  dailyTalentInviteCap?: number;
}) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `TalentPool Org ${params.tag} ${TEST_RUN_ID}`,
      slug: `tp-org-${TEST_RUN_ID}-${params.tag}`,
      verificationStatus: params.verificationStatus ?? "verified",
      verifiedEmailDomains: params.verifiedEmailDomains ?? [],
      websiteUrl: params.websiteUrl ?? null,
      dailyTalentInviteCap: params.dailyTalentInviteCap ?? 10,
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create test org ${params.tag}`);
  }
  createdOrgIds.push(org.id);
  return org;
}

async function createTestJob(params: {
  orgId: string;
  createdByUserId: string;
  tag: string;
  status?: "draft" | "published" | "paused" | "closed_manual";
  deadlineAt?: Date;
}) {
  const [job] = await db
    .insert(jobs)
    .values({
      organizationId: params.orgId,
      createdByUserId: params.createdByUserId,
      title: `Senior TypeScript Engineer ${params.tag}`,
      slug: `tp-job-${TEST_RUN_ID}-${params.tag}-${crypto.randomUUID().slice(0, 6)}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 40_000_000,
      salaryMax: 60_000_000,
      isNegotiable: false,
      salaryMinVndGrossEquiv: 40_000_000,
      salaryMaxVndGrossEquiv: 60_000_000,
      benefits: ["Lương tháng 13"],
      descriptionHtml: "<p>Xây dựng nền tảng tuyển dụng IT minh bạch tại Việt Nam.</p>",
      headcount: 2,
      hiredCount: 0,
      status: params.status ?? "published",
      publishedAt: new Date(),
      firstPublishedAt: new Date(),
      deadlineAt: params.deadlineAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    })
    .returning();

  if (!job) {
    throw new Error(`Failed to create test job ${params.tag}`);
  }

  const [appliedStage] = await db
    .insert(jobPipelineStages)
    .values([
      { jobId: job.id, name: "Ứng tuyển", stageType: "applied", sortOrder: 0, isSystemLocked: true },
      { jobId: job.id, name: "Sàng lọc CV", stageType: "screening", sortOrder: 1, isSystemLocked: false },
    ])
    .returning({ id: jobPipelineStages.id, stageType: jobPipelineStages.stageType });

  return { job, appliedStageId: appliedStage?.id ?? null };
}

async function seedCandidateProfile(params: {
  userId: string;
  openToWork?: boolean;
  headline?: string;
  level?: "junior" | "middle" | "senior" | "lead";
  yearsOfExperience?: number;
  expectedSalaryVndGross?: number;
  preferredCitySlug?: string;
  preferredWorkingForm?: "onsite" | "hybrid" | "remote";
  skillsJson?: Record<string, unknown>[];
  githubUrl?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
}) {
  await db
    .insert(candidateProfiles)
    .values({
      userId: params.userId,
      openToWork: params.openToWork ?? true,
      headline: params.headline ?? `Senior Backend Engineer · Go / PostgreSQL (${TEST_RUN_ID})`,
      level: params.level ?? "senior",
      yearsOfExperience: params.yearsOfExperience ?? 5,
      bio: `Kỹ sư phần mềm có kinh nghiệm xây dựng hệ thống phân tán (${TEST_RUN_ID}).`,
      expectedSalaryVndGross: params.expectedSalaryVndGross ?? 48_000_000,
      preferredCitySlug: params.preferredCitySlug ?? "ho-chi-minh",
      preferredWorkingForm: params.preferredWorkingForm ?? "hybrid",
      noticePeriod: "30 ngày",
      skillsJson: params.skillsJson ?? [
        { slug: "typescript", level: "expert", years: 5 },
        { slug: "postgresql", level: "advanced", years: 4 },
      ],
      githubUrl: params.githubUrl ?? `https://github.com/secret-${TEST_RUN_ID}-${params.userId.slice(0, 6)}`,
      linkedinUrl: params.linkedinUrl ?? `https://linkedin.com/in/secret-${TEST_RUN_ID}`,
      portfolioUrl: params.portfolioUrl ?? `https://secret-portfolio-${TEST_RUN_ID}.dev`,
      profileCompletenessScore: 85,
    })
    .onConflictDoNothing();
}

async function seedCandidateCv(userId: string, tag: string) {
  const storageKey = `test-cv/${TEST_RUN_ID}/${userId}/${tag}.pdf`;
  const pdfBytes = Buffer.from(`%PDF-1.4\n% Test CV ${tag}\n%%EOF\n`, "utf8");
  const sha256Hash = crypto.createHash("sha256").update(pdfBytes).digest("hex");

  await putPrivateObject(storageKey, pdfBytes, "application/pdf");
  createdStorageKeys.push(storageKey);

  const [cv] = await db
    .insert(candidateCvs)
    .values({
      candidateUserId: userId,
      label: `CV ${tag}`,
      source: "uploaded_pdf",
      storageKey,
      originalFilename: `cv-${tag}.pdf`,
      fileSizeBytes: pdfBytes.length,
      sha256Hash,
      extractedText: "TypeScript Next.js PostgreSQL 5 years experience",
      isDefault: true,
    })
    .returning();

  if (!cv) {
    throw new Error(`Failed to seed CV ${tag}`);
  }
  return cv;
}

describe("Milestone 3 · Task 3: Opt-In Talent Pool Search, Daily Cap & Accept ACID TX", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    // Clean up any snapshot objects created during accept tests
    if (createdOrgIds.length > 0) {
      const createdApps = await db
        .select({ cvSnapshotStorageKey: applications.cvSnapshotStorageKey })
        .from(applications)
        .where(inArray(applications.organizationId, createdOrgIds));
      for (const app of createdApps) {
        if (app.cvSnapshotStorageKey) {
          createdStorageKeys.push(app.cvSnapshotStorageKey);
        }
      }
    }

    for (const key of createdStorageKeys) {
      await deletePrivateObject(key).catch(() => undefined);
    }

    if (createdUserIds.length > 0) {
      await db.delete(notifications).where(inArray(notifications.userId, createdUserIds));
      await db.delete(dataConsentLogs).where(inArray(dataConsentLogs.userId, createdUserIds));
    }
    if (createdOrgIds.length > 0) {
      await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDb();
  });

  describe("1. URL-Scoped RBAC & Verified Organization Gate", () => {
    it("blocks hiring_manager with 403 and unverified orgs with 403 ORG_NOT_VERIFIED", async () => {
      expect(TALENT_POOL_ROLES).toEqual(["owner", "company_admin", "recruiter"]);

      const hmUser = await signUpTestUser("rbac-hm");
      const pendingOwner = await signUpTestUser("rbac-pending-owner");
      const verifiedRecruiter = await signUpTestUser("rbac-recruiter");
      const openCandidate = await signUpTestUser("rbac-candidate");

      await seedCandidateProfile({ userId: openCandidate.user.id, openToWork: true });

      const verifiedOrg = await createTestOrg({
        tag: "rbac-verified",
        verificationStatus: "verified",
        verifiedEmailDomains: [`rbac-v-${TEST_RUN_ID}.vn`],
      });
      const pendingOrg = await createTestOrg({
        tag: "rbac-pending",
        verificationStatus: "pending",
      });

      await db.insert(members).values([
        { organizationId: verifiedOrg.id, userId: hmUser.user.id, role: "hiring_manager" },
        { organizationId: verifiedOrg.id, userId: verifiedRecruiter.user.id, role: "recruiter" },
        { organizationId: pendingOrg.id, userId: pendingOwner.user.id, role: "owner" },
      ]);

      const { job: activeJob } = await createTestJob({
        orgId: verifiedOrg.id,
        createdByUserId: verifiedRecruiter.user.id,
        tag: "rbac-active",
      });
      const { job: draftJob } = await createTestJob({
        orgId: verifiedOrg.id,
        createdByUserId: verifiedRecruiter.user.id,
        tag: "rbac-draft",
        status: "draft",
      });

      // Hiring manager gets 403 on searchAnonymizedTalentPool & sendTalentInviteAction
      const hmCtx = await requireOrgMember(verifiedOrg.slug, undefined, {
        headers: hmUser.headers,
      });
      await expect(searchAnonymizedTalentPool(hmCtx)).rejects.toMatchObject({
        statusCode: 403,
        code: "FORBIDDEN",
      });

      setActiveRequestHeaders(hmUser.headers);
      const hmInviteRes = await sendTalentInviteAction(verifiedOrg.slug, {
        candidateUserId: openCandidate.user.id,
        jobId: activeJob.id,
        messagePlain: "Mời bạn tham gia phỏng vấn kỹ thuật.",
      });
      expect(hmInviteRes.ok).toBe(false);
      if (!hmInviteRes.ok) {
        expect(hmInviteRes.statusCode).toBe(403);
      }

      // Unverified (pending) org gets 403 ORG_NOT_VERIFIED on search and send invite
      const pendingCtx = await requireOrgMember(pendingOrg.slug, TALENT_POOL_ROLES, {
        headers: pendingOwner.headers,
      });
      await expect(searchAnonymizedTalentPool(pendingCtx)).rejects.toMatchObject({
        statusCode: 403,
        code: "ORG_NOT_VERIFIED",
      });

      setActiveRequestHeaders(pendingOwner.headers);
      const pendingInviteRes = await sendTalentInviteAction(pendingOrg.slug, {
        candidateUserId: openCandidate.user.id,
        jobId: activeJob.id,
        messagePlain: "Lời mời từ công ty chưa xác thực.",
      });
      expect(pendingInviteRes.ok).toBe(false);
      if (!pendingInviteRes.ok) {
        expect(pendingInviteRes.statusCode).toBe(403);
        expect(pendingInviteRes.code).toBe("ORG_NOT_VERIFIED");
      }

      // Also verify seeded pending org (hanoi-ai-labs) if pendingOwner is added as recruiter
      await db.insert(members).values({
        organizationId: SEED_ORG_IDS.hanoiAiLabs,
        userId: pendingOwner.user.id,
        role: "recruiter",
      });
      const hanoiCtx = await requireOrgMember("hanoi-ai-labs", TALENT_POOL_ROLES, {
        headers: pendingOwner.headers,
      });
      await expect(searchAnonymizedTalentPool(hanoiCtx)).rejects.toMatchObject({
        statusCode: 403,
        code: "ORG_NOT_VERIFIED",
      });

      // Draft job cannot be used as target job for invite
      setActiveRequestHeaders(verifiedRecruiter.headers);
      const draftJobRes = await sendTalentInviteAction(verifiedOrg.slug, {
        candidateUserId: openCandidate.user.id,
        jobId: draftJob.id,
        messagePlain: "Mời ứng tuyển vào tin nháp.",
      });
      expect(draftJobRes.ok).toBe(false);
      if (!draftJobRes.ok) {
        expect(draftJobRes.statusCode).toBe(400);
        expect(draftJobRes.code).toBe("JOB_NOT_ACTIVE");
      }
    });
  });

  describe("2. Zero-PII Anonymized Search, NOT EXISTS Privacy Exclusion & Anti-Oracle 404", () => {
    it("excludes all PII, hides candidates blocked by org ID or domain, and returns generic 404 CANDIDATE_UNAVAILABLE", async () => {
      const recruiter = await signUpTestUser("priv-recruiter");
      const visibleCandidate = await signUpTestUser("priv-visible", {
        name: "Trần Bảo Toàn Bí Mật",
        phone: "+84919888777",
      });
      const blockedByIdCandidate = await signUpTestUser("priv-block-id", {
        name: "Phạm Ẩn Theo ID",
        phone: "+84919111222",
      });
      const blockedByDomainCandidate = await signUpTestUser("priv-block-domain", {
        name: "Lê Ẩn Theo Domain",
        phone: "+84919333444",
      });
      const closedCandidate = await signUpTestUser("priv-closed", {
        name: "Đỗ Không Mở Tìm Việc",
      });

      const corpDomain = `privcorp-${TEST_RUN_ID}.vn`;
      const org = await createTestOrg({
        tag: "priv",
        verificationStatus: "verified",
        verifiedEmailDomains: [corpDomain],
        websiteUrl: `https://www.${corpDomain}`,
      });

      await db.insert(members).values({
        organizationId: org.id,
        userId: recruiter.user.id,
        role: "recruiter",
        workEmail: `hr@${corpDomain}`,
        workEmailDomain: corpDomain,
      });

      const { job } = await createTestJob({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "priv-job",
      });

      await seedCandidateProfile({
        userId: visibleCandidate.user.id,
        openToWork: true,
        headline: `Staff Rust & TypeScript Engineer ${TEST_RUN_ID}`,
        level: "senior",
        expectedSalaryVndGross: 52_000_000,
        preferredCitySlug: "ho-chi-minh",
        preferredWorkingForm: "remote",
        skillsJson: [
          { slug: "typescript", level: "expert", years: 5 },
          { slug: "rust", level: "advanced", years: 3 },
        ],
      });
      await seedCandidateProfile({
        userId: blockedByIdCandidate.user.id,
        openToWork: true,
        headline: `Staff Rust & TypeScript Engineer ${TEST_RUN_ID}`,
        level: "senior",
      });
      await seedCandidateProfile({
        userId: blockedByDomainCandidate.user.id,
        openToWork: true,
        headline: `Staff Rust & TypeScript Engineer ${TEST_RUN_ID}`,
        level: "senior",
      });
      await seedCandidateProfile({
        userId: closedCandidate.user.id,
        openToWork: false,
        headline: `Staff Rust & TypeScript Engineer ${TEST_RUN_ID}`,
      });

      // Candidate A blocks org by ID; Candidate B blocks org by domain
      await db.insert(candidateBlockedCompanies).values({
        candidateUserId: blockedByIdCandidate.user.id,
        organizationId: org.id,
      });
      await db.insert(candidateBlockedDomains).values({
        candidateUserId: blockedByDomainCandidate.user.id,
        emailDomain: corpDomain,
      });

      const ctx = await requireOrgMember(org.slug, TALENT_POOL_ROLES, {
        headers: recruiter.headers,
      });

      // 1) Broad search returns seeded open_to_work candidates (devMinh, devLinh) and zero PII
      const broadResult = await searchAnonymizedTalentPool(ctx, { pageSize: 50 });
      const broadIds = broadResult.items.map((item) => item.candidateId);
      expect(broadIds).toContain(SEED_USER_IDS.devMinh);
      expect(broadIds).toContain(SEED_USER_IDS.devLinh);
      expect(broadIds).toContain(visibleCandidate.user.id);
      expect(broadIds).not.toContain(blockedByIdCandidate.user.id);
      expect(broadIds).not.toContain(blockedByDomainCandidate.user.id);
      expect(broadIds).not.toContain(closedCandidate.user.id);
      expect(broadResult.dailyQuota).toEqual({ used: 0, cap: 10, remaining: 10 });

      // 2) Filtered search verifies ZERO PII anywhere in serialized JSON
      const filteredResult = await searchAnonymizedTalentPool(ctx, {
        q: TEST_RUN_ID,
        skill: "rust",
        workingForm: "remote",
        maxSalaryVndGross: 60_000_000,
      });
      expect(filteredResult.items).toHaveLength(1);
      expect(filteredResult.items[0]?.candidateId).toBe(visibleCandidate.user.id);
      expect(filteredResult.items[0]?.anonymizedLabel).toMatch(/^Ứng viên #[0-9A-F]{6}$/);

      const serialized = JSON.stringify(broadResult);
      expect(serialized).not.toContain("dev.minh@example.com");
      expect(serialized).not.toContain("Nguyễn Đức Minh");
      expect(serialized).not.toContain("+84901000005");
      expect(serialized).not.toContain("github.com/devminh-vn");
      expect(serialized).not.toContain("linkedin.com/in/devminh-vn");
      expect(serialized).not.toContain("devminh.vn");
      expect(serialized).not.toContain(visibleCandidate.user.email);
      expect(serialized).not.toContain("Trần Bảo Toàn Bí Mật");
      expect(serialized).not.toContain("+84919888777");
      expect(serialized).not.toContain(`secret-portfolio-${TEST_RUN_ID}`);

      // 3) Anti-oracle check: direct sendTalentInvite to blocked-by-ID, blocked-by-domain,
      // closed-to-work, and non-existent UUID ALL return identical 404 CANDIDATE_UNAVAILABLE
      const targetIds = [
        blockedByIdCandidate.user.id,
        blockedByDomainCandidate.user.id,
        closedCandidate.user.id,
        crypto.randomUUID(),
      ];

      const errorSnapshots: Array<{ statusCode: number; code: string; message: string }> = [];
      for (const candidateUserId of targetIds) {
        try {
          await sendTalentInvite(ctx, {
            candidateUserId,
            jobId: job.id,
            messagePlain: "Xin chào, công ty muốn mời bạn ứng tuyển vị trí Senior.",
          });
          throw new Error("Expected CANDIDATE_UNAVAILABLE error");
        } catch (error) {
          expect(error).toBeInstanceOf(TalentPoolServiceError);
          const tpError = error as TalentPoolServiceError;
          errorSnapshots.push({
            statusCode: tpError.statusCode,
            code: tpError.code,
            message: tpError.message,
          });
        }
      }

      for (const snap of errorSnapshots) {
        expect(snap.statusCode).toBe(404);
        expect(snap.code).toBe("CANDIDATE_UNAVAILABLE");
        expect(snap.message).toBe(errorSnapshots[0]?.message);
      }
    });
  });

  describe("3. Daily Quota Cap (Asia/Ho_Chi_Minh), Duplicate Pending, 14d Lazy Expiry & 30d Cooldown", () => {
    it("enforces dailyTalentInviteCap = 2 under concurrency and resets next VN calendar day", async () => {
      const owner = await signUpTestUser("cap-owner");
      const cand1 = await signUpTestUser("cap-c1");
      const cand2 = await signUpTestUser("cap-c2");
      const cand3 = await signUpTestUser("cap-c3");

      await Promise.all([
        seedCandidateProfile({ userId: cand1.user.id }),
        seedCandidateProfile({ userId: cand2.user.id }),
        seedCandidateProfile({ userId: cand3.user.id }),
      ]);

      const org = await createTestOrg({
        tag: "cap",
        verificationStatus: "verified",
        dailyTalentInviteCap: 2,
      });

      await db.insert(members).values({
        organizationId: org.id,
        userId: owner.user.id,
        role: "owner",
      });

      const { job } = await createTestJob({
        orgId: org.id,
        createdByUserId: owner.user.id,
        tag: "cap-job",
      });

      const ctx = await requireOrgMember(org.slug, TALENT_POOL_ROLES, { headers: owner.headers });
      // 2026-06-15 23:30 Asia/Ho_Chi_Minh = 2026-06-15T16:30:00Z
      const dayOneVn = new Date("2026-06-15T16:30:00Z");

      const results = await Promise.allSettled([
        sendTalentInvite(
          ctx,
          { candidateUserId: cand1.user.id, jobId: job.id, messagePlain: "Mời bạn ứng tuyển vòng 1." },
          { now: dayOneVn }
        ),
        sendTalentInvite(
          ctx,
          { candidateUserId: cand2.user.id, jobId: job.id, messagePlain: "Mời bạn ứng tuyển vòng 2." },
          { now: dayOneVn }
        ),
        sendTalentInvite(
          ctx,
          { candidateUserId: cand3.user.id, jobId: job.id, messagePlain: "Mời bạn ứng tuyển vòng 3." },
          { now: dayOneVn }
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter(
        (r): r is PromiseRejectedResult => r.status === "rejected"
      );

      expect(fulfilled).toHaveLength(2);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(TalentPoolServiceError);
      expect((rejected[0]?.reason as TalentPoolServiceError).statusCode).toBe(429);
      expect((rejected[0]?.reason as TalentPoolServiceError).code).toBe("DAILY_INVITE_CAP_REACHED");

      // 45 minutes later = 2026-06-16 00:15 Asia/Ho_Chi_Minh -> new calendar day!
      const dayTwoVn = new Date("2026-06-15T17:15:00Z");
      const searchDayTwo = await searchAnonymizedTalentPool(ctx, {}, { now: dayTwoVn });
      expect(searchDayTwo.dailyQuota).toEqual({ used: 0, cap: 2, remaining: 2 });
    });

    it("enforces duplicate pending rejection, 14d lazy expiry, HR cancel, and 30d decline/expiry cooldown", async () => {
      const recruiter = await signUpTestUser("cd-recruiter");
      const cand = await signUpTestUser("cd-cand");
      await seedCandidateProfile({ userId: cand.user.id });

      const org = await createTestOrg({
        tag: "cooldown",
        verificationStatus: "verified",
        dailyTalentInviteCap: 10,
      });

      await db.insert(members).values({
        organizationId: org.id,
        userId: recruiter.user.id,
        role: "recruiter",
      });

      const { job } = await createTestJob({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "cd-job",
      });

      // 1) Send first invite -> succeeds
      setActiveRequestHeaders(recruiter.headers);
      const firstSend = await sendTalentInviteAction(org.slug, {
        candidateUserId: cand.user.id,
        jobId: job.id,
        messagePlain: "Mời bạn trao đổi về vị trí Senior Fullstack.",
      });
      expect(firstSend.ok).toBe(true);
      if (!firstSend.ok) return;

      // 2) Duplicate pending invite fails with 409 INVITE_ALREADY_PENDING
      const dupSend = await sendTalentInviteAction(org.slug, {
        candidateUserId: cand.user.id,
        jobId: job.id,
        messagePlain: "Gửi trùng lời mời khi đang pending.",
      });
      expect(dupSend.ok).toBe(false);
      if (!dupSend.ok) {
        expect(dupSend.statusCode).toBe(409);
        expect(dupSend.code).toBe("INVITE_ALREADY_PENDING");
      }

      // 3) HR cancels pending invite -> transitions to cancelled_by_employer (no 30d cooldown)
      const cancelRes = await cancelTalentInviteAction(org.slug, firstSend.result.inviteId);
      expect(cancelRes.ok).toBe(true);
      if (cancelRes.ok) {
        expect(cancelRes.result.status).toBe("cancelled_by_employer");
      }

      // 4) Re-invite succeeds immediately after employer cancel
      const secondSend = await sendTalentInviteAction(org.slug, {
        candidateUserId: cand.user.id,
        jobId: job.id,
        messagePlain: "Gửi lại lời mời sau khi điều chỉnh mô tả.",
      });
      expect(secondSend.ok).toBe(true);
      if (!secondSend.ok) return;

      // 5) Candidate declines -> immediate re-invite fails with 409 INVITE_COOLDOWN_ACTIVE
      setActiveRequestHeaders(cand.headers);
      const declineRes = await declineTalentInviteAction(secondSend.result.inviteId);
      expect(declineRes.ok).toBe(true);
      if (declineRes.ok) {
        expect(declineRes.result.status).toBe("declined");
      }

      setActiveRequestHeaders(recruiter.headers);
      const blockedByDeclineCooldown = await sendTalentInviteAction(org.slug, {
        candidateUserId: cand.user.id,
        jobId: job.id,
        messagePlain: "Thử gửi lại trong 30 ngày cooldown.",
      });
      expect(blockedByDeclineCooldown.ok).toBe(false);
      if (!blockedByDeclineCooldown.ok) {
        expect(blockedByDeclineCooldown.statusCode).toBe(409);
        expect(blockedByDeclineCooldown.code).toBe("INVITE_COOLDOWN_ACTIVE");
      }

      // 6) Backdate declined invite respondedAt to 31 days ago -> re-invite succeeds!
      const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
      await db
        .update(talentInvites)
        .set({ respondedAt: thirtyOneDaysAgo })
        .where(eq(talentInvites.id, secondSend.result.inviteId));

      const thirdSend = await sendTalentInviteAction(org.slug, {
        candidateUserId: cand.user.id,
        jobId: job.id,
        messagePlain: "Gửi lại lời mời sau 31 ngày.",
      });
      expect(thirdSend.ok).toBe(true);
      if (!thirdSend.ok) return;

      // 7) 14-day lazy expiry: backdate expiresAt to 1 hour ago -> transitions to expired
      // AND persists expired status even while enforcing 30d cooldown!
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      await db
        .update(talentInvites)
        .set({ expiresAt: oneHourAgo })
        .where(eq(talentInvites.id, thirdSend.result.inviteId));

      const afterExpirySend = await sendTalentInviteAction(org.slug, {
        candidateUserId: cand.user.id,
        jobId: job.id,
        messagePlain: "Thử gửi sau khi lời mời trước vừa hết hạn 1 giờ.",
      });
      expect(afterExpirySend.ok).toBe(false);
      if (!afterExpirySend.ok) {
        expect(afterExpirySend.statusCode).toBe(409);
        expect(afterExpirySend.code).toBe("INVITE_COOLDOWN_ACTIVE");
      }

      const [expiredRow] = await db
        .select({ status: talentInvites.status })
        .from(talentInvites)
        .where(eq(talentInvites.id, thirdSend.result.inviteId))
        .limit(1);
      expect(expiredRow?.status).toBe("expired");
    });
  });

  describe("4. Accept ACID Transaction, Immutable Snapshot, PDPL Consent & Contact Reveal Gate", () => {
    it("atomically creates application + events + consent logs + snapshot and reveals contact ONLY after accept", async () => {
      const sendEmailSpy = vi.spyOn(mailModule, "sendEmail");

      const recruiter = await signUpTestUser("acc-recruiter", { name: "HR Minh Châu" });
      const candAccepted = await signUpTestUser("acc-cand-yes", {
        name: "Nguyễn Văn Thành Công",
        phone: "+84908555666",
      });
      const candPending = await signUpTestUser("acc-cand-pending", {
        name: "Trần Thị Chờ Duyệt",
        phone: "+84908777888",
      });

      await Promise.all([
        seedCandidateProfile({ userId: candAccepted.user.id }),
        seedCandidateProfile({ userId: candPending.user.id }),
      ]);

      const cvAccepted = await seedCandidateCv(candAccepted.user.id, "accepted");
      const cvOther = await seedCandidateCv(candPending.user.id, "other");

      const org = await createTestOrg({
        tag: "accept",
        verificationStatus: "verified",
        verifiedEmailDomains: [`accept-${TEST_RUN_ID}.vn`],
      });

      await db.insert(members).values({
        organizationId: org.id,
        userId: recruiter.user.id,
        role: "recruiter",
      });

      const { job, appliedStageId } = await createTestJob({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "accept-job",
      });

      // HR sends invites to both candidates
      setActiveRequestHeaders(recruiter.headers);
      const inviteYes = await sendTalentInviteAction(org.slug, {
        candidateUserId: candAccepted.user.id,
        jobId: job.id,
        messagePlain: "Chào bạn, team Backend rất ấn tượng với hồ sơ của bạn.",
      });
      const invitePending = await sendTalentInviteAction(org.slug, {
        candidateUserId: candPending.user.id,
        jobId: job.id,
        messagePlain: "Chào bạn, mời bạn xem qua vị trí Senior Engineer.",
      });
      expect(inviteYes.ok && invitePending.ok).toBe(true);
      if (!inviteYes.ok || !invitePending.ok) return;

      const hrCtx = await requireOrgMember(org.slug, TALENT_POOL_ROLES, {
        headers: recruiter.headers,
      });

      // Before accept: BOTH sent invites strictly have contact: null
      const sentBefore = await listOrgSentTalentInvites(hrCtx);
      expect(sentBefore).toHaveLength(2);
      for (const row of sentBefore) {
        expect(row.contact).toBeNull();
      }

      // Candidate sees incoming pending invite
      const candInvitesBefore = await listCandidateTalentInvites(candAccepted.user.id);
      expect(candInvitesBefore).toHaveLength(1);
      expect(candInvitesBefore[0]?.status).toBe("pending");
      expect(candInvitesBefore[0]?.organization.hasVerifiedDomain).toBe(true);
      expect(candInvitesBefore[0]?.job.isAcceptingApplications).toBe(true);

      // IDOR / validation guards: cannot accept with another user's CV
      setActiveRequestHeaders(candAccepted.headers);
      const wrongCvRes = await acceptTalentInviteAction({
        inviteId: inviteYes.result.inviteId,
        cvId: cvOther.id,
        pdplConsent: true,
      });
      expect(wrongCvRes.ok).toBe(false);
      if (!wrongCvRes.ok) {
        expect(wrongCvRes.statusCode).toBe(404);
        expect(wrongCvRes.code).toBe("CV_NOT_FOUND");
      }

      // Candidate accepts invite with own Vault CV + PDPL consent + optional retention consent
      const acceptRes = await acceptTalentInviteAction({
        inviteId: inviteYes.result.inviteId,
        cvId: cvAccepted.id,
        pdplConsent: true,
        cvRetentionConsent: true,
        coverLetter: "Rất mong được trao đổi sâu hơn cùng team kỹ thuật.",
      });
      expect(acceptRes.ok).toBe(true);
      if (!acceptRes.ok) return;

      const applicationId = acceptRes.result.applicationId;
      expect(acceptRes.result.status).toBe("accepted");

      // Verify DB state across talent_invites, applications, application_events, data_consent_logs, notifications
      const [inviteRow] = await db
        .select()
        .from(talentInvites)
        .where(eq(talentInvites.id, inviteYes.result.inviteId))
        .limit(1);
      expect(inviteRow?.status).toBe("accepted");
      expect(inviteRow?.respondedAt).not.toBeNull();
      expect(inviteRow?.resultingApplicationId).toBe(applicationId);

      const [appRow] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, applicationId))
        .limit(1);
      expect(appRow?.source).toBe("talent_invite");
      expect(appRow?.lifecycleState).toBe("active");
      expect(appRow?.currentStageId).toBe(appliedStageId);
      expect(appRow?.cvVersionNo).toBe(1);
      expect(appRow?.cvSourceId).toBe(cvAccepted.id);
      expect(appRow?.cvSnapshotFilename).toBe(cvAccepted.originalFilename);
      expect(appRow?.cvSnapshotSha256).toBe(cvAccepted.sha256Hash);
      expect(appRow?.cvRetentionConsent).toBe(true);
      expect(appRow?.cvSnapshotStorageKey).toBeTruthy();

      // Verify immutable CV snapshot actually exists in private storage
      const snapshotBuf = await getPrivateObject(appRow!.cvSnapshotStorageKey!);
      expect(snapshotBuf).not.toBeNull();
      expect(snapshotBuf?.toString("utf8")).toContain("%PDF-1.4");

      const events = await db
        .select()
        .from(applicationEvents)
        .where(eq(applicationEvents.applicationId, applicationId));
      expect(events).toHaveLength(1);
      expect(events[0]?.eventType).toBe("application_submitted");
      expect(events[0]?.visibility).toBe("candidate_visible");

      const consents = await db
        .select()
        .from(dataConsentLogs)
        .where(eq(dataConsentLogs.userId, candAccepted.user.id));
      const consentTypes = consents.map((c) => c.consentType);
      expect(consentTypes).toEqual(
        expect.arrayContaining([
          "talent_invite_accept",
          "application_cv_processing",
          "rejected_cv_retention",
        ])
      );
      for (const log of consents) {
        expect(log.granted).toBe(true);
        expect(log.ipHash).toBeTruthy();
        expect(log.ipHash).not.toContain("203.113.152.42");
        expect(log.userAgent).toBe("Vitest-M3-TalentPool/1.0");
      }

      // Inviter notification + transactional email sent
      const recruiterNotifs = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, recruiter.user.id),
            eq(notifications.type, "talent_invite_accepted")
          )
        );
      expect(recruiterNotifs).toHaveLength(1);
      expect(sendEmailSpy).toHaveBeenCalledTimes(3); // 2 invite emails + 1 accepted email

      // Post-accept contact reveal check: ONLY accepted invite reveals contact; pending stays null!
      const sentAfter = await listOrgSentTalentInvites(hrCtx);
      const acceptedSent = sentAfter.find((row) => row.id === inviteYes.result.inviteId);
      const pendingSent = sentAfter.find((row) => row.id === invitePending.result.inviteId);

      expect(acceptedSent?.status).toBe("accepted");
      expect(acceptedSent?.resultingApplicationId).toBe(applicationId);
      expect(acceptedSent?.contact).toEqual({
        name: "Nguyễn Văn Thành Công",
        email: candAccepted.user.email,
        phone: "+84908555666",
      });

      expect(pendingSent?.status).toBe("pending");
      expect(pendingSent?.contact).toBeNull();

      // Test failure path: if job is closed before candidate accepts, accept fails with 409 JOB_NO_LONGER_ACTIVE
      await db.update(jobs).set({ status: "closed_manual" }).where(eq(jobs.id, job.id));
      await expect(
        acceptTalentInvite(candPending.user.id, {
          inviteId: invitePending.result.inviteId,
          cvId: cvOther.id,
          pdplConsent: true,
        })
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "JOB_NO_LONGER_ACTIVE",
      });
    });
  });
});
