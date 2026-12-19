// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({ currentHeaders: new Headers() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => hoisted.currentHeaders) }));
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET as getWorkspaceApplicationCvRoute } from "@/app/api/workspace/[orgSlug]/applications/[applicationId]/cv/route";
import { GET as exportJobApplicantsCsvRoute } from "@/app/api/workspace/[orgSlug]/jobs/[jobId]/export-csv/route";
import { closeDb, db } from "@/db";
import {
  applicationEvents,
  applications,
  auditLogs,
  candidateCvs,
  candidateProfiles,
  interviewerAvailabilitySlots,
  interviewRounds,
  interviewSlotOptions,
  jobCollaborators,
  jobPipelineStages,
  jobs,
  jobSkills,
  notifications,
  offers,
  sessions,
  skills,
  users,
} from "@/db/schema";
import { runSeed } from "@/db/seed";
import { SEED_JOB_IDS } from "@/db/seed/jobs.seed";
import {
  SEED_DEFAULT_PASSWORD,
  SEED_ORG_IDS,
  SEED_USER_IDS,
} from "@/db/seed/users-orgs.seed";
import { getCandidateApplicationDetail } from "@/features/applications/queries";
import {
  ApplicationServiceError,
  submitDirectApplication,
} from "@/features/applications/service";
import {
  addApplicationInternalNoteAction,
  getWorkspaceApplicationDetailAction,
  listJobApplicantsAction,
  listWorkspaceAtsJobsAction,
  markApplicationViewedAction,
  moveApplicationStageAction,
  rejectApplicationAction,
} from "@/features/ats/applicants/actions";
import {
  createCustomPipelineStageAction,
  deleteCustomPipelineStageAction,
  listAssignableOrgMembersAction,
  listJobCollaboratorsAction,
  listJobPipelineStagesAction,
  removeJobCollaboratorAction,
  renamePipelineStageAction,
  reorderPipelineStagesAction,
  upsertJobCollaboratorAction,
} from "@/features/ats/pipeline/actions";
import { DEFAULT_JOB_PIPELINE_STAGES } from "@/features/workspace/jobs/schemas";
import { CSV_UTF8_BOM } from "@/lib/csv";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";
import { putPrivateObject } from "@/lib/storage";

const TEST_RUN_ID = randomUUID().slice(0, 8);
const SAMPLE_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj <<>> endobj\n% ATS Track A Test CV\n%%EOF\n",
  "utf8"
);

const createdUserIds: string[] = [];
const createdJobIds: string[] = [];
const createdApplicationIds: string[] = [];
const createdSlotIds: string[] = [];
let tempStorageDir = "";
let previousLocalStorageDir: string | undefined;

function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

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
  const cookieHeader = extractCookieHeader(response);
  expect(cookieHeader).toContain("better-auth.session_token=");
  return new Headers({ cookie: cookieHeader });
}

async function createTestCandidate(tag: string, name: string) {
  const email = `ats-tracka-${TEST_RUN_ID}-${tag}@example.com`;
  const password = `StrongPass!${TEST_RUN_ID}77`;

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

  await db.insert(candidateProfiles).values({
    userId: payload.user.id,
    headline: `Senior Backend Engineer ${tag}`,
    level: "senior",
    yearsOfExperience: 5,
    profileCompletenessScore: 85,
  });

  const cvId = randomUUID();
  const storageKey = `candidates/${payload.user.id}/${cvId}.pdf`;
  await putPrivateObject(storageKey, SAMPLE_PDF, "application/pdf");

  await db.insert(candidateCvs).values({
    id: cvId,
    candidateUserId: payload.user.id,
    label: `CV ${tag}`,
    source: "uploaded_pdf",
    storageKey,
    originalFilename: `cv-${tag}.pdf`,
    fileSizeBytes: SAMPLE_PDF.byteLength,
    sha256Hash: sha256(`cv-${tag}-${TEST_RUN_ID}`),
    extractedText: "TypeScript Next.js PostgreSQL Distributed Systems",
    isDefault: true,
  });

  return {
    user: payload.user,
    cvId,
    storageKey,
    headers: new Headers({ cookie: extractCookieHeader(response) }),
  };
}

async function createIsolatedTestJob(organizationId: string, suffix: string) {
  const jobId = randomUUID();
  const slug = `ats-tracka-${suffix}-${TEST_RUN_ID}`;
  await db.insert(jobs).values({
    id: jobId,
    organizationId,
    createdByUserId: SEED_USER_IDS.hrLead,
    title: `ATS Integration Test Job ${suffix}`,
    slug,
    level: "senior",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 40_000_000,
    salaryMax: 60_000_000,
    salaryMinVndGrossEquiv: 40_000_000,
    salaryMaxVndGrossEquiv: 60_000_000,
    descriptionHtml: "<p>ATS integration test role</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: new Date("2026-03-01T00:00:00Z"),
    firstPublishedAt: new Date("2026-03-01T00:00:00Z"),
    deadlineAt: new Date("2028-12-31T00:00:00Z"),
    contentHash: sha256(`job-${jobId}`),
  });
  createdJobIds.push(jobId);

  const stageRows = DEFAULT_JOB_PIPELINE_STAGES.map((stage) => ({
    id: randomUUID(),
    jobId,
    name: stage.name,
    stageType: stage.stageType,
    sortOrder: stage.sortOrder,
    isSystemLocked: stage.isSystemLocked,
  }));
  await db.insert(jobPipelineStages).values(stageRows);

  return {
    id: jobId,
    slug,
    stages: stageRows,
  };
}

