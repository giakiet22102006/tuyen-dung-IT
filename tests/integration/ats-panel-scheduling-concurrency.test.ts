// @vitest-environment node
import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ currentHeaders: new Headers() }));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => hoisted.currentHeaders),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { POST as authPost } from "@/app/api/auth/[...all]/route";
import {
  GET as cronRemindersGet,
  POST as cronRemindersPost,
} from "@/app/api/cron/interview-reminders/route";
import { GET as interviewIcsGet } from "@/app/api/interviews/[roundId]/ics/route";
import { closeDb, db } from "@/db";
import {
  applicationEvents,
  applications,
  interviewerAvailabilitySlots,
  interviewRoundInterviewers,
  interviewRounds,
  interviewSlotOptions,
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
  cancelAvailabilitySlotAction,
  cancelInterviewRoundAction,
  completeInterviewRoundAction,
  createAvailabilitySlotAction,
  createInterviewRoundAction,
  requestRescheduleInterviewRoundAction,
  selectInterviewSlotOptionAction,
} from "@/features/ats/scheduling/actions";
import {
  listAvailabilitySlots,
  listCandidateInterviewRounds,
  listJobApplicationInterviewRounds,
} from "@/features/ats/scheduling/queries";
import { SchedulingServiceError } from "@/features/ats/scheduling/schemas";
import {
  cancelAvailabilitySlot,
  cancelInterviewRound,
  completeInterviewRound,
  createAvailabilitySlot,
  createAvailabilitySlotsBatch,
  createInterviewRound,
  processInterviewRemindersAndExpiries,
  requestRescheduleInterviewRound,
  selectInterviewSlotOption,
} from "@/features/ats/scheduling/service";
import { requireOrgMember } from "@/features/auth/guards";
import * as mailModule from "@/lib/mail";
import * as realtimeModule from "@/lib/realtime";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

async function signUpTestUser(tag: string, name?: string) {
  const email = `m4-sched-${TEST_RUN_ID}-${tag}@vnitjobs.me`;
  const password = `StrongPass!${TEST_RUN_ID}88`;
  const fullName = name ?? `M4 Sched ${tag} ${TEST_RUN_ID}`;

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
      "user-agent": "Vitest-M4-Scheduling/1.0",
    }),
  };
}

async function createTestOrg(tag: string) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `Sched Org ${tag} ${TEST_RUN_ID}`,
      slug: `sched-org-${TEST_RUN_ID}-${tag}`,
      verificationStatus: "verified",
      verifiedEmailDomains: [],
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create test org ${tag}`);
  }
  createdOrgIds.push(org.id);
  return org;
}

async function addOrgMember(
  orgId: string,
  userId: string,
  role: "owner" | "company_admin" | "recruiter" | "hiring_manager"
) {
  await db.insert(members).values({
    organizationId: orgId,
    userId,
    role,
  });
}

async function createTestJob(orgId: string, createdByUserId: string, tag: string) {
  const [job] = await db
    .insert(jobs)
    .values({
      organizationId: orgId,
      createdByUserId,
      title: `Senior Backend Engineer ${tag}`,
      slug: `sched-job-${TEST_RUN_ID}-${tag}-${crypto.randomUUID().slice(0, 6)}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 45_000_000,
      salaryMax: 65_000_000,
      isNegotiable: false,
      salaryMinVndGrossEquiv: 45_000_000,
      salaryMaxVndGrossEquiv: 65_000_000,
      benefits: ["Lương tháng 13"],
      descriptionHtml: "<p>Xây dựng hệ thống phân tán và Mini-ATS.</p>",
      headcount: 2,
      hiredCount: 0,
      status: "published",
      publishedAt: new Date(),
      firstPublishedAt: new Date(),
      deadlineAt: new Date(Date.now() + 30 * DAY_MS),
    })
    .returning();

  if (!job) {
    throw new Error(`Failed to create test job ${tag}`);
  }

  const stages = await db
    .insert(jobPipelineStages)
    .values([
      { jobId: job.id, name: "Ứng tuyển", stageType: "applied", sortOrder: 0, isSystemLocked: true },
      {
        jobId: job.id,
        name: "Phỏng vấn kỹ thuật",
        stageType: "interview",
        sortOrder: 1,
        isSystemLocked: false,
      },
    ])
    .returning({ id: jobPipelineStages.id, stageType: jobPipelineStages.stageType });

  const interviewStageId = stages.find((s) => s.stageType === "interview")?.id ?? null;
  return { job, interviewStageId };
}

async function createTestApplication(params: {
  jobId: string;
  organizationId: string;
  candidateUserId: string;
  stageId: string | null;
}) {
  const [app] = await db
    .insert(applications)
    .values({
      jobId: params.jobId,
      organizationId: params.organizationId,
      candidateUserId: params.candidateUserId,
      source: "direct_apply",
      currentStageId: params.stageId,
      lifecycleState: "active",
    })
    .returning();

  if (!app) {
    throw new Error("Failed to create test application");
  }
  return app;
}

