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

import { GET as getApplicationMessagesRoute } from "@/app/api/applications/[applicationId]/messages/route";
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { closeDb, db } from "@/db";
import {
  applicationEvents,
  applicationMessages,
  applications,
  candidateCvs,
  candidateProfiles,
  interviewRoundInterviewers,
  interviewRounds,
  jobCollaborators,
  jobPipelineStages,
  jobs,
  members,
  notifications,
  offers,
  organizations,
  users,
} from "@/db/schema";
import {
  ApplicationServiceError,
  submitDirectApplication,
} from "@/features/applications/service";
import { sendWorkspaceApplicationMessageAction } from "@/features/ats/messages/actions";
import {
  listCandidateApplicationMessages,
  listWorkspaceApplicationMessages,
} from "@/features/ats/messages/queries";
import {
  markApplicationMessagesRead,
  sendCandidateApplicationMessage,
  sendWorkspaceApplicationMessage,
} from "@/features/ats/messages/service";
import {
  listCandidateOffers,
  listWorkspaceOffers,
} from "@/features/ats/offers/queries";
import { OfferServiceError } from "@/features/ats/offers/schemas";
import {
  respondToOffer,
  sendOffer,
  withdrawOffer,
} from "@/features/ats/offers/service";
import {
  getRoundScorecardsAction,
  submitInterviewScorecardAction,
} from "@/features/ats/scorecards/actions";
import {
  getRoundScorecards,
  listApplicationScorecardsSummary,
} from "@/features/ats/scorecards/queries";
import { submitInterviewScorecard } from "@/features/ats/scorecards/service";
import { ForbiddenError, requireOrgMember } from "@/features/auth/guards";
import { ATS_CHAT_MAX_LENGTH } from "@/lib/constants";
import * as mailModule from "@/lib/mail";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";
import * as realtimeModule from "@/lib/realtime";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

function setActiveRequestHeaders(headers: Headers): void {
  requestHeaderState.headers = headers;
}

async function signUpTestUser(tag: string, name?: string) {
  const email = `m4-sco-${TEST_RUN_ID}-${tag}@vnitjobs.me`;
  const password = `StrongPass!${TEST_RUN_ID}88`;
  const fullName = name ?? `M4 User ${tag} ${TEST_RUN_ID}`;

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

  const cookieHeader = extractCookieHeader(response);
  expect(cookieHeader).toContain("better-auth.session_token=");

  return {
    user: payload.user,
    headers: new Headers({
      cookie: cookieHeader,
      "x-forwarded-for": "203.113.152.99",
      "user-agent": "Vitest-M4-ScoreChatOffer/1.0",
    }),
  };
}

async function createTestOrg(tag: string) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `M4 Org ${tag} ${TEST_RUN_ID}`,
      slug: `m4-org-${TEST_RUN_ID}-${tag}`,
      verificationStatus: "verified",
      verifiedEmailDomains: [`m4-${TEST_RUN_ID}-${tag}.vn`],
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create org ${tag}`);
  }
  createdOrgIds.push(org.id);
  return org;
}

async function createTestJobWithStages(params: {
  orgId: string;
  createdByUserId: string;
  tag: string;
  headcount?: number;
  status?: "published" | "draft";
}) {
  const [job] = await db
    .insert(jobs)
    .values({
      organizationId: params.orgId,
      createdByUserId: params.createdByUserId,
      title: `Senior Go Engineer ${params.tag}`,
      slug: `m4-job-${TEST_RUN_ID}-${params.tag}-${crypto.randomUUID().slice(0, 6)}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 45_000_000,
      salaryMax: 65_000_000,
      isNegotiable: false,
      descriptionHtml: "<p>Build distributed Mini-ATS backend systems.</p>",
      headcount: params.headcount ?? 1,
      hiredCount: 0,
      status: params.status ?? "published",
      publishedAt: new Date(),
      firstPublishedAt: new Date(),
      deadlineAt: new Date(Date.now() + 30 * 86_400_000),
    })
    .returning();

  if (!job) {
    throw new Error(`Failed to create job ${params.tag}`);
  }

  const stageRows = await db
    .insert(jobPipelineStages)
    .values([
      { jobId: job.id, name: "Đã nộp", stageType: "applied", sortOrder: 1, isSystemLocked: true },
      { jobId: job.id, name: "Phỏng vấn", stageType: "interview", sortOrder: 2, isSystemLocked: false },
      { jobId: job.id, name: "Đề nghị (Offer)", stageType: "offer", sortOrder: 3, isSystemLocked: false },
      { jobId: job.id, name: "Đã tuyển", stageType: "hired", sortOrder: 4, isSystemLocked: true },
      { jobId: job.id, name: "Từ chối", stageType: "rejected", sortOrder: 5, isSystemLocked: true },
    ])
    .returning();

  const stagesByType = new Map(stageRows.map((s) => [s.stageType, s]));
  return { job, stagesByType };
}