async function createDirectApp(params: {
  jobId: string;
  organizationId: string;
  candidateUserId: string;
  cvId: string;
  cvFilename?: string;
  coverLetter?: string | null;
  knockoutFailed?: boolean;
}) {
  const [appliedStage] = await db
    .select({ id: jobPipelineStages.id })
    .from(jobPipelineStages)
    .where(
      and(
        eq(jobPipelineStages.jobId, params.jobId),
        eq(jobPipelineStages.stageType, "applied")
      )
    )
    .limit(1);

  const appId = randomUUID();
  const snapshotKey = `applications/${appId}/v1-${TEST_RUN_ID}.pdf`;
  await putPrivateObject(snapshotKey, SAMPLE_PDF, "application/pdf");

  await db.insert(applications).values({
    id: appId,
    jobId: params.jobId,
    organizationId: params.organizationId,
    candidateUserId: params.candidateUserId,
    source: "direct_apply",
    currentStageId: appliedStage?.id ?? null,
    lifecycleState: "active",
    cvSourceId: params.cvId,
    cvVersionNo: 1,
    cvSnapshotStorageKey: snapshotKey,
    cvSnapshotFilename: params.cvFilename ?? "candidate-cv.pdf",
    cvSnapshotSha256: sha256(snapshotKey),
    coverLetter: params.coverLetter ?? null,
    knockoutFailed: params.knockoutFailed ?? false,
  });

  createdApplicationIds.push(appId);
  return appId;
}