describe("ATS Panel Self-Scheduling, Concurrency, ICS & PM-004 Cron", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    hoisted.currentHeaders = new Headers();
  });

  afterAll(async () => {
    try {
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

  it("enforces availability slot duration, GiST 23P01 overlap rejection, RBAC visibility, and cancel rules", async () => {
    const org = await createTestOrg("slots");
    const recruiter = await signUpTestUser("slots-hr", "HR Recruiter");
    const hmA = await signUpTestUser("slots-hma", "Tech Lead A");
    const hmB = await signUpTestUser("slots-hmb", "Tech Lead B");

    await addOrgMember(org.id, recruiter.user.id, "recruiter");
    await addOrgMember(org.id, hmA.user.id, "hiring_manager");
    await addOrgMember(org.id, hmB.user.id, "hiring_manager");

    const recruiterCtx = await requireOrgMember(org.slug, undefined, {
      headers: recruiter.headers,
    });
    const hmACtx = await requireOrgMember(org.slug, undefined, { headers: hmA.headers });
    const hmBCtx = await requireOrgMember(org.slug, undefined, { headers: hmB.headers });

    const base = new Date(Date.now() + 2 * DAY_MS);
    base.setUTCMinutes(0, 0, 0);

    // Invalid duration (< 15 min) rejected
    await expect(
      createAvailabilitySlot(hmACtx, {
        startAt: base,
        endAt: new Date(base.getTime() + 10 * 60_000),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });

    // Valid single slot creation for HM A
    const slotA1 = await createAvailabilitySlot(hmACtx, {
      startAt: base,
      endAt: new Date(base.getTime() + 2 * HOUR_MS),
    });
    expect(slotA1.status).toBe("open");

    // Overlapping slot triggers PostgreSQL GiST exclusion constraint (23P01) -> 409 AVAILABILITY_SLOT_OVERLAP
    await expect(
      createAvailabilitySlot(hmACtx, {
        startAt: new Date(base.getTime() + 1 * HOUR_MS),
        endAt: new Date(base.getTime() + 3 * HOUR_MS),
      })
    ).rejects.toMatchObject({ statusCode: 409, code: "AVAILABILITY_SLOT_OVERLAP" });

    // Batch creation atomically rolls back if one entry overlaps existing slot
    await expect(
      createAvailabilitySlotsBatch(hmACtx, [
        {
          startAt: new Date(base.getTime() + 4 * HOUR_MS),
          endAt: new Date(base.getTime() + 5 * HOUR_MS),
        },
        {
          startAt: new Date(base.getTime() + 30 * 60_000),
          endAt: new Date(base.getTime() + 90 * 60_000),
        },
      ])
    ).rejects.toMatchObject({ statusCode: 409, code: "AVAILABILITY_SLOT_OVERLAP" });

    // Adjacent non-overlapping [) range succeeds (tstzrange uses half-open '[)')
    const batchSlots = await createAvailabilitySlotsBatch(hmBCtx, [
      {
        startAt: base,
        endAt: new Date(base.getTime() + 2 * HOUR_MS),
      },
      {
        startAt: new Date(base.getTime() + 2 * HOUR_MS),
        endAt: new Date(base.getTime() + 4 * HOUR_MS),
      },
    ]);
    expect(batchSlots).toHaveLength(2);

    // Visibility RBAC: hiring_manager sees ONLY own slots; recruiter sees org-wide slots
    const hmASlots = await listAvailabilitySlots(hmACtx);
    expect(hmASlots).toHaveLength(1);
    expect(hmASlots[0]?.id).toBe(slotA1.id);

    await expect(
      listAvailabilitySlots(hmACtx, { interviewerUserId: hmB.user.id })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    const orgWideSlots = await listAvailabilitySlots(recruiterCtx);
    expect(orgWideSlots).toHaveLength(3);

    // HM A cannot cancel HM B's slot (403)
    await expect(cancelAvailabilitySlot(hmACtx, batchSlots[0]!.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });

    // HM B can cancel own open slot
    const cancelled = await cancelAvailabilitySlot(hmBCtx, batchSlots[1]!.id);
    expect(cancelled.status).toBe("cancelled");
  });

  it("runs TRUE Promise.all concurrent 2-interviewer Panel booking in reversed slot order with 0 deadlocks, 1 winner, 1 409 SLOT_UNAVAILABLE, superseded vs taken_by_other, ICS emails & Realtime broadcast", async () => {
    const sendEmailSpy = vi
      .spyOn(mailModule, "sendEmail")
      .mockResolvedValue({ id: "mock-email", mode: "dev-log" });
    const broadcastSpy = vi
      .spyOn(realtimeModule, "broadcastRealtimeEvent")
      .mockResolvedValue({ delivered: true, mode: "local-noop" });

    const org = await createTestOrg("panel-race");
    const recruiter = await signUpTestUser("race-hr", "HR Panel");
    const interviewerA = await signUpTestUser("race-int-a", "Principal Eng A");
    const interviewerB = await signUpTestUser("race-int-b", "Staff Eng B");
    const outsider = await signUpTestUser("race-outsider", "Outsider");
    const candidate1 = await signUpTestUser("race-cand-1", "Ứng Viên Một");
    const candidate2 = await signUpTestUser("race-cand-2", "Ứng Viên Hai");

    await addOrgMember(org.id, recruiter.user.id, "recruiter");
    await addOrgMember(org.id, interviewerA.user.id, "hiring_manager");
    await addOrgMember(org.id, interviewerB.user.id, "hiring_manager");

    const recruiterCtx = await requireOrgMember(org.slug, undefined, {
      headers: recruiter.headers,
    });
    const intACtx = await requireOrgMember(org.slug, undefined, {
      headers: interviewerA.headers,
    });
    const intBCtx = await requireOrgMember(org.slug, undefined, {
      headers: interviewerB.headers,
    });

    const { job, interviewStageId } = await createTestJob(
      org.id,
      recruiter.user.id,
      "panel-race"
    );
    const app1 = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: candidate1.user.id,
      stageId: interviewStageId,
    });
    const app2 = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: candidate2.user.id,
      stageId: interviewStageId,
    });

    const now = new Date();
    const sharedStart = new Date(now.getTime() + 48 * HOUR_MS);
    sharedStart.setUTCMinutes(0, 0, 0);
    const sharedEnd = new Date(sharedStart.getTime() + HOUR_MS);

    // Contested pair of slots shared by both candidates' rounds
    const slotA = await createAvailabilitySlot(intACtx, {
      startAt: sharedStart,
      endAt: sharedEnd,
    });
    const slotB = await createAvailabilitySlot(intBCtx, {
      startAt: sharedStart,
      endAt: sharedEnd,
    });

    // Separate non-contested sibling slots so whichever candidate wins marks sibling as `superseded`
    const alt1Start = new Date(sharedStart.getTime() + 3 * HOUR_MS);
    const alt1End = new Date(alt1Start.getTime() + HOUR_MS);
    const slotAAlt1 = await createAvailabilitySlot(intACtx, {
      startAt: alt1Start,
      endAt: alt1End,
    });
    const slotBAlt1 = await createAvailabilitySlot(intBCtx, {
      startAt: alt1Start,
      endAt: alt1End,
    });

    const alt2Start = new Date(sharedStart.getTime() + 6 * HOUR_MS);
    const alt2End = new Date(alt2Start.getTime() + HOUR_MS);
    const slotAAlt2 = await createAvailabilitySlot(intACtx, {
      startAt: alt2Start,
      endAt: alt2End,
    });
    const slotBAlt2 = await createAvailabilitySlot(intBCtx, {
      startAt: alt2Start,
      endAt: alt2End,
    });

    // RBAC check: hiring_manager cannot create interview round (403)
    await expect(
      createInterviewRound(intACtx, {
        applicationId: app1.id,
        title: "Technical Panel",
        locationType: "online",
        interviewerUserIds: [interviewerA.user.id, interviewerB.user.id],
        slotOptions: [{ availabilitySlotIds: [slotA.id, slotB.id] }],
      })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    // Non-member interviewer rejected (400)
    await expect(
      createInterviewRound(recruiterCtx, {
        applicationId: app1.id,
        title: "Technical Panel",
        locationType: "online",
        interviewerUserIds: [interviewerA.user.id, outsider.user.id],
        slotOptions: [{ availabilitySlotIds: [slotA.id, slotB.id] }],
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "INTERVIEWER_NOT_IN_ORG" });

    // Non-overlapping panel slots rejected (400)
    await expect(
      createInterviewRound(recruiterCtx, {
        applicationId: app1.id,
        title: "Technical Panel",
        locationType: "online",
        interviewerUserIds: [interviewerA.user.id, interviewerB.user.id],
        slotOptions: [{ availabilitySlotIds: [slotA.id, slotBAlt1.id] }],
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "NO_OVERLAPPING_WINDOW" });

    // Round 1 locks [slotA, slotB] in forward order + sibling [slotAAlt1, slotBAlt1]
    const round1 = await createInterviewRound(
      recruiterCtx,
      {
        applicationId: app1.id,
        stageId: interviewStageId,
        title: "Vòng 1: System Design Panel",
        locationType: "online",
        meetingLink: "https://meet.google.com/vn-itjobs-panel-1",
        notesPlain: "Chuẩn bị laptop và demo architecture.",
        minNoticeHours: 4,
        interviewerUserIds: [interviewerA.user.id, interviewerB.user.id],
        slotOptions: [
          { availabilitySlotIds: [slotA.id, slotB.id] },
          { availabilitySlotIds: [slotAAlt1.id, slotBAlt1.id] },
        ],
      },
      { now }
    );

    expect(round1.icsUid).toBe(`${round1.roundId}@vnitjobs.me`);
    expect(round1.icsSequence).toBe(0);

    // Verify firstRespondedAt was set on app1
    const [updatedApp1] = await db
      .select({ firstRespondedAt: applications.firstRespondedAt })
      .from(applications)
      .where(eq(applications.id, app1.id))
      .limit(1);
    expect(updatedApp1?.firstRespondedAt).not.toBeNull();

    // Round 2 locks [slotB, slotA] in REVERSED order + sibling [slotBAlt2, slotAAlt2]
    const round2 = await createInterviewRound(
      recruiterCtx,
      {
        applicationId: app2.id,
        stageId: interviewStageId,
        title: "Vòng 1: System Design Panel",
        locationType: "online",
        meetingLink: "https://meet.google.com/vn-itjobs-panel-2",
        minNoticeHours: 4,
        interviewerUserIds: [interviewerB.user.id, interviewerA.user.id],
        slotOptions: [
          { availabilitySlotIds: [slotB.id, slotA.id] },
          { availabilitySlotIds: [slotBAlt2.id, slotAAlt2.id] },
        ],
      },
      { now }
    );

    sendEmailSpy.mockClear();
    broadcastSpy.mockClear();

    // TRUE CONCURRENT RACE: both candidates simultaneously pick the overlapping 2-interviewer Panel slot
    const [res1, res2] = await Promise.allSettled([
      selectInterviewSlotOption(
        candidate1.user.id,
        { roundId: round1.roundId, optionId: round1.slotOptions[0]!.id },
        { now }
      ),
      selectInterviewSlotOption(
        candidate2.user.id,
        { roundId: round2.roundId, optionId: round2.slotOptions[0]!.id },
        { now }
      ),
    ]);

    const fulfilled = [res1, res2].filter((r) => r.status === "fulfilled");
    const rejected = [res1, res2].filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const winnerResult = fulfilled[0]!.value;
    const loserReason = rejected[0]!.reason;

    expect(loserReason).toBeInstanceOf(SchedulingServiceError);
    expect(loserReason).toMatchObject({
      statusCode: 409,
      code: "SLOT_UNAVAILABLE",
    });

    expect(winnerResult.status).toBe("scheduled");
    expect(winnerResult.icsSequence).toBe(1);
    expect(winnerResult.bookedSlotIds.sort()).toEqual([slotA.id, slotB.id].sort());

    const loserRoundId =
      winnerResult.roundId === round1.roundId ? round2.roundId : round1.roundId;
    const winnerSiblingOptId =
      winnerResult.roundId === round1.roundId
        ? round1.slotOptions[1]!.id
        : round2.slotOptions[1]!.id;
    const loserContestedOptId =
      winnerResult.roundId === round1.roundId
        ? round2.slotOptions[0]!.id
        : round1.slotOptions[0]!.id;
    const loserSiblingOptId =
      winnerResult.roundId === round1.roundId
        ? round2.slotOptions[1]!.id
        : round1.slotOptions[1]!.id;

    expect(winnerResult.affectedOtherRoundIds).toEqual([loserRoundId]);

    // Verify DB state of locked slots
    const dbSlots = await db
      .select({
        id: interviewerAvailabilitySlots.id,
        status: interviewerAvailabilitySlots.status,
        bookedByRoundId: interviewerAvailabilitySlots.bookedByRoundId,
      })
      .from(interviewerAvailabilitySlots)
      .where(inArray(interviewerAvailabilitySlots.id, [slotA.id, slotB.id]));

    expect(dbSlots).toHaveLength(2);
    for (const slot of dbSlots) {
      expect(slot.status).toBe("booked");
      expect(slot.bookedByRoundId).toBe(winnerResult.roundId);
    }

    // Booked slot cannot be cancelled directly -> 409 SLOT_BOOKED_CANCEL_ROUND
    await expect(cancelAvailabilitySlot(intACtx, slotA.id)).rejects.toMatchObject({
      statusCode: 409,
      code: "SLOT_BOOKED_CANCEL_ROUND",
    });

    // listAvailabilitySlots returns bookedRound summary for HR
    const listedWithBooked = await listAvailabilitySlots(recruiterCtx, { status: "booked" });
    expect(listedWithBooked).toHaveLength(2);
    expect(listedWithBooked[0]?.bookedRound?.roundId).toBe(winnerResult.roundId);
    expect(listedWithBooked[0]?.bookedRound?.jobTitle).toBe(job.title);

    // Verify option statuses: chosen = selected, winner sibling = superseded, loser contested = taken_by_other, loser sibling = available
    const dbOptions = await db
      .select({
        id: interviewSlotOptions.id,
        status: interviewSlotOptions.status,
      })
      .from(interviewSlotOptions)
      .where(
        inArray(interviewSlotOptions.id, [
          winnerResult.optionId,
          winnerSiblingOptId,
          loserContestedOptId,
          loserSiblingOptId,
        ])
      );
    const optionStatusMap = new Map(dbOptions.map((o) => [o.id, o.status]));

    expect(optionStatusMap.get(winnerResult.optionId)).toBe("selected");
    expect(optionStatusMap.get(winnerSiblingOptId)).toBe("superseded");
    expect(optionStatusMap.get(loserContestedOptId)).toBe("taken_by_other");
    expect(optionStatusMap.get(loserSiblingOptId)).toBe("available");

    // Post-commit ICS email attachments sent to candidate + 2 interviewers = 3 emails
    expect(sendEmailSpy).toHaveBeenCalledTimes(3);
    for (const call of sendEmailSpy.mock.calls) {
      const arg = call[0];
      expect(arg.attachments).toHaveLength(1);
      expect(arg.attachments?.[0]?.contentType).toContain("text/calendar");
      expect(String(arg.attachments?.[0]?.content)).toContain("METHOD:REQUEST");
      expect(String(arg.attachments?.[0]?.content)).toContain(`UID:${winnerResult.icsUid}`);
      expect(String(arg.attachments?.[0]?.content)).toContain("SEQUENCE:1");
    }

    // Post-commit Realtime broadcasts include `slot_taken` on loser round & `round_updated` on winner round + app
    const broadcastTopics = broadcastSpy.mock.calls.map((c) => ({
      topic: c[0].topic,
      event: c[0].event,
    }));
    expect(broadcastTopics).toContainEqual({
      topic: `round:${loserRoundId}`,
      event: "slot_taken",
    });
    expect(broadcastTopics).toContainEqual({
      topic: `round:${winnerResult.roundId}`,
      event: "round_updated",
    });
    expect(broadcastTopics).toContainEqual({
      topic: `app:${winnerResult.applicationId}`,
      event: "round_updated",
    });
  });

  it("enforces min_notice_hours, committed lazy expiry, reschedule, safe cancel (only own slots), complete, and authorized ICS downloads", async () => {
    const sendEmailSpy = vi
      .spyOn(mailModule, "sendEmail")
      .mockResolvedValue({ id: "mock-email", mode: "dev-log" });
    vi.spyOn(realtimeModule, "broadcastRealtimeEvent").mockResolvedValue({
      delivered: true,
      mode: "local-noop",
    });

    const org = await createTestOrg("lifecycle");
    const recruiter = await signUpTestUser("lc-hr", "HR Lifecycle");
    const assignedHm = await signUpTestUser("lc-hm-ok", "Assigned HM");
    const unassignedHm = await signUpTestUser("lc-hm-no", "Unassigned HM");
    const candA = await signUpTestUser("lc-cand-a", "Candidate A");
    const candB = await signUpTestUser("lc-cand-b", "Candidate B");
    const otherCand = await signUpTestUser("lc-cand-other", "Other Candidate");

    await addOrgMember(org.id, recruiter.user.id, "recruiter");
    await addOrgMember(org.id, assignedHm.user.id, "hiring_manager");
    await addOrgMember(org.id, unassignedHm.user.id, "hiring_manager");

    const recruiterCtx = await requireOrgMember(org.slug, undefined, {
      headers: recruiter.headers,
    });
    const assignedHmCtx = await requireOrgMember(org.slug, undefined, {
      headers: assignedHm.headers,
    });
    const unassignedHmCtx = await requireOrgMember(org.slug, undefined, {
      headers: unassignedHm.headers,
    });

    const { job, interviewStageId } = await createTestJob(
      org.id,
      recruiter.user.id,
      "lifecycle"
    );
    await db.insert(jobCollaborators).values({
      jobId: job.id,
      userId: assignedHm.user.id,
      role: "hiring_manager",
    });

    const appA = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: candA.user.id,
      stageId: interviewStageId,
    });
    const appB = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: candB.user.id,
      stageId: interviewStageId,
    });

    const now = new Date();
    const soonStart = new Date(now.getTime() + 2 * HOUR_MS); // Violates 4h minNoticeHours
    const soonEnd = new Date(soonStart.getTime() + HOUR_MS);
    const laterStart = new Date(now.getTime() + 24 * HOUR_MS);
    const laterEnd = new Date(laterStart.getTime() + HOUR_MS);
    const bStart = new Date(now.getTime() + 30 * HOUR_MS);
    const bEnd = new Date(bStart.getTime() + HOUR_MS);

    const slotSoon = await createAvailabilitySlot(assignedHmCtx, {
      startAt: soonStart,
      endAt: soonEnd,
    });
    const slotLater = await createAvailabilitySlot(assignedHmCtx, {
      startAt: laterStart,
      endAt: laterEnd,
    });
    const slotB = await createAvailabilitySlot(assignedHmCtx, {
      startAt: bStart,
      endAt: bEnd,
    });

    // 1. min_notice_hours violation rolls back cleanly
    const roundA = await createInterviewRound(
      recruiterCtx,
      {
        applicationId: appA.id,
        title: "Technical Deep Dive",
        locationType: "online",
        meetingLink: "https://meet.google.com/lc-round-a",
        minNoticeHours: 4,
        interviewerUserIds: [assignedHm.user.id],
        slotOptions: [
          { availabilitySlotIds: [slotSoon.id] },
          { availabilitySlotIds: [slotLater.id] },
        ],
      },
      { now }
    );

    await expect(
      selectInterviewSlotOption(
        candA.user.id,
        { roundId: roundA.roundId, optionId: roundA.slotOptions[0]!.id },
        { now }
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "MIN_NOTICE_VIOLATION" });

    const [slotSoonAfterRollback] = await db
      .select({ status: interviewerAvailabilitySlots.status })
      .from(interviewerAvailabilitySlots)
      .where(eq(interviewerAvailabilitySlots.id, slotSoon.id))
      .limit(1);
    expect(slotSoonAfterRollback?.status).toBe("open");

    // 2. Book Round A on slotLater and Round B on slotB
    const bookedA = await selectInterviewSlotOption(
      candA.user.id,
      { roundId: roundA.roundId, optionId: roundA.slotOptions[1]!.id },
      { now }
    );
    expect(bookedA.status).toBe("scheduled");

    const roundB = await createInterviewRound(
      recruiterCtx,
      {
        applicationId: appB.id,
        title: "Architecture Round",
        locationType: "offline",
        locationAddress: "Tầng 8, Tòa nhà Bitexco, Quận 1, TP.HCM",
        minNoticeHours: 4,
        interviewerUserIds: [assignedHm.user.id],
        slotOptions: [{ availabilitySlotIds: [slotB.id] }],
      },
      { now }
    );
    await selectInterviewSlotOption(
      candB.user.id,
      { roundId: roundB.roundId, optionId: roundB.slotOptions[0]!.id },
      { now }
    );

    // 3. ICS download route authorization matrix
    const unauthRes = await interviewIcsGet(
      new Request(`http://localhost:3000/api/interviews/${roundA.roundId}/ics`),
      { params: Promise.resolve({ roundId: roundA.roundId }) }
    );
    expect(unauthRes.status).toBe(401);

    const otherCandRes = await interviewIcsGet(
      new Request(`http://localhost:3000/api/interviews/${roundA.roundId}/ics`, {
        headers: otherCand.headers,
      }),
      { params: Promise.resolve({ roundId: roundA.roundId }) }
    );
    expect(otherCandRes.status).toBe(403);

    const unassignedHmRes = await interviewIcsGet(
      new Request(`http://localhost:3000/api/interviews/${roundA.roundId}/ics`, {
        headers: unassignedHm.headers,
      }),
      { params: Promise.resolve({ roundId: roundA.roundId }) }
    );
    expect(unassignedHmRes.status).toBe(403);

    const assignedHmRes = await interviewIcsGet(
      new Request(`http://localhost:3000/api/interviews/${roundA.roundId}/ics`, {
        headers: assignedHm.headers,
      }),
      { params: Promise.resolve({ roundId: roundA.roundId }) }
    );
    expect(assignedHmRes.status).toBe(200);

    const candIcsRes = await interviewIcsGet(
      new Request(`http://localhost:3000/api/interviews/${roundA.roundId}/ics`, {
        headers: candA.headers,
      }),
      { params: Promise.resolve({ roundId: roundA.roundId }) }
    );
    expect(candIcsRes.status).toBe(200);
    expect(candIcsRes.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(candIcsRes.headers.get("cache-control")).toBe("private, no-store");
    const icsText = await candIcsRes.text();
    expect(icsText).toContain("BEGIN:VCALENDAR");
    expect(icsText).toContain(`UID:${roundA.roundId}@vnitjobs.me`);
    expect(icsText).toContain("METHOD:REQUEST");

    // listJobApplicationInterviewRounds enforces hiring_manager job_collaborators guard
    await expect(
      listJobApplicationInterviewRounds(unassignedHmCtx, appA.id, { now })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
    const assignedRounds = await listJobApplicationInterviewRounds(assignedHmCtx, appA.id, { now });
    expect(assignedRounds).toHaveLength(1);

    // 4. Candidate requests reschedule on Round A -> HR cancels Round A -> ONLY slotLater released, slotB stays booked!
    const rescheduleRes = await requestRescheduleInterviewRound(
      candA.user.id,
      { roundId: roundA.roundId, reason: "Có lịch đột xuất từ dự án hiện tại" },
      { now }
    );
    expect(rescheduleRes.status).toBe("reschedule_requested");

    sendEmailSpy.mockClear();
    const cancelRes = await cancelInterviewRound(
      recruiterCtx,
      roundA.roundId,
      "Sắp xếp lại theo yêu cầu ứng viên",
      { now }
    );
    expect(cancelRes.status).toBe("cancelled");
    expect(cancelRes.icsSequence).toBe(2);
    expect(cancelRes.releasedSlotIds).toEqual([slotLater.id]);

    // Verify slotLater is open & slotB is STILL booked by roundB
    const slotStates = await db
      .select({
        id: interviewerAvailabilitySlots.id,
        status: interviewerAvailabilitySlots.status,
        bookedByRoundId: interviewerAvailabilitySlots.bookedByRoundId,
      })
      .from(interviewerAvailabilitySlots)
      .where(inArray(interviewerAvailabilitySlots.id, [slotLater.id, slotB.id]));
    const slotStateMap = new Map(slotStates.map((s) => [s.id, s]));
    expect(slotStateMap.get(slotLater.id)?.status).toBe("open");
    expect(slotStateMap.get(slotLater.id)?.bookedByRoundId).toBeNull();
    expect(slotStateMap.get(slotB.id)?.status).toBe("booked");
    expect(slotStateMap.get(slotB.id)?.bookedByRoundId).toBe(roundB.roundId);

    // METHOD:CANCEL .ics email sent to candidate + interviewer
    expect(sendEmailSpy).toHaveBeenCalledTimes(2);
    for (const call of sendEmailSpy.mock.calls) {
      const attachment = call[0].attachments?.[0];
      expect(attachment?.contentType).toContain("method=CANCEL");
      expect(String(attachment?.content)).toContain("METHOD:CANCEL");
      expect(String(attachment?.content)).toContain("SEQUENCE:2");
    }

    // 5. HR completes Round B
    const completeRes = await completeInterviewRound(recruiterCtx, roundB.roundId, { now });
    expect(completeRes.status).toBe("completed");

    // 6. Committed Lazy Expiry on selectInterviewSlotOption
    const expiringStart = new Date(now.getTime() + 72 * HOUR_MS);
    const expiringEnd = new Date(expiringStart.getTime() + HOUR_MS);
    const slotExp = await createAvailabilitySlot(assignedHmCtx, {
      startAt: expiringStart,
      endAt: expiringEnd,
    });
    const expiringRound = await createInterviewRound(
      recruiterCtx,
      {
        applicationId: appA.id,
        title: "Vòng 2: Expiry Test",
        locationType: "online",
        invitationExpiresAt: new Date(now.getTime() + HOUR_MS),
        interviewerUserIds: [assignedHm.user.id],
        slotOptions: [{ availabilitySlotIds: [slotExp.id] }],
      },
      { now }
    );

    const afterExpiry = new Date(now.getTime() + 2 * HOUR_MS);
    await expect(
      selectInterviewSlotOption(
        candA.user.id,
        { roundId: expiringRound.roundId, optionId: expiringRound.slotOptions[0]!.id },
        { now: afterExpiry }
      )
    ).rejects.toMatchObject({ statusCode: 409, code: "ROUND_INVITATION_EXPIRED" });

    // Confirm expiry was COMMITTED despite throwing 409
    const [expiredRoundRow] = await db
      .select({ status: interviewRounds.status })
      .from(interviewRounds)
      .where(eq(interviewRounds.id, expiringRound.roundId))
      .limit(1);
    expect(expiredRoundRow?.status).toBe("expired");

    const [expiredOptionRow] = await db
      .select({ status: interviewSlotOptions.status })
      .from(interviewSlotOptions)
      .where(eq(interviewSlotOptions.id, expiringRound.slotOptions[0]!.id))
      .limit(1);
    expect(expiredOptionRow?.status).toBe("expired");

    const expiryEvents = await db
      .select({ eventType: applicationEvents.eventType, visibility: applicationEvents.visibility })
      .from(applicationEvents)
      .where(
        and(
          eq(applicationEvents.applicationId, appA.id),
          eq(applicationEvents.eventType, "interview_invitation_expired")
        )
      );
    expect(expiryEvents.length).toBeGreaterThanOrEqual(1);
    expect(expiryEvents[0]?.visibility).toBe("candidate_visible");

    // 7. Committed Lazy Expiry via listCandidateInterviewRounds
    const expiringRound2 = await createInterviewRound(
      recruiterCtx,
      {
        applicationId: appA.id,
        title: "Vòng 3: Read Lazy Expiry",
        locationType: "online",
        invitationExpiresAt: new Date(now.getTime() + HOUR_MS),
        interviewerUserIds: [assignedHm.user.id],
        slotOptions: [{ availabilitySlotIds: [slotExp.id] }],
      },
      { now }
    );

    const candRoundsAfterRead = await listCandidateInterviewRounds(candA.user.id, appA.id, {
      now: afterExpiry,
    });
    const r3 = candRoundsAfterRead.find((r) => r.id === expiringRound2.roundId);
    expect(r3?.status).toBe("expired");
    expect(r3?.slotOptions[0]?.status).toBe("expired");
  });

  it("runs PM-004 cron processor concurrently via Promise.all with strictly-once atomic claim, retry reset on email failure, batch expiry, and bearer auth route", async () => {
    const org = await createTestOrg("cron");
    const recruiter = await signUpTestUser("cron-hr", "Cron HR");
    const interviewer = await signUpTestUser("cron-int", "Cron Interviewer");
    const cand1 = await signUpTestUser("cron-c1", "Cron Candidate 1");
    const cand2 = await signUpTestUser("cron-c2", "Cron Candidate 2");
    const cand3 = await signUpTestUser("cron-c3", "Cron Candidate 3");

    await addOrgMember(org.id, recruiter.user.id, "recruiter");
    await addOrgMember(org.id, interviewer.user.id, "hiring_manager");

    const { job, interviewStageId } = await createTestJob(org.id, recruiter.user.id, "cron");
    const app1 = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: cand1.user.id,
      stageId: interviewStageId,
    });
    const app2 = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: cand2.user.id,
      stageId: interviewStageId,
    });
    const app3 = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: cand3.user.id,
      stageId: interviewStageId,
    });

    // Anchor `now` far in the future so pre-existing rows in DB cannot interfere with our window
    const cronNow = new Date("2035-06-15T10:00:00.000Z");

    // 1. Round in 24h reminder window (cronNow + 24h)
    const round24hId = crypto.randomUUID();
    await db.insert(interviewRounds).values({
      id: round24hId,
      applicationId: app1.id,
      roundNumber: 1,
      title: "Cron 24h Reminder Round",
      locationType: "online",
      meetingLink: "https://meet.google.com/cron-24h",
      status: "scheduled",
      scheduledStartAt: new Date(cronNow.getTime() + 24 * HOUR_MS),
      scheduledEndAt: new Date(cronNow.getTime() + 25 * HOUR_MS),
      icsUid: `${round24hId}@vnitjobs.me`,
      icsSequence: 1,
      createdByUserId: recruiter.user.id,
    });
    await db.insert(interviewRoundInterviewers).values({
      interviewRoundId: round24hId,
      interviewerUserId: interviewer.user.id,
    });

    // 2. Round in 2h reminder window (cronNow + 2h)
    const round2hId = crypto.randomUUID();
    await db.insert(interviewRounds).values({
      id: round2hId,
      applicationId: app2.id,
      roundNumber: 1,
      title: "Cron 2h Reminder Round",
      locationType: "online",
      meetingLink: "https://meet.google.com/cron-2h",
      status: "scheduled",
      scheduledStartAt: new Date(cronNow.getTime() + 2 * HOUR_MS),
      scheduledEndAt: new Date(cronNow.getTime() + 3 * HOUR_MS),
      icsUid: `${round2hId}@vnitjobs.me`,
      icsSequence: 1,
      createdByUserId: recruiter.user.id,
    });
    await db.insert(interviewRoundInterviewers).values({
      interviewRoundId: round2hId,
      interviewerUserId: interviewer.user.id,
    });

    // 3. Overdue awaiting_slot_pick round & overdue pending offer
    const overdueRoundId = crypto.randomUUID();
    await db.insert(interviewRounds).values({
      id: overdueRoundId,
      applicationId: app3.id,
      roundNumber: 1,
      title: "Cron Overdue Round",
      locationType: "online",
      status: "awaiting_slot_pick",
      icsUid: `${overdueRoundId}@vnitjobs.me`,
      icsSequence: 0,
      invitationExpiresAt: new Date(cronNow.getTime() - HOUR_MS),
      createdByUserId: recruiter.user.id,
    });

    const overdueOfferId = crypto.randomUUID();
    await db.insert(offers).values({
      id: overdueOfferId,
      applicationId: app3.id,
      createdByUserId: recruiter.user.id,
      salaryAmount: 55_000_000,
      salaryCurrency: "VND",
      salaryType: "gross",
      status: "pending",
      expiresAt: new Date(cronNow.getTime() - HOUR_MS),
    });

    // First test retry safety: simulate transient Resend outage for 24h round only
    const failingSpy = vi.spyOn(mailModule, "sendEmail").mockImplementation(async (input) => {
      if (input.subject.includes("Cron 24h Reminder Round")) {
        throw new Error("Simulated transient SMTP timeout");
      }
      return { id: "ok-email", mode: "dev-log" };
    });

    const firstRun = await processInterviewRemindersAndExpiries(cronNow);
    expect(firstRun.expiredRoundsCount).toBeGreaterThanOrEqual(1);
    expect(firstRun.expiredOffersCount).toBeGreaterThanOrEqual(1);
    expect(firstRun.reminders24hFailed).toBe(1);
    expect(firstRun.reminders2hSent).toBe(1);

    // Verify overdue round & offer expired cleanly
    const [expiredRound] = await db
      .select({ status: interviewRounds.status })
      .from(interviewRounds)
      .where(eq(interviewRounds.id, overdueRoundId))
      .limit(1);
    expect(expiredRound?.status).toBe("expired");

    const [expiredOffer] = await db
      .select({ status: offers.status })
      .from(offers)
      .where(eq(offers.id, overdueOfferId))
      .limit(1);
    expect(expiredOffer?.status).toBe("expired");

    // Failed 24h round MUST have reminder24hSentAt reset to NULL for clean retry!
    const [r24AfterFail] = await db
      .select({ reminder24hSentAt: interviewRounds.reminder24hSentAt })
      .from(interviewRounds)
      .where(eq(interviewRounds.id, round24hId))
      .limit(1);
    expect(r24AfterFail?.reminder24hSentAt).toBeNull();

    // Reset round2h reminder flag too so we test BOTH 24h and 2h under TRUE Promise.all concurrency
    await db
      .update(interviewRounds)
      .set({ reminder2hSentAt: null })
      .where(eq(interviewRounds.id, round2hId));

    failingSpy.mockRestore();
    const successSpy = vi
      .spyOn(mailModule, "sendEmail")
      .mockResolvedValue({ id: "cron-ok", mode: "dev-log" });

    // TRUE CONCURRENT CRON INVOCATION: 2 parallel workers racing on the exact same due rounds
    const [runA, runB] = await Promise.all([
      processInterviewRemindersAndExpiries(cronNow),
      processInterviewRemindersAndExpiries(cronNow),
    ]);

    expect(runA.reminders24hClaimed + runB.reminders24hClaimed).toBe(1);
    expect(runA.reminders24hSent + runB.reminders24hSent).toBe(1);
    expect(runA.reminders2hClaimed + runB.reminders2hClaimed).toBe(1);
    expect(runA.reminders2hSent + runB.reminders2hSent).toBe(1);

    // 2 rounds × (1 candidate + 1 interviewer) = strictly 4 emails across BOTH concurrent runs!
    expect(successSpy).toHaveBeenCalledTimes(4);

    // Verify reminder timestamps are now set
    const [r24Done] = await db
      .select({ reminder24hSentAt: interviewRounds.reminder24hSentAt })
      .from(interviewRounds)
      .where(eq(interviewRounds.id, round24hId))
      .limit(1);
    const [r2Done] = await db
      .select({ reminder2hSentAt: interviewRounds.reminder2hSentAt })
      .from(interviewRounds)
      .where(eq(interviewRounds.id, round2hId))
      .limit(1);
    expect(r24Done?.reminder24hSentAt).not.toBeNull();
    expect(r2Done?.reminder2hSentAt).not.toBeNull();

    // Verify candidate notifications inserted for 24h reminder strictly once
    const cand1Notifs = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, cand1.user.id),
          eq(notifications.type, "interview_reminder_24h")
        )
      );
    expect(cand1Notifs).toHaveLength(1);

    // Route handler auth check (/api/cron/interview-reminders POST & GET)
    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-interview-reminders-cron-secret-32chars";
    try {
      const unauthPost = await cronRemindersPost(
        new Request("http://localhost:3000/api/cron/interview-reminders", { method: "POST" })
      );
      expect(unauthPost.status).toBe(401);

      const badSecretPost = await cronRemindersPost(
        new Request("http://localhost:3000/api/cron/interview-reminders", {
          method: "POST",
          headers: { authorization: "Bearer wrong-secret-value-12345" },
        })
      );
      expect(badSecretPost.status).toBe(401);

      const okPost = await cronRemindersPost(
        new Request("http://localhost:3000/api/cron/interview-reminders", {
          method: "POST",
          headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
        })
      );
      expect(okPost.status).toBe(200);
      const okPostBody = (await okPost.json()) as { ok: boolean };
      expect(okPostBody.ok).toBe(true);

      const okGet = await cronRemindersGet(
        new Request("http://localhost:3000/api/cron/interview-reminders", {
          method: "GET",
          headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
        })
      );
      expect(okGet.status).toBe(200);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.CRON_SECRET;
      } else {
        process.env.CRON_SECRET = prevSecret;
      }
    }
  });

  it("exposes typed Server Actions with URL-scoped RBAC and error code mapping", async () => {
    vi.spyOn(mailModule, "sendEmail").mockResolvedValue({ id: "act-email", mode: "dev-log" });
    vi.spyOn(realtimeModule, "broadcastRealtimeEvent").mockResolvedValue({
      delivered: true,
      mode: "local-noop",
    });

    const org = await createTestOrg("actions");
    const recruiter = await signUpTestUser("act-hr", "Action HR");
    const hm = await signUpTestUser("act-hm", "Action HM");
    const cand = await signUpTestUser("act-cand", "Action Candidate");

    await addOrgMember(org.id, recruiter.user.id, "recruiter");
    await addOrgMember(org.id, hm.user.id, "hiring_manager");

    const { job, interviewStageId } = await createTestJob(org.id, recruiter.user.id, "actions");
    const app = await createTestApplication({
      jobId: job.id,
      organizationId: org.id,
      candidateUserId: cand.user.id,
      stageId: interviewStageId,
    });

    const start1 = new Date(Date.now() + 48 * HOUR_MS);
    const end1 = new Date(start1.getTime() + HOUR_MS);
    const start2 = new Date(Date.now() + 52 * HOUR_MS);
    const end2 = new Date(start2.getTime() + HOUR_MS);

    hoisted.currentHeaders = hm.headers;
    const slotRes1 = await createAvailabilitySlotAction(org.slug, {
      startAt: start1.toISOString(),
      endAt: end1.toISOString(),
    });
    expect(slotRes1.ok).toBe(true);
    if (!slotRes1.ok) {
      throw new Error("Expected slotRes1 ok");
    }

    hoisted.currentHeaders = hm.headers;
    const slotRes2 = await createAvailabilitySlotAction(org.slug, {
      startAt: start2.toISOString(),
      endAt: end2.toISOString(),
    });
    expect(slotRes2.ok).toBe(true);
    if (!slotRes2.ok) {
      throw new Error("Expected slotRes2 ok");
    }

    // Hiring manager blocked from creating round via Server Action
    hoisted.currentHeaders = hm.headers;
    const forbiddenRound = await createInterviewRoundAction(org.slug, {
      applicationId: app.id,
      title: "Forbidden HM Round",
      locationType: "online",
      interviewerUserIds: [hm.user.id],
      slotOptions: [{ availabilitySlotIds: [slotRes1.data.id] }],
    });
    expect(forbiddenRound).toMatchObject({ ok: false, statusCode: 403, code: "FORBIDDEN" });

    // Recruiter creates round -> candidate selects slot -> candidate requests reschedule -> recruiter cancels
    hoisted.currentHeaders = recruiter.headers;
    const roundRes = await createInterviewRoundAction(org.slug, {
      applicationId: app.id,
      title: "Action Round 1",
      locationType: "online",
      meetingLink: "https://meet.google.com/action-round-1",
      interviewerUserIds: [hm.user.id],
      slotOptions: [{ availabilitySlotIds: [slotRes1.data.id] }],
    });
    expect(roundRes.ok).toBe(true);
    if (!roundRes.ok) {
      throw new Error("Expected roundRes ok");
    }

    hoisted.currentHeaders = cand.headers;
    const selectRes = await selectInterviewSlotOptionAction({
      roundId: roundRes.data.roundId,
      optionId: roundRes.data.slotOptions[0]!.id,
    });
    expect(selectRes.ok).toBe(true);

    hoisted.currentHeaders = hm.headers;
    const bookedCancelRes = await cancelAvailabilitySlotAction(org.slug, slotRes1.data.id);
    expect(bookedCancelRes).toMatchObject({
      ok: false,
      statusCode: 409,
      code: "SLOT_BOOKED_CANCEL_ROUND",
    });

    hoisted.currentHeaders = cand.headers;
    const rescheduleRes = await requestRescheduleInterviewRoundAction({
      roundId: roundRes.data.roundId,
      reason: "Đổi sang khung giờ chiều",
    });
    expect(rescheduleRes).toMatchObject({
      ok: true,
      data: { status: "reschedule_requested" },
    });

    hoisted.currentHeaders = recruiter.headers;
    const cancelRoundRes = await cancelInterviewRoundAction(org.slug, {
      roundId: roundRes.data.roundId,
      reason: "Tạo lại vòng mới",
    });
    expect(cancelRoundRes).toMatchObject({
      ok: true,
      data: { status: "cancelled" },
    });

    // Second round: create -> book -> complete
    hoisted.currentHeaders = recruiter.headers;
    const round2Res = await createInterviewRoundAction(org.slug, {
      applicationId: app.id,
      title: "Action Round 2",
      locationType: "online",
      interviewerUserIds: [hm.user.id],
      slotOptions: [{ availabilitySlotIds: [slotRes2.data.id] }],
    });
    expect(round2Res.ok).toBe(true);
    if (!round2Res.ok) {
      throw new Error("Expected round2Res ok");
    }

    hoisted.currentHeaders = cand.headers;
    const book2Res = await selectInterviewSlotOptionAction({
      roundId: round2Res.data.roundId,
      optionId: round2Res.data.slotOptions[0]!.id,
    });
    expect(book2Res.ok).toBe(true);

    hoisted.currentHeaders = recruiter.headers;
    const completeRes = await completeInterviewRoundAction(org.slug, round2Res.data.roundId);
    expect(completeRes).toMatchObject({
      ok: true,
      data: { status: "completed" },
    });
  });
});