async function createTestApplication(params: {
  jobId: string;
  orgId: string;
  candidateUserId: string;
  stageId: string;
  closedAt?: Date | null;
}) {
  const [app] = await db
    .insert(applications)
    .values({
      jobId: params.jobId,
      organizationId: params.orgId,
      candidateUserId: params.candidateUserId,
      source: "direct_apply",
      currentStageId: params.stageId,
      lifecycleState: "active",
      cvVersionNo: 1,
      cvRetentionConsent: false,
      closedAt: params.closedAt ?? null,
    })
    .returning();

  if (!app) {
    throw new Error("Failed to create test application");
  }
  return app;
}

describe("M4 ATS Track C: Blind Scorecards, 1-1 Realtime Chat, and Timed Offers", () => {
  const broadcastSpy = vi.spyOn(realtimeModule, "broadcastRealtimeEvent");
  const mailSpy = vi.spyOn(mailModule, "sendEmail");

  beforeEach(() => {
    broadcastSpy.mockClear();
    mailSpy.mockClear();
    resetInMemoryRateLimitStore();
  });

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDb();
  });

  describe("1. Blind Interview Scorecards (Anti-Anchoring + RBAC + Immutable)", () => {
    it("enforces blind lock before submit, unlocks after submit, rejects duplicates with 409, allows non-interviewer HR, and denies candidates & unassigned HMs with 403", async () => {
      const org = await createTestOrg("sc");
      const recruiter = await signUpTestUser("sc-hr", "HR Recruiter");
      const hmAssigned = await signUpTestUser("sc-hm1", "Tech Lead HM");
      const peerInterviewer = await signUpTestUser("sc-hm2", "Staff Engineer Peer");
      const hmUnassigned = await signUpTestUser("sc-hm-unassigned", "Other Team HM");
      const candidate = await signUpTestUser("sc-cand", "Candidate Nguyen");

      await db.insert(members).values([
        { organizationId: org.id, userId: recruiter.user.id, role: "recruiter" },
        { organizationId: org.id, userId: hmAssigned.user.id, role: "hiring_manager" },
        { organizationId: org.id, userId: peerInterviewer.user.id, role: "hiring_manager" },
        { organizationId: org.id, userId: hmUnassigned.user.id, role: "hiring_manager" },
      ]);

      const { job, stagesByType } = await createTestJobWithStages({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "sc-job",
        headcount: 2,
      });

      await db.insert(jobCollaborators).values([
        { jobId: job.id, userId: hmAssigned.user.id, role: "hiring_manager" },
        { jobId: job.id, userId: peerInterviewer.user.id, role: "interviewer" },
      ]);

      const interviewStage = stagesByType.get("interview")!;
      const app = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candidate.user.id,
        stageId: interviewStage.id,
      });

      const [round] = await db
        .insert(interviewRounds)
        .values({
          applicationId: app.id,
          stageId: interviewStage.id,
          roundNumber: 1,
          title: "Technical System Design",
          locationType: "online",
          status: "completed",
          icsUid: `ics-${TEST_RUN_ID}-${crypto.randomUUID()}@vnitjobs.me`,
          createdByUserId: recruiter.user.id,
        })
        .returning();
      expect(round).toBeDefined();

      await db.insert(interviewRoundInterviewers).values([
        { interviewRoundId: round!.id, interviewerUserId: hmAssigned.user.id },
        { interviewRoundId: round!.id, interviewerUserId: peerInterviewer.user.id },
      ]);

      const recruiterCtx = await requireOrgMember(org.slug, undefined, {
        headers: recruiter.headers,
      });
      const hmCtx = await requireOrgMember(org.slug, undefined, {
        headers: hmAssigned.headers,
      });
      const peerCtx = await requireOrgMember(org.slug, undefined, {
        headers: peerInterviewer.headers,
      });
      const unassignedHmCtx = await requireOrgMember(org.slug, undefined, {
        headers: hmUnassigned.headers,
      });

      // Validation check: score outside 1..5 rejected with 400
      await expect(
        submitInterviewScorecard(peerCtx, {
          roundId: round!.id,
          technicalScore: 6,
          problemSolvingScore: 4,
          communicationScore: 4,
          cultureFitScore: 4,
          recommendation: "hire",
        })
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "VALIDATION_ERROR",
      });

      // Peer submits first
      const peerSubmitted = await submitInterviewScorecard(peerCtx, {
        roundId: round!.id,
        technicalScore: 5,
        problemSolvingScore: 5,
        communicationScore: 4,
        cultureFitScore: 5,
        recommendation: "strong_hire",
        strengthsPlain: "Strong PostgreSQL locking intuition",
        concernsPlain: "Needs more Kubernetes production mileage",
      });
      expect(peerSubmitted.submittedCount).toBe(1);
      expect(peerSubmitted.scorecard.recommendation).toBe("strong_hire");

      // Event MUST be strictly internal_only (NEVER candidate_visible)
      const scEvents = await db
        .select()
        .from(applicationEvents)
        .where(
          and(
            eq(applicationEvents.applicationId, app.id),
            eq(applicationEvents.eventType, "scorecard_submitted")
          )
        );
      expect(scEvents).toHaveLength(1);
      expect(scEvents[0]?.visibility).toBe("internal_only");
      expect(scEvents[0]?.payloadJson).not.toHaveProperty("recommendation");

      // Realtime broadcast fired on round:${roundId} without leaking scores
      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          topic: `round:${round!.id}`,
          event: "scorecard_updated",
        })
      );
      const lastPayload = broadcastSpy.mock.calls.at(-1)?.[0]?.payload;
      expect(lastPayload).not.toHaveProperty("technicalScore");
      expect(lastPayload).not.toHaveProperty("strengthsPlain");

      // Duplicate submit -> 409 SCORECARD_ALREADY_SUBMITTED
      await expect(
        submitInterviewScorecard(peerCtx, {
          roundId: round!.id,
          technicalScore: 3,
          problemSolvingScore: 3,
          communicationScore: 3,
          cultureFitScore: 3,
          recommendation: "lean_no_hire",
        })
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "SCORECARD_ALREADY_SUBMITTED",
      });

      // ANTI-ANCHORING BLIND GUARD: HM has NOT submitted yet -> ZERO peer data leaked
      const hmBefore = await getRoundScorecards(hmCtx, round!.id);
      expect(hmBefore.peersLocked).toBe(true);
      expect(hmBefore.myScorecard).toBeNull();
      expect(hmBefore.peerScorecards).toEqual([]);
      expect(hmBefore.averages).toBeNull();
      expect(hmBefore.submittedCount).toBe(1);
      expect(hmBefore.totalInterviewersCount).toBe(2);

      const summaryBefore = await listApplicationScorecardsSummary(hmCtx, app.id);
      expect(summaryBefore.rounds).toHaveLength(1);
      expect(summaryBefore.rounds[0]?.peersLocked).toBe(true);
      expect(summaryBefore.rounds[0]?.peerScorecards).toEqual([]);
      expect(summaryBefore.rounds[0]?.averages).toBeNull();

      // Non-interviewer HR (recruiter) CAN inspect submitted scorecards immediately
      const hrView = await getRoundScorecards(recruiterCtx, round!.id);
      expect(hrView.peersLocked).toBe(false);
      expect(hrView.myScorecard).toBeNull();
      expect(hrView.peerScorecards).toHaveLength(1);
      expect(hrView.peerScorecards[0]?.evaluatorName).toBe("Staff Engineer Peer");
      expect(hrView.averages).toMatchObject({
        technical: 5,
        problemSolving: 5,
        communication: 4,
        cultureFit: 5,
        overall: 4.75,
        totalSubmitted: 1,
        recommendationBreakdown: {
          strong_hire: 1,
          hire: 0,
          lean_no_hire: 0,
          no_hire: 0,
        },
      });

      // UNLOCK AFTER SUBMIT: HM submits via Server Action, then peer scorecards & averages unlock
      setActiveRequestHeaders(hmAssigned.headers);
      const hmActionRes = await submitInterviewScorecardAction(org.slug, {
        roundId: round!.id,
        technicalScore: 4,
        problemSolvingScore: 4,
        communicationScore: 5,
        cultureFitScore: 4,
        recommendation: "hire",
        strengthsPlain: "Clear trade-off reasoning",
      });
      expect(hmActionRes.ok).toBe(true);

      const hmAfter = await getRoundScorecards(hmCtx, round!.id);
      expect(hmAfter.peersLocked).toBe(false);
      expect(hmAfter.myScorecard?.evaluatorUserId).toBe(hmAssigned.user.id);
      expect(hmAfter.peerScorecards).toHaveLength(1);
      expect(hmAfter.peerScorecards[0]?.evaluatorUserId).toBe(peerInterviewer.user.id);
      expect(hmAfter.averages).toMatchObject({
        technical: 4.5,
        problemSolving: 4.5,
        communication: 4.5,
        cultureFit: 4.5,
        overall: 4.5,
        totalSubmitted: 2,
        recommendationBreakdown: {
          strong_hire: 1,
          hire: 1,
          lean_no_hire: 0,
          no_hire: 0,
        },
      });

      // Candidate strictly denied (403)
      setActiveRequestHeaders(candidate.headers);
      const candActionRes = await getRoundScorecardsAction(org.slug, round!.id);
      expect(candActionRes.ok).toBe(false);
      if (!candActionRes.ok) {
        expect(candActionRes.statusCode).toBe(403);
      }

      // Unassigned hiring_manager strictly denied (403)
      await expect(getRoundScorecards(unassignedHmCtx, round!.id)).rejects.toBeInstanceOf(
        ForbiddenError
      );
      await expect(
        submitInterviewScorecard(unassignedHmCtx, {
          roundId: round!.id,
          technicalScore: 4,
          problemSolvingScore: 4,
          communicationScore: 4,
          cultureFitScore: 4,
          recommendation: "hire",
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("2. 1-1 Realtime Application Chat & Messages API Route", () => {
    it("enforces HM 403 send + readonly view, 2000-char limit, closed_at + 14d archival lock, firstRespondedAt, read receipts, and API route auth", async () => {
      const org = await createTestOrg("chat");
      const recruiter = await signUpTestUser("chat-hr", "Chat Recruiter");
      const hmAssigned = await signUpTestUser("chat-hm", "Chat Assigned HM");
      const hmUnassigned = await signUpTestUser("chat-hm2", "Chat Unassigned HM");
      const candidate = await signUpTestUser("chat-cand", "Chat Candidate");
      const outsider = await signUpTestUser("chat-out", "Unrelated User");

      await db.insert(members).values([
        { organizationId: org.id, userId: recruiter.user.id, role: "recruiter" },
        { organizationId: org.id, userId: hmAssigned.user.id, role: "hiring_manager" },
        { organizationId: org.id, userId: hmUnassigned.user.id, role: "hiring_manager" },
      ]);

      const { job, stagesByType } = await createTestJobWithStages({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "chat-job",
      });

      await db.insert(jobCollaborators).values({
        jobId: job.id,
        userId: hmAssigned.user.id,
        role: "hiring_manager",
      });

      const app = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candidate.user.id,
        stageId: stagesByType.get("applied")!.id,
      });

      const recruiterCtx = await requireOrgMember(org.slug, undefined, {
        headers: recruiter.headers,
      });
      const hmCtx = await requireOrgMember(org.slug, undefined, {
        headers: hmAssigned.headers,
      });

      const t0 = new Date("2026-08-01T09:00:00.000Z");

      // Hiring manager strictly gets 403 FORBIDDEN on send (service + Server Action)
      await expect(
        sendWorkspaceApplicationMessage(
          hmCtx,
          { applicationId: app.id, bodyPlain: "HM trying to message" },
          t0
        )
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      setActiveRequestHeaders(hmAssigned.headers);
      const hmActionSend = await sendWorkspaceApplicationMessageAction(org.slug, {
        applicationId: app.id,
        bodyPlain: "HM action send",
      });
      expect(hmActionSend.ok).toBe(false);
      if (!hmActionSend.ok) {
        expect(hmActionSend.statusCode).toBe(403);
      }

      // > 2000 char validation rejected with 400
      const tooLongBody = "a".repeat(ATS_CHAT_MAX_LENGTH + 1);
      await expect(
        sendCandidateApplicationMessage(
          candidate.user.id,
          { applicationId: app.id, bodyPlain: tooLongBody },
          t0
        )
      ).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });

      // Recruiter sends first message -> sets firstRespondedAt + notifies candidate + broadcasts
      const hrMsg1 = await sendWorkspaceApplicationMessage(
        recruiterCtx,
        { applicationId: app.id, bodyPlain: "Chào bạn, team muốn trao đổi thêm về dự án Go." },
        t0
      );
      expect(hrMsg1.message.senderSide).toBe("employer");

      const [appAfterHrMsg] = await db
        .select({ firstRespondedAt: applications.firstRespondedAt })
        .from(applications)
        .where(eq(applications.id, app.id));
      expect(appAfterHrMsg?.firstRespondedAt?.toISOString()).toBe(t0.toISOString());

      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          topic: `app:${app.id}`,
          event: "message_created",
        })
      );

      // Candidate replies at t0 + 1h -> notifies HR
      const t1 = new Date(t0.getTime() + 3_600_000);
      const candMsg = await sendCandidateApplicationMessage(
        candidate.user.id,
        { applicationId: app.id, bodyPlain: "Dạ mình sẵn sàng phỏng vấn chiều thứ 5 ạ!" },
        t1
      );
      expect(candMsg.message.senderSide).toBe("candidate");

      const hrNotifs = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, recruiter.user.id),
            eq(notifications.type, "application_message")
          )
        );
      expect(hrNotifs.length).toBeGreaterThanOrEqual(1);

      // Mark read for candidate marks employer's message readAt
      const markRes = await markApplicationMessagesRead(
        candidate.user.id,
        app.id,
        "candidate",
        t1
      );
      expect(markRes.markedCount).toBe(1);

      // HM list view shows readOnlyReason = "hiring_manager_readonly"
      const hmThread = await listWorkspaceApplicationMessages(hmCtx, app.id, t1);
      expect(hmThread.messages).toHaveLength(2);
      expect(hmThread.isReadOnly).toBe(true);
      expect(hmThread.readOnlyReason).toBe("hiring_manager_readonly");
      expect(hmThread.readOnlyAt).toBeNull();

      // GET /api/applications/[applicationId]/messages auth & Cache-Control checks
      const makeRouteReq = (reqHeaders?: Headers) =>
        getApplicationMessagesRoute(
          new Request(`http://localhost:3000/api/applications/${app.id}/messages`, {
            headers: reqHeaders ?? new Headers(),
          }),
          { params: Promise.resolve({ applicationId: app.id }) }
        );

      const unauthRes = await makeRouteReq();
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.headers.get("cache-control")).toBe("private, no-store");

      const candRouteRes = await makeRouteReq(candidate.headers);
      expect(candRouteRes.status).toBe(200);
      expect(candRouteRes.headers.get("cache-control")).toBe("private, no-store");
      const candRouteJson = (await candRouteRes.json()) as {
        messages: unknown[];
        isReadOnly: boolean;
        readOnlyReason: string | null;
      };
      expect(candRouteJson.messages).toHaveLength(2);
      expect(candRouteJson.isReadOnly).toBe(false);

      const hmRouteRes = await makeRouteReq(hmAssigned.headers);
      expect(hmRouteRes.status).toBe(200);
      const hmRouteJson = (await hmRouteRes.json()) as {
        isReadOnly: boolean;
        readOnlyReason: string | null;
      };
      expect(hmRouteJson.isReadOnly).toBe(true);
      expect(hmRouteJson.readOnlyReason).toBe("hiring_manager_readonly");

      const unassignedHmRouteRes = await makeRouteReq(hmUnassigned.headers);
      expect(unassignedHmRouteRes.status).toBe(403);

      const outsiderRouteRes = await makeRouteReq(outsider.headers);
      expect(outsiderRouteRes.status).toBe(403);

      // Closed + 14 days read-only lock
      const closedAt = new Date("2026-08-10T00:00:00.000Z");
      await db
        .update(applications)
        .set({ lifecycleState: "rejected", closedAt })
        .where(eq(applications.id, app.id));

      // Within 14 days (day 13): still writable
      const day13 = new Date(closedAt.getTime() + 13 * 86_400_000);
      const day13Msg = await sendCandidateApplicationMessage(
        candidate.user.id,
        { applicationId: app.id, bodyPlain: "Cảm ơn quý công ty đã phản hồi!" },
        day13
      );
      expect(day13Msg.message.id).toBeDefined();

      // Past 14 days (day 14 + 1 second): strictly read-only archived_14d
      const after14d = new Date(closedAt.getTime() + 14 * 86_400_000 + 1_000);
      const expectedReadOnlyAt = new Date(closedAt.getTime() + 14 * 86_400_000);

      const archivedCandView = await listCandidateApplicationMessages(
        candidate.user.id,
        app.id,
        after14d
      );
      expect(archivedCandView.isReadOnly).toBe(true);
      expect(archivedCandView.readOnlyReason).toBe("archived_14d");
      expect(archivedCandView.readOnlyAt?.toISOString()).toBe(expectedReadOnlyAt.toISOString());

      await expect(
        sendCandidateApplicationMessage(
          candidate.user.id,
          { applicationId: app.id, bodyPlain: "Late message" },
          after14d
        )
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "CHAT_READ_ONLY_ARCHIVED",
      });

      await expect(
        sendWorkspaceApplicationMessage(
          recruiterCtx,
          { applicationId: app.id, bodyPlain: "Late HR message" },
          after14d
        )
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "CHAT_READ_ONLY_ARCHIVED",
      });

      // Confirm rejected messages were NOT persisted
      const allMsgs = await db
        .select()
        .from(applicationMessages)
        .where(eq(applicationMessages.applicationId, app.id));
      expect(allMsgs).toHaveLength(3);
    });
  });

  describe("3. Timed Offers: Concurrency (headcount=1), Decline Cooldown, and Committed Lazy Expiry", () => {
    it("handles TRUE Promise.all simultaneous accept on headcount=1 job with 1 hired + closed_filled, 1 409 JOB_HEADCOUNT_FILLED, and 0 deadlocks", async () => {
      const org = await createTestOrg("offer-race");
      const recruiter = await signUpTestUser("offer-hr", "Offer HR");
      const hm = await signUpTestUser("offer-hm", "Offer HM");
      const candA = await signUpTestUser("offer-candA", "Candidate Alpha");
      const candB = await signUpTestUser("offer-candB", "Candidate Beta");

      await db.insert(members).values([
        { organizationId: org.id, userId: recruiter.user.id, role: "recruiter" },
        { organizationId: org.id, userId: hm.user.id, role: "hiring_manager" },
      ]);

      const { job, stagesByType } = await createTestJobWithStages({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "race-hc1",
        headcount: 1,
      });

      await db.insert(jobCollaborators).values({
        jobId: job.id,
        userId: hm.user.id,
        role: "hiring_manager",
      });

      const interviewStage = stagesByType.get("interview")!;
      const offerStage = stagesByType.get("offer")!;
      const hiredStage = stagesByType.get("hired")!;

      const appA = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candA.user.id,
        stageId: interviewStage.id,
      });
      const appB = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candB.user.id,
        stageId: interviewStage.id,
      });

      const recruiterCtx = await requireOrgMember(org.slug, undefined, {
        headers: recruiter.headers,
      });
      const hmCtx = await requireOrgMember(org.slug, undefined, {
        headers: hm.headers,
      });

      const t0 = new Date("2026-09-01T10:00:00.000Z");

      // Hiring manager cannot send offer (403)
      await expect(
        sendOffer(
          hmCtx,
          { applicationId: appA.id, salaryAmount: 55_000_000, salaryCurrency: "VND" },
          t0
        )
      ).rejects.toBeInstanceOf(ForbiddenError);

      // HR sends Offer to Candidate A -> moves to offer stage + duplicate pending -> 409
      const sentA = await sendOffer(
        recruiterCtx,
        {
          applicationId: appA.id,
          salaryAmount: 55_000_000,
          salaryCurrency: "VND",
          salaryType: "gross",
          expiresInDays: 7,
          benefitsSummaryPlain: "MacBook Pro M4, 13th month salary",
        },
        t0
      );
      expect(sentA.offer.status).toBe("pending");

      const [appAAfterSend] = await db
        .select({ currentStageId: applications.currentStageId, firstRespondedAt: applications.firstRespondedAt })
        .from(applications)
        .where(eq(applications.id, appA.id));
      expect(appAAfterSend?.currentStageId).toBe(offerStage.id);
      expect(appAAfterSend?.firstRespondedAt).not.toBeNull();

      // Duplicate pending offer on same application -> 409 OFFER_ALREADY_PENDING
      await expect(
        sendOffer(
          recruiterCtx,
          { applicationId: appA.id, salaryAmount: 60_000_000, salaryCurrency: "VND" },
          t0
        )
      ).rejects.toMatchObject({ statusCode: 409, code: "OFFER_ALREADY_PENDING" });

      // Withdraw & re-send check on Candidate B before race
      const tempOfferB = await sendOffer(
        recruiterCtx,
        { applicationId: appB.id, salaryAmount: 50_000_000, salaryCurrency: "VND", expiresInDays: 5 },
        t0
      );
      await expect(withdrawOffer(hmCtx, tempOfferB.offer.id, t0)).rejects.toBeInstanceOf(
        ForbiddenError
      );
      const withdrawnB = await withdrawOffer(recruiterCtx, tempOfferB.offer.id, t0);
      expect(withdrawnB.status).toBe("withdrawn");

      // Re-send Offer to Candidate B
      const sentB = await sendOffer(
        recruiterCtx,
        { applicationId: appB.id, salaryAmount: 58_000_000, salaryCurrency: "VND", expiresInDays: 7 },
        t0
      );

      // TRUE Promise.all CONCURRENCY RACE on headcount = 1
      const acceptTime = new Date(t0.getTime() + 3_600_000);
      const [resA, resB] = await Promise.allSettled([
        respondToOffer(
          candA.user.id,
          { offerId: sentA.offer.id, decision: "accept", note: "Excited to join!" },
          acceptTime
        ),
        respondToOffer(
          candB.user.id,
          { offerId: sentB.offer.id, decision: "accept", note: "Ready to start!" },
          acceptTime
        ),
      ]);

      const fulfilled = [resA, resB].filter(
        (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof respondToOffer>>> =>
          r.status === "fulfilled"
      );
      const rejected = [resA, resB].filter(
        (r): r is PromiseRejectedResult => r.status === "rejected"
      );

      // Exactly 1 winner, 1 409 JOB_HEADCOUNT_FILLED, 0 deadlocks!
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const winner = fulfilled[0]!.value;
      expect(winner.status).toBe("accepted");
      expect(winner.lifecycleState).toBe("hired");
      expect(winner.jobStatus).toBe("closed_filled");
      expect(winner.hiredCount).toBe(1);
      expect(winner.headcount).toBe(1);

      const loserError = rejected[0]!.reason as OfferServiceError;
      expect(loserError).toBeInstanceOf(OfferServiceError);
      expect(loserError.statusCode).toBe(409);
      expect(loserError.code).toBe("JOB_HEADCOUNT_FILLED");

      // Verify committed PostgreSQL state
      const [dbJob] = await db
        .select({ hiredCount: jobs.hiredCount, status: jobs.status })
        .from(jobs)
        .where(eq(jobs.id, job.id));
      expect(dbJob?.hiredCount).toBe(1);
      expect(dbJob?.status).toBe("closed_filled");

      const winnerAppId = winner.applicationId;
      const loserAppId = winnerAppId === appA.id ? appB.id : appA.id;
      const loserOfferId = winnerAppId === appA.id ? sentB.offer.id : sentA.offer.id;

      const [winnerApp] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, winnerAppId));
      expect(winnerApp?.lifecycleState).toBe("hired");
      expect(winnerApp?.currentStageId).toBe(hiredStage.id);
      expect(winnerApp?.closedAt).not.toBeNull();

      const winnerEvents = await db
        .select({ eventType: applicationEvents.eventType, visibility: applicationEvents.visibility })
        .from(applicationEvents)
        .where(eq(applicationEvents.applicationId, winnerAppId));
      const winnerEventTypes = winnerEvents.map((e) => e.eventType);
      expect(winnerEventTypes).toContain("offer_accepted");
      expect(winnerEventTypes).toContain("application_hired");

      const [loserApp] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, loserAppId));
      expect(loserApp?.lifecycleState).toBe("active");

      const [loserOffer] = await db
        .select()
        .from(offers)
        .where(eq(offers.id, loserOfferId));
      expect(loserOffer?.status).toBe("pending");
    });

    it("sets lifecycle_state='offer_declined' distinct from 'rejected', enforces 30d re-apply cooldown, and commits lazy expiry even when respondToOffer throws 409 OFFER_EXPIRED", async () => {
      const org = await createTestOrg("offer-life");
      const recruiter = await signUpTestUser("offer-life-hr", "Lifecycle HR");
      const candDecline = await signUpTestUser("offer-decline", "Candidate Decline");
      const candExpire = await signUpTestUser("offer-expire", "Candidate Expire");
      const candListExpire = await signUpTestUser("offer-list-exp", "Candidate List Expire");

      await db.insert(members).values({
        organizationId: org.id,
        userId: recruiter.user.id,
        role: "recruiter",
      });

      const { job, stagesByType } = await createTestJobWithStages({
        orgId: org.id,
        createdByUserId: recruiter.user.id,
        tag: "life-hc3",
        headcount: 3,
      });

      const recruiterCtx = await requireOrgMember(org.slug, undefined, {
        headers: recruiter.headers,
      });

      // Seed candidate profile + CV for candDecline so we can invoke submitDirectApplication to prove 30d cooldown
      await db.insert(candidateProfiles).values({
        userId: candDecline.user.id,
        headline: "Backend Engineer",
        profileCompletenessScore: 80,
      });
      const [candCv] = await db
        .insert(candidateCvs)
        .values({
          candidateUserId: candDecline.user.id,
          label: "Main CV",
          source: "uploaded_pdf",
          storageKey: `cvs/${candDecline.user.id}/test-${TEST_RUN_ID}.pdf`,
          originalFilename: "main-cv.pdf",
          fileSizeBytes: 1024,
          sha256Hash: crypto.randomBytes(32).toString("hex"),
          isDefault: true,
        })
        .returning();

      const appliedStage = stagesByType.get("applied")!;
      const appDecline = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candDecline.user.id,
        stageId: appliedStage.id,
      });
      const appExpire = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candExpire.user.id,
        stageId: appliedStage.id,
      });
      const appListExpire = await createTestApplication({
        jobId: job.id,
        orgId: org.id,
        candidateUserId: candListExpire.user.id,
        stageId: appliedStage.id,
      });

      const t0 = new Date("2026-10-01T08:00:00.000Z");

      // --- Part A: Decline Offer -> 'offer_declined' (distinct from 'rejected') + 30d cooldown ---
      const offerDecline = await sendOffer(
        recruiterCtx,
        { applicationId: appDecline.id, salaryAmount: 48_000_000, salaryCurrency: "VND", expiresInDays: 7 },
        t0
      );

      const declineAt = new Date(t0.getTime() + 86_400_000);
      const declined = await respondToOffer(
        candDecline.user.id,
        { offerId: offerDecline.offer.id, decision: "decline", note: "Chose remote role" },
        declineAt
      );
      expect(declined.status).toBe("declined");
      expect(declined.lifecycleState).toBe("offer_declined");

      const [dbDeclinedApp] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, appDecline.id));
      expect(dbDeclinedApp?.lifecycleState).toBe("offer_declined");
      expect(dbDeclinedApp?.lifecycleState).not.toBe("rejected");
      expect(dbDeclinedApp?.closedAt?.toISOString()).toBe(declineAt.toISOString());

      // Attempting to re-apply within 30 days MUST be blocked by COOLDOWN_ACTIVE
      const day10AfterDecline = new Date(declineAt.getTime() + 10 * 86_400_000);
      await expect(
        submitDirectApplication(
          candDecline.user.id,
          {
            jobId: job.id,
            cvId: candCv!.id,
            pdplConsent: true,
          },
          { now: day10AfterDecline, skipRateLimit: true }
        )
      ).rejects.toSatisfy((err: unknown) => {
        return (
          err instanceof ApplicationServiceError &&
          err.statusCode === 409 &&
          err.code === "COOLDOWN_ACTIVE"
        );
      });

      // --- Part B: Committed Lazy Expiry persists 'expired' even when respondToOffer throws 409 ---
      const offerExpire = await sendOffer(
        recruiterCtx,
        { applicationId: appExpire.id, salaryAmount: 52_000_000, salaryCurrency: "VND", expiresInDays: 7 },
        t0
      );

      const afterExpiry = new Date(t0.getTime() + 8 * 86_400_000);
      await expect(
        respondToOffer(
          candExpire.user.id,
          { offerId: offerExpire.offer.id, decision: "accept" },
          afterExpiry
        )
      ).rejects.toMatchObject({ statusCode: 409, code: "OFFER_EXPIRED" });

      // Verify PostgreSQL persisted status = 'expired' + offer_expired event (NOT rolled back!)
      const [dbExpiredOffer] = await db
        .select()
        .from(offers)
        .where(eq(offers.id, offerExpire.offer.id));
      expect(dbExpiredOffer?.status).toBe("expired");

      const expiredEvents = await db
        .select()
        .from(applicationEvents)
        .where(
          and(
            eq(applicationEvents.applicationId, appExpire.id),
            eq(applicationEvents.eventType, "offer_expired")
          )
        );
      expect(expiredEvents).toHaveLength(1);
      expect(expiredEvents[0]?.visibility).toBe("candidate_visible");

      // --- Part C: Lazy Expiry also triggers on listCandidateOffers / listWorkspaceOffers ---
      const offerListExp = await sendOffer(
        recruiterCtx,
        { applicationId: appListExpire.id, salaryAmount: 45_000_000, salaryCurrency: "VND", expiresInDays: 3 },
        t0
      );

      const candOffersList = await listCandidateOffers(
        candListExpire.user.id,
        appListExpire.id,
        new Date(t0.getTime() + 4 * 86_400_000)
      );
      expect(candOffersList.expiredCount).toBe(1);
      expect(candOffersList.offers[0]?.id).toBe(offerListExp.offer.id);
      expect(candOffersList.offers[0]?.status).toBe("expired");

      // Subsequent workspace list sees already-expired status without re-expiring
      const wsOffersList = await listWorkspaceOffers(
        recruiterCtx,
        appListExpire.id,
        new Date(t0.getTime() + 5 * 86_400_000)
      );
      expect(wsOffersList.expiredCount).toBe(0);
      expect(wsOffersList.offers[0]?.status).toBe("expired");

      // Verify transactional emails were awaited via sendEmail
      expect(mailSpy).toHaveBeenCalled();
    });
  });
});