describe("ATS Pipeline, Collaborators, Applicants RBAC, Rejection Atomicity & CSV Export (Postgres)", () => {
  let hrLeadHeaders: Headers;
  let recruiterHeaders: Headers;
  let techLeadHeaders: Headers;

  beforeAll(async () => {
    previousLocalStorageDir = process.env.LOCAL_CV_STORAGE_DIR;
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), `vnitjobs-ats-${TEST_RUN_ID}-`));
    process.env.LOCAL_CV_STORAGE_DIR = tempStorageDir;
    resetInMemoryRateLimitStore();

    await runSeed();

    hrLeadHeaders = await signInSeedUser("hr-lead@techviet.vn");
    recruiterHeaders = await signInSeedUser("recruiter@techviet.vn");
    techLeadHeaders = await signInSeedUser("techlead@techviet.vn");
  });

  beforeEach(() => {
    hoisted.currentHeaders = new Headers();
  });

  afterAll(async () => {
    if (createdSlotIds.length > 0) {
      await db
        .delete(interviewerAvailabilitySlots)
        .where(inArray(interviewerAvailabilitySlots.id, createdSlotIds));
    }
    if (createdApplicationIds.length > 0) {
      await db
        .delete(applications)
        .where(inArray(applications.id, createdApplicationIds));
    }
    if (createdJobIds.length > 0) {
      await db
        .delete(auditLogs)
        .where(inArray(auditLogs.targetId, createdJobIds));
      await db.delete(jobs).where(inArray(jobs.id, createdJobIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    if (tempStorageDir) {
      await fs.rm(tempStorageDir, { recursive: true, force: true });
    }
    if (previousLocalStorageDir === undefined) {
      delete process.env.LOCAL_CV_STORAGE_DIR;
    } else {
      process.env.LOCAL_CV_STORAGE_DIR = previousLocalStorageDir;
    }
    await closeDb();
  });

  it("1. enforces techlead@techviet.vn job-scoped & cross-org isolation (assigned vs unassigned, techviet-labs vs saigoncloud)", async () => {
    // Pollute activeOrganizationId with saigoncloud to verify URL-scoped isolation never trusts it
    await db
      .update(sessions)
      .set({ activeOrganizationId: SEED_ORG_IDS.saigonCloud })
      .where(eq(sessions.userId, SEED_USER_IDS.techLead));

    hoisted.currentHeaders = techLeadHeaders;
    const techLeadTvJobs = await listWorkspaceAtsJobsAction("techviet-labs");
    expect(techLeadTvJobs.ok).toBe(true);
    if (!techLeadTvJobs.ok) return;

    const techLeadTvJobIds = techLeadTvJobs.data.map((j) => j.id);
    expect(techLeadTvJobIds).toContain(SEED_JOB_IDS.tvSeniorFullstack);
    expect(techLeadTvJobIds).toContain(SEED_JOB_IDS.tvMiddleGoBackend);
    expect(techLeadTvJobIds).not.toContain(SEED_JOB_IDS.tvLeadPlatform);
    expect(techLeadTvJobIds).not.toContain(SEED_JOB_IDS.tvInternFrontend);
    expect(techLeadTvJobIds).not.toContain(SEED_JOB_IDS.scSeniorJavaSpring);

    hoisted.currentHeaders = techLeadHeaders;
    const techLeadScJobs = await listWorkspaceAtsJobsAction("saigoncloud");
    expect(techLeadScJobs.ok).toBe(true);
    if (!techLeadScJobs.ok) return;

    const techLeadScJobIds = techLeadScJobs.data.map((j) => j.id);
    expect(techLeadScJobIds).toContain(SEED_JOB_IDS.scSeniorJavaSpring);
    expect(techLeadScJobIds).not.toContain(SEED_JOB_IDS.scMiddleDevopsCloud);
    expect(techLeadScJobIds).not.toContain(SEED_JOB_IDS.tvSeniorFullstack);

    // HR Lead sees all non-deleted TechViet jobs including unassigned tvLeadPlatform
    hoisted.currentHeaders = hrLeadHeaders;
    const hrLeadTvJobs = await listWorkspaceAtsJobsAction("techviet-labs");
    expect(hrLeadTvJobs.ok).toBe(true);
    if (!hrLeadTvJobs.ok) return;
    expect(hrLeadTvJobs.data.map((j) => j.id)).toContain(SEED_JOB_IDS.tvLeadPlatform);

    // Seed applications on assigned TV job, unassigned TV job, and assigned SC job
    const cand = await createTestCandidate("rbac", "Nguyễn Văn RBAC");
    const assignedTvAppId = await createDirectApp({
      jobId: SEED_JOB_IDS.tvSeniorFullstack,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
    });
    const unassignedTvAppId = await createDirectApp({
      jobId: SEED_JOB_IDS.tvLeadPlatform,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
    });
    const assignedScAppId = await createDirectApp({
      jobId: SEED_JOB_IDS.scSeniorJavaSpring,
      organizationId: SEED_ORG_IDS.saigonCloud,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
    });

    // Assigned job in techviet-labs -> PASS
    hoisted.currentHeaders = techLeadHeaders;
    const assignedList = await listJobApplicantsAction(
      "techviet-labs",
      SEED_JOB_IDS.tvSeniorFullstack,
      { search: "RBAC" }
    );
    expect(assignedList.ok).toBe(true);
    if (assignedList.ok) {
      expect(assignedList.data.applicants.some((a) => a.id === assignedTvAppId)).toBe(true);
    }

    // Unassigned job in techviet-labs -> 403 Forbidden
    hoisted.currentHeaders = techLeadHeaders;
    const unassignedList = await listJobApplicantsAction(
      "techviet-labs",
      SEED_JOB_IDS.tvLeadPlatform,
      {}
    );
    expect(unassignedList.ok).toBe(false);
    if (!unassignedList.ok) {
      expect(unassignedList.statusCode).toBe(403);
    }

    hoisted.currentHeaders = techLeadHeaders;
    const unassignedDetail = await getWorkspaceApplicationDetailAction(
      "techviet-labs",
      unassignedTvAppId
    );
    expect(unassignedDetail.ok).toBe(false);
    if (!unassignedDetail.ok) {
      expect(unassignedDetail.statusCode).toBe(403);
    }

    // Cross-org IDOR: SaigonCloud application requested via techviet-labs URL -> 403
    hoisted.currentHeaders = techLeadHeaders;
    const crossOrgDetail = await getWorkspaceApplicationDetailAction(
      "techviet-labs",
      assignedScAppId
    );
    expect(crossOrgDetail.ok).toBe(false);
    if (!crossOrgDetail.ok) {
      expect(crossOrgDetail.statusCode).toBe(403);
    }

    const crossOrgCvRes = await getWorkspaceApplicationCvRoute(
      new Request(
        `http://localhost:3000/api/workspace/techviet-labs/applications/${assignedScAppId}/cv`,
        { headers: techLeadHeaders }
      ),
      { params: Promise.resolve({ orgSlug: "techviet-labs", applicationId: assignedScAppId }) }
    );
    expect(crossOrgCvRes.status).toBe(403);

    // Unassigned job CV route -> 403
    const unassignedCvRes = await getWorkspaceApplicationCvRoute(
      new Request(
        `http://localhost:3000/api/workspace/techviet-labs/applications/${unassignedTvAppId}/cv`,
        { headers: techLeadHeaders }
      ),
      {
        params: Promise.resolve({
          orgSlug: "techviet-labs",
          applicationId: unassignedTvAppId,
        }),
      }
    );
    expect(unassignedCvRes.status).toBe(403);

    // Assigned job in saigoncloud via saigoncloud URL -> PASS
    hoisted.currentHeaders = techLeadHeaders;
    const scDetail = await getWorkspaceApplicationDetailAction("saigoncloud", assignedScAppId);
    expect(scDetail.ok).toBe(true);
    if (scDetail.ok) {
      expect(scDetail.data.cvSnapshotUrl).toBe(
        `/api/workspace/saigoncloud/applications/${assignedScAppId}/cv`
      );
    }

    // Hiring manager CAN add internal note on assigned job, and it NEVER leaks to candidate
    hoisted.currentHeaders = techLeadHeaders;
    const noteRes = await addApplicationInternalNoteAction("techviet-labs", {
      applicationId: assignedTvAppId,
      notePlain: "SECRET_INTERNAL_TECHLEAD_NOTE: Strong architecture depth.",
    });
    expect(noteRes.ok).toBe(true);

    hoisted.currentHeaders = techLeadHeaders;
    const workspaceDetail = await getWorkspaceApplicationDetailAction(
      "techviet-labs",
      assignedTvAppId
    );
    expect(workspaceDetail.ok).toBe(true);
    if (workspaceDetail.ok) {
      expect(
        workspaceDetail.data.timeline.some(
          (ev) =>
            ev.eventType === "internal_note" &&
            ev.visibility === "internal_only" &&
            ev.payloadJson?.notePlain ===
              "SECRET_INTERNAL_TECHLEAD_NOTE: Strong architecture depth."
        )
      ).toBe(true);
    }

    const candidateDetail = await getCandidateApplicationDetail(cand.user.id, assignedTvAppId);
    expect(candidateDetail).not.toBeNull();
    expect(
      candidateDetail?.events.some((ev) => ev.eventType === "internal_note")
    ).toBe(false);

    // Hiring manager CANNOT add internal note on unassigned job (403)
    hoisted.currentHeaders = techLeadHeaders;
    const unassignedNoteRes = await addApplicationInternalNoteAction("techviet-labs", {
      applicationId: unassignedTvAppId,
      notePlain: "Should be blocked",
    });
    expect(unassignedNoteRes.ok).toBe(false);
    if (!unassignedNoteRes.ok) {
      expect(unassignedNoteRes.statusCode).toBe(403);
    }

    // Hiring manager CANNOT move stage or reject on assigned job (403)
    hoisted.currentHeaders = techLeadHeaders;
    const stagesRes = await listJobPipelineStagesAction(
      "techviet-labs",
      SEED_JOB_IDS.tvSeniorFullstack
    );
    expect(stagesRes.ok).toBe(true);
    const screeningStage = stagesRes.ok
      ? stagesRes.data.find((s) => s.stageType === "screening")
      : undefined;
    expect(screeningStage).toBeDefined();

    hoisted.currentHeaders = techLeadHeaders;
    const hmMoveRes = await moveApplicationStageAction("techviet-labs", {
      applicationId: assignedTvAppId,
      targetStageId: screeningStage!.id,
    });
    expect(hmMoveRes.ok).toBe(false);
    if (!hmMoveRes.ok) {
      expect(hmMoveRes.statusCode).toBe(403);
    }

    hoisted.currentHeaders = techLeadHeaders;
    const hmRejectRes = await rejectApplicationAction("techviet-labs", {
      applicationId: assignedTvAppId,
      rejectionReasonCode: "experience_gap",
    });
    expect(hmRejectRes.ok).toBe(false);
    if (!hmRejectRes.ok) {
      expect(hmRejectRes.statusCode).toBe(403);
    }
  });

  it("2. protects isSystemLocked stages, enforces STAGE_IN_USE, and validates same-org job collaborators", async () => {
    const testJob = await createIsolatedTestJob(SEED_ORG_IDS.techvietLabs, "pipeline");
    const appliedStage = testJob.stages.find((s) => s.stageType === "applied")!;
    const screeningStage = testJob.stages.find((s) => s.stageType === "screening")!;
    const interviewStage = testJob.stages.find((s) => s.stageType === "interview")!;
    const offerStage = testJob.stages.find((s) => s.stageType === "offer")!;
    const hiredStage = testJob.stages.find((s) => s.stageType === "hired")!;
    const rejectedStage = testJob.stages.find((s) => s.stageType === "rejected")!;
    const withdrawnStage = testJob.stages.find((s) => s.stageType === "withdrawn")!;

    // Hiring manager gets 403 on pipeline stage & collaborator mutations
    hoisted.currentHeaders = techLeadHeaders;
    const hmCreateStage = await createCustomPipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      name: "Live Coding",
      stageType: "interview",
    });
    expect(hmCreateStage.ok).toBe(false);
    if (!hmCreateStage.ok) {
      expect(hmCreateStage.statusCode).toBe(403);
    }

    // Recruiter creates a custom stage
    hoisted.currentHeaders = recruiterHeaders;
    const created = await createCustomPipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      name: "System Design Round",
      stageType: "interview",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.isSystemLocked).toBe(false);

    // Rename custom stage
    hoisted.currentHeaders = recruiterHeaders;
    const renamed = await renamePipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      stageId: created.data.id,
      name: "System Design & Architecture",
    });
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.data.name).toBe("System Design & Architecture");
    }

    // Protect isSystemLocked = true stages on stageType change AND delete
    hoisted.currentHeaders = recruiterHeaders;
    const mutateLockedType = await renamePipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      stageId: appliedStage.id,
      name: "Ứng tuyển",
      stageType: "screening",
    });
    expect(mutateLockedType.ok).toBe(false);
    if (!mutateLockedType.ok) {
      expect([403, 409]).toContain(mutateLockedType.statusCode);
      expect(mutateLockedType.code).toBe("STAGE_SYSTEM_LOCKED");
    }

    hoisted.currentHeaders = recruiterHeaders;
    const deleteLocked = await deleteCustomPipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      stageId: rejectedStage.id,
    });
    expect(deleteLocked.ok).toBe(false);
    if (!deleteLocked.ok) {
      expect([403, 409]).toContain(deleteLocked.statusCode);
      expect(deleteLocked.code).toBe("STAGE_SYSTEM_LOCKED");
    }

    // Reorder custom stage before interviewStage
    hoisted.currentHeaders = recruiterHeaders;
    const reordered = await reorderPipelineStagesAction("techviet-labs", {
      jobId: testJob.id,
      orderedStageIds: [
        appliedStage.id,
        screeningStage.id,
        created.data.id,
        interviewStage.id,
        offerStage.id,
        hiredStage.id,
        rejectedStage.id,
        withdrawnStage.id,
      ],
    });
    expect(reordered.ok).toBe(true);
    if (reordered.ok) {
      expect(reordered.data[2]?.id).toBe(created.data.id);
      expect(reordered.data[2]?.sortOrder).toBe(2);
    }

    // STAGE_IN_USE protection: move an applicant into custom stage, then try deleting it
    const cand = await createTestCandidate("stage-in-use", "Trần Stage InUse");
    const appId = await createDirectApp({
      jobId: testJob.id,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
    });

    hoisted.currentHeaders = recruiterHeaders;
    const moveIntoCustom = await moveApplicationStageAction("techviet-labs", {
      applicationId: appId,
      targetStageId: created.data.id,
    });
    expect(moveIntoCustom.ok).toBe(true);

    hoisted.currentHeaders = recruiterHeaders;
    const deleteInUse = await deleteCustomPipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      stageId: created.data.id,
    });
    expect(deleteInUse.ok).toBe(false);
    if (!deleteInUse.ok) {
      expect(deleteInUse.statusCode).toBe(409);
      expect(deleteInUse.code).toBe("STAGE_IN_USE");
    }

    // Move applicant out -> delete succeeds
    hoisted.currentHeaders = recruiterHeaders;
    const moveOut = await moveApplicationStageAction("techviet-labs", {
      applicationId: appId,
      targetStageId: interviewStage.id,
    });
    expect(moveOut.ok).toBe(true);

    hoisted.currentHeaders = recruiterHeaders;
    const deleteNow = await deleteCustomPipelineStageAction("techviet-labs", {
      jobId: testJob.id,
      stageId: created.data.id,
    });
    expect(deleteNow.ok).toBe(true);

    // Collaborator management: list assignable members, upsert same-org member, reject non-org outsider
    hoisted.currentHeaders = recruiterHeaders;
    const assignable = await listAssignableOrgMembersAction("techviet-labs");
    expect(assignable.ok).toBe(true);
    if (assignable.ok) {
      expect(assignable.data.some((m) => m.userId === SEED_USER_IDS.techLead)).toBe(true);
    }

    hoisted.currentHeaders = recruiterHeaders;
    const upsertSameOrg = await upsertJobCollaboratorAction("techviet-labs", {
      jobId: testJob.id,
      userId: SEED_USER_IDS.techLead,
      role: "hiring_manager",
    });
    expect(upsertSameOrg.ok).toBe(true);

    // Outsider candidate is NOT in techviet-labs members -> 404 ORG_MEMBER_NOT_FOUND
    hoisted.currentHeaders = recruiterHeaders;
    const upsertOutsider = await upsertJobCollaboratorAction("techviet-labs", {
      jobId: testJob.id,
      userId: cand.user.id,
      role: "interviewer",
    });
    expect(upsertOutsider.ok).toBe(false);
    if (!upsertOutsider.ok) {
      expect([400, 404]).toContain(upsertOutsider.statusCode);
      expect(upsertOutsider.code).toBe("ORG_MEMBER_NOT_FOUND");
    }

    // Hiring manager can now list collaborators on newly assigned testJob, but cannot remove
    hoisted.currentHeaders = techLeadHeaders;
    const listCollabs = await listJobCollaboratorsAction("techviet-labs", testJob.id);
    expect(listCollabs.ok).toBe(true);
    if (listCollabs.ok) {
      expect(listCollabs.data.some((c) => c.userId === SEED_USER_IDS.techLead)).toBe(true);
    }

    hoisted.currentHeaders = techLeadHeaders;
    const hmRemoveCollab = await removeJobCollaboratorAction("techviet-labs", {
      jobId: testJob.id,
      userId: SEED_USER_IDS.techLead,
    });
    expect(hmRemoveCollab.ok).toBe(false);
    if (!hmRemoveCollab.ok) {
      expect(hmRemoveCollab.statusCode).toBe(403);
    }

    hoisted.currentHeaders = recruiterHeaders;
    const removeCollab = await removeJobCollaboratorAction("techviet-labs", {
      jobId: testJob.id,
      userId: SEED_USER_IDS.techLead,
    });
    expect(removeCollab.ok).toBe(true);
  });

  it("3. idempotently sets firstViewedAt via CV route & updates firstRespondedAt on stage transition", async () => {
    const testJob = await createIsolatedTestJob(SEED_ORG_IDS.techvietLabs, "viewed");
    const screeningStage = testJob.stages.find((s) => s.stageType === "screening")!;
    const interviewStage = testJob.stages.find((s) => s.stageType === "interview")!;
    const hiredStage = testJob.stages.find((s) => s.stageType === "hired")!;

    await db.insert(jobCollaborators).values({
      jobId: testJob.id,
      userId: SEED_USER_IDS.techLead,
      role: "hiring_manager",
    });

    const cand = await createTestCandidate("viewed", "Lê Văn Viewed");
    const appId = await createDirectApp({
      jobId: testJob.id,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
      cvFilename: "le-van-viewed-cv.pdf",
    });

    // Fetch CV PDF via workspace route -> stamps firstViewedAt + serves sandboxed PDF headers
    const cvRes = await getWorkspaceApplicationCvRoute(
      new Request(
        `http://localhost:3000/api/workspace/techviet-labs/applications/${appId}/cv`,
        { headers: techLeadHeaders }
      ),
      { params: Promise.resolve({ orgSlug: "techviet-labs", applicationId: appId }) }
    );
    expect(cvRes.status).toBe(200);
    expect(cvRes.headers.get("Content-Type")).toBe("application/pdf");
    expect(cvRes.headers.get("Content-Disposition")).toContain("inline;");
    expect(cvRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cvRes.headers.get("Content-Security-Policy")).toBe(
      "default-src 'self'; object-src 'self'; script-src 'none'; frame-ancestors 'self'; base-uri 'none'"
    );
    expect(cvRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const [afterFirstView] = await db
      .select({
        firstViewedAt: applications.firstViewedAt,
        firstRespondedAt: applications.firstRespondedAt,
      })
      .from(applications)
      .where(eq(applications.id, appId));
    expect(afterFirstView?.firstViewedAt).toBeInstanceOf(Date);
    expect(afterFirstView?.firstRespondedAt).toBeNull();

    // Calling markApplicationViewed again is idempotent (no duplicate application_viewed event)
    hoisted.currentHeaders = recruiterHeaders;
    const secondView = await markApplicationViewedAction("techviet-labs", appId);
    expect(secondView.ok).toBe(true);
    if (secondView.ok) {
      expect(secondView.data.newlyViewed).toBe(false);
    }

    const viewedEvents = await db
      .select({ id: applicationEvents.id })
      .from(applicationEvents)
      .where(
        and(
          eq(applicationEvents.applicationId, appId),
          eq(applicationEvents.eventType, "application_viewed")
        )
      );
    expect(viewedEvents).toHaveLength(1);

    // Move stage directly to terminal stage ('hired') -> blocked (409)
    hoisted.currentHeaders = recruiterHeaders;
    const moveTerminal = await moveApplicationStageAction("techviet-labs", {
      applicationId: appId,
      targetStageId: hiredStage.id,
    });
    expect(moveTerminal.ok).toBe(false);
    if (!moveTerminal.ok) {
      expect(moveTerminal.statusCode).toBe(409);
      expect(moveTerminal.code).toBe("TERMINAL_STAGE_NOT_ALLOWED");
    }

    // Move to screening -> stamps firstRespondedAt & writes stage_changed + optional internal_note
    hoisted.currentHeaders = recruiterHeaders;
    const move1 = await moveApplicationStageAction("techviet-labs", {
      applicationId: appId,
      targetStageId: screeningStage.id,
      internalNote: "CV matches Next.js + Postgres stack",
    });
    expect(move1.ok).toBe(true);
    if (!move1.ok) return;
    const firstRespondedAt = move1.data.firstRespondedAt;
    expect(firstRespondedAt).toBeInstanceOf(Date);

    // Second move preserves original firstRespondedAt via COALESCE
    hoisted.currentHeaders = recruiterHeaders;
    const move2 = await moveApplicationStageAction("techviet-labs", {
      applicationId: appId,
      targetStageId: interviewStage.id,
    });
    expect(move2.ok).toBe(true);
    if (move2.ok) {
      expect(move2.data.firstRespondedAt.getTime()).toBe(firstRespondedAt.getTime());
    }
  });

  it("4. rejectApplication cancels rounds, releases booked slots, withdraws pending offers, and activates 30d cooldown", async () => {
    const testJob = await createIsolatedTestJob(SEED_ORG_IDS.techvietLabs, "reject");
    const rejectedStage = testJob.stages.find((s) => s.stageType === "rejected")!;
    const cand = await createTestCandidate("reject", "Phạm Thị Reject");

    const appId = await createDirectApp({
      jobId: testJob.id,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
    });

    // Attach a scheduled interview round + booked interviewer slot + selected slot option + pending offer
    const roundId = randomUUID();
    const slotId = randomUUID();
    const optionId = randomUUID();
    const offerId = randomUUID();
    const slotStart = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const slotEnd = new Date(slotStart.getTime() + 60 * 60 * 1000);

    await db.insert(interviewRounds).values({
      id: roundId,
      applicationId: appId,
      roundNumber: 1,
      title: "Technical Interview Round 1",
      locationType: "online",
      meetingLink: "https://meet.google.com/abc-defg-hij",
      status: "scheduled",
      scheduledStartAt: slotStart,
      scheduledEndAt: slotEnd,
      icsUid: `ics-${roundId}@vnitjobs.me`,
      icsSequence: 1,
      createdByUserId: SEED_USER_IDS.recruiter,
    });

    await db.insert(interviewerAvailabilitySlots).values({
      id: slotId,
      organizationId: SEED_ORG_IDS.techvietLabs,
      interviewerUserId: SEED_USER_IDS.techLead,
      startAt: slotStart,
      endAt: slotEnd,
      status: "booked",
      bookedByRoundId: roundId,
    });
    createdSlotIds.push(slotId);

    await db.insert(interviewSlotOptions).values({
      id: optionId,
      interviewRoundId: roundId,
      startAt: slotStart,
      endAt: slotEnd,
      status: "selected",
    });

    await db.insert(offers).values({
      id: offerId,
      applicationId: appId,
      createdByUserId: SEED_USER_IDS.hrLead,
      salaryAmount: 50_000_000,
      salaryCurrency: "VND",
      salaryType: "gross",
      status: "pending",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    hoisted.currentHeaders = recruiterHeaders;
    const rejectRes = await rejectApplicationAction("techviet-labs", {
      applicationId: appId,
      rejectionReasonCode: "skills_mismatch",
      rejectionNotePlain: "Cần thêm kinh nghiệm thực chiến với Kubernetes & Go.",
    });
    expect(rejectRes.ok).toBe(true);
    if (!rejectRes.ok) return;

    expect(rejectRes.data.lifecycleState).toBe("rejected");
    expect(rejectRes.data.cancelledInterviewRoundsCount).toBe(1);
    expect(rejectRes.data.releasedAvailabilitySlotsCount).toBe(1);
    expect(rejectRes.data.withdrawnOffersCount).toBe(1);

    // Verify DB state across all affected tables
    const [[appRow], [roundRow], [slotRow], [optionRow], [offerRow], notifRows] =
      await Promise.all([
        db.select().from(applications).where(eq(applications.id, appId)),
        db.select().from(interviewRounds).where(eq(interviewRounds.id, roundId)),
        db
          .select()
          .from(interviewerAvailabilitySlots)
          .where(eq(interviewerAvailabilitySlots.id, slotId)),
        db
          .select()
          .from(interviewSlotOptions)
          .where(eq(interviewSlotOptions.id, optionId)),
        db.select().from(offers).where(eq(offers.id, offerId)),
        db
          .select()
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, cand.user.id),
              eq(notifications.type, "application_rejected")
            )
          ),
      ]);

    expect(appRow?.lifecycleState).toBe("rejected");
    expect(appRow?.currentStageId).toBe(rejectedStage.id);
    expect(appRow?.closedAt).toBeInstanceOf(Date);
    expect(appRow?.firstRespondedAt).toBeInstanceOf(Date);
    expect(appRow?.rejectionReasonCode).toBe("skills_mismatch");
    expect(appRow?.rejectionNotePlain).toBe(
      "Cần thêm kinh nghiệm thực chiến với Kubernetes & Go."
    );

    expect(roundRow?.status).toBe("cancelled");
    expect(roundRow?.icsSequence).toBe(2);

    expect(slotRow?.status).toBe("open");
    expect(slotRow?.bookedByRoundId).toBeNull();

    expect(optionRow?.status).toBe("superseded");

    expect(offerRow?.status).toBe("withdrawn");
    expect(offerRow?.respondedAt).toBeInstanceOf(Date);

    expect(notifRows.length).toBeGreaterThanOrEqual(1);

    // Verify 30-day cooldown is now strictly enforced when candidate re-applies
    let cooldownError: unknown;
    try {
      await submitDirectApplication(
        cand.user.id,
        {
          jobId: testJob.id,
          cvId: cand.cvId,
          pdplConsent: true,
          cvRetentionConsent: false,
          screeningAnswers: {},
        },
        { skipRateLimit: true }
      );
    } catch (err) {
      cooldownError = err;
    }

    expect(cooldownError).toBeInstanceOf(ApplicationServiceError);
    expect((cooldownError as ApplicationServiceError).code).toBe("COOLDOWN_ACTIVE");
    expect((cooldownError as ApplicationServiceError).statusCode).toBe(409);
  });

  it("5. restricts CSV export to company_admin/owner (403 for recruiter & hiring_manager), neutralizes Excel formula injection, and writes audit_logs", async () => {
    const testJob = await createIsolatedTestJob(SEED_ORG_IDS.techvietLabs, "csv-export");
    const maliciousName = "=CMD|'/C calc'!A0";
    const maliciousCoverLetter = "+SUM(1+1)*cmd|' /C calc'!A0";
    const cand = await createTestCandidate("csv", maliciousName);

    await createDirectApp({
      jobId: testJob.id,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: cand.user.id,
      cvId: cand.cvId,
      coverLetter: maliciousCoverLetter,
    });

    // Recruiter -> 403
    const recruiterRes = await exportJobApplicantsCsvRoute(
      new Request(
        `http://localhost:3000/api/workspace/techviet-labs/jobs/${testJob.id}/export-csv`,
        { headers: recruiterHeaders }
      ),
      { params: Promise.resolve({ orgSlug: "techviet-labs", jobId: testJob.id }) }
    );
    expect(recruiterRes.status).toBe(403);

    // Hiring Manager -> 403
    const techLeadRes = await exportJobApplicantsCsvRoute(
      new Request(
        `http://localhost:3000/api/workspace/techviet-labs/jobs/${testJob.id}/export-csv`,
        { headers: techLeadHeaders }
      ),
      { params: Promise.resolve({ orgSlug: "techviet-labs", jobId: testJob.id }) }
    );
    expect(techLeadRes.status).toBe(403);

    // Company Admin -> 200 with neutralized formula payloads + audit log
    const adminRes = await exportJobApplicantsCsvRoute(
      new Request(
        `http://localhost:3000/api/workspace/techviet-labs/jobs/${testJob.id}/export-csv`,
        { headers: hrLeadHeaders }
      ),
      { params: Promise.resolve({ orgSlug: "techviet-labs", jobId: testJob.id }) }
    );
    expect(adminRes.status).toBe(200);
    expect(adminRes.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(adminRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(adminRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const csvBytes = Buffer.from(await adminRes.arrayBuffer());
    // Verify raw UTF-8 BOM wire bytes (0xEF 0xBB 0xBF) — Response.text() strips BOM per WHATWG Fetch
    expect(csvBytes[0]).toBe(0xef);
    expect(csvBytes[1]).toBe(0xbb);
    expect(csvBytes[2]).toBe(0xbf);
    const csvText = csvBytes.toString("utf8");
    expect(csvText.startsWith(CSV_UTF8_BOM)).toBe(true);
    expect(csvText).toContain(`'${maliciousName}`);
    expect(csvText).toContain(`'${maliciousCoverLetter}`);
    expect(csvText).not.toContain(`,${maliciousName},`);

    const auditEntries = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "ats_applicants_csv_exported"),
          eq(auditLogs.targetType, "job"),
          eq(auditLogs.targetId, testJob.id),
          eq(auditLogs.actorUserId, SEED_USER_IDS.hrLead)
        )
      );
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0]?.organizationId).toBe(SEED_ORG_IDS.techvietLabs);
    expect(auditEntries[0]?.metadataJson?.exportedRowsCount).toBe(1);
  });

  it("6. computes instant ATS skillMatch from CV snapshot + profile skillsJson without leaking raw cvExtractedTextSnapshot", async () => {
    const testJob = await createIsolatedTestJob(SEED_ORG_IDS.techvietLabs, "skillmatch");

    // Pick 2 seeded skills from catalog (e.g. typescript & postgresql)
    const catalogSkills = await db
      .select({ id: skills.id, name: skills.name, canonicalSlug: skills.canonicalSlug })
      .from(skills)
      .where(inArray(skills.canonicalSlug, ["typescript", "postgresql", "redis"]));

    expect(catalogSkills.length).toBeGreaterThanOrEqual(2);
    const mustSkill = catalogSkills[0]!;
    const niceSkill = catalogSkills[1]!;

    await db.insert(jobSkills).values([
      { jobId: testJob.id, skillId: mustSkill.id, requirementType: "must_have" },
      { jobId: testJob.id, skillId: niceSkill.id, requirementType: "nice_to_have" },
    ]);

    const candHigh = await createTestCandidate("match-high", "Nguyễn High Match");
    const candLow = await createTestCandidate("match-low", "Trần Low Match");

    // Put niceSkill in candidateProfiles.skillsJson for candHigh to verify CV + profile merging
    await db
      .update(candidateProfiles)
      .set({ skillsJson: [{ name: niceSkill.name, slug: niceSkill.canonicalSlug }] })
      .where(eq(candidateProfiles.userId, candHigh.user.id));

    const highAppId = await createDirectApp({
      jobId: testJob.id,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: candHigh.user.id,
      cvId: candHigh.cvId,
    });
    const lowAppId = await createDirectApp({
      jobId: testJob.id,
      organizationId: SEED_ORG_IDS.techvietLabs,
      candidateUserId: candLow.user.id,
      cvId: candLow.cvId,
    });

    await db
      .update(applications)
      .set({
        cvExtractedTextSnapshot: `SECRET_CV_MARKER Senior engineer building ${mustSkill.name} microservices.`,
      })
      .where(eq(applications.id, highAppId));

    await db
      .update(applications)
      .set({
        cvExtractedTextSnapshot: "Kinh nghiệm quản lý bán hàng và kế toán nội bộ.",
      })
      .where(eq(applications.id, lowAppId));

    hoisted.currentHeaders = recruiterHeaders;
    const listed = await listJobApplicantsAction("techviet-labs", testJob.id, {});
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;

    const highItem = listed.data.applicants.find((a) => a.id === highAppId);
    const lowItem = listed.data.applicants.find((a) => a.id === lowAppId);

    expect(highItem?.skillMatch).toEqual({
      score: 100,
      mustHaveMatched: 1,
      mustHaveTotal: 1,
      niceToHaveMatched: 1,
      niceToHaveTotal: 1,
      hasSignal: true,
    });
    expect(lowItem?.skillMatch).toEqual({
      score: 0,
      mustHaveMatched: 0,
      mustHaveTotal: 1,
      niceToHaveMatched: 0,
      niceToHaveTotal: 1,
      hasSignal: true,
    });

    // CRITICAL: raw cvExtractedTextSnapshot MUST NOT be serialized to client payload
    expect(highItem).not.toHaveProperty("cvExtractedTextSnapshot");
    expect(JSON.stringify(highItem)).not.toContain("SECRET_CV_MARKER");
  });
});
