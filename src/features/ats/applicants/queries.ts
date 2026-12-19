import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  applicationEvents,
  applicationMessages,
  applications,
  candidateProfiles,
  interviewRoundInterviewers,
  interviewRounds,
  interviewScorecards,
  jobCollaborators,
  jobPipelineStages,
  jobs,
  jobScreeningQuestions,
  jobSkills,
  offers,
  skills,
  users,
  type ApplicationEventVisibility,
  type ApplicationLifecycleState,
  type ApplicationSource,
  type InterviewLocationType,
  type InterviewRoundStatus,
  type JobCollaboratorRole,
  type JobLevel,
  type JobStatus,
  type OfferStatus,
  type PipelineStageType,
  type SalaryCurrency,
  type SalaryType,
  type ScreeningAnswerType,
  type WorkingForm,
} from "@/db/schema";
import { computeDeterministicSkillMatch } from "@/features/ai/skill-matcher";
import {
  listJobApplicantsFilterSchema,
  type ListJobApplicantsFilterInput,
} from "@/features/ats/applicants/schemas";
import {
  ForbiddenError,
  type JobAccessContext,
  type OrgAccessContext,
} from "@/features/auth/guards";
import {
  ATS_CHAT_READONLY_DAYS_AFTER_CLOSE,
  REJECTION_REASON_LABELS,
  type RejectionReasonCode,
} from "@/lib/constants";

const CHAT_READONLY_WINDOW_MS = ATS_CHAT_READONLY_DAYS_AFTER_CLOSE * 24 * 60 * 60 * 1000;

export interface WorkspaceAtsJobSummary {
  id: string;
  organizationId: string;
  title: string;
  slug: string;
  status: JobStatus;
  level: JobLevel;
  workingForm: WorkingForm;
  citySlug: string;
  headcount: number;
  hiredCount: number;
  publishedAt: Date | null;
  deadlineAt: Date | null;
  createdAt: Date;
  activeApplicantsCount: number;
  totalApplicantsCount: number;
  unviewedApplicantsCount: number;
  collaboratorRole: JobCollaboratorRole | null;
}

export interface JobPipelineStageWithCount {
  id: string;
  name: string;
  stageType: PipelineStageType;
  sortOrder: number;
  isSystemLocked: boolean;
  applicantCount: number;
  activeCount: number;
}

export interface ApplicantSkillMatchSummary {
  score: number;
  mustHaveMatched: number;
  mustHaveTotal: number;
  niceToHaveMatched: number;
  niceToHaveTotal: number;
  hasSignal: boolean;
}

export interface WorkspaceApplicantListItem {
  id: string;
  jobId: string;
  candidateUserId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string | null;
  candidateAvatarUrl: string | null;
  candidateHeadline: string | null;
  candidateLevel: JobLevel | null;
  candidateYearsOfExperience: number | null;
  source: ApplicationSource;
  lifecycleState: ApplicationLifecycleState;
  currentStageId: string | null;
  currentStageName: string | null;
  currentStageType: PipelineStageType | null;
  cvVersionNo: number;
  cvSnapshotFilename: string | null;
  hasCvSnapshot: boolean;
  knockoutFailed: boolean;
  firstViewedAt: Date | null;
  firstRespondedAt: Date | null;
  rejectionReasonCode: string | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  interviewRoundsCount: number;
  pendingOfferId: string | null;
  skillMatch?: ApplicantSkillMatchSummary;
}

export interface ListJobApplicantsResult {
  job: {
    id: string;
    organizationId: string;
    title: string;
    slug: string;
    status: JobStatus;
    level: JobLevel;
    workingForm: WorkingForm;
    citySlug: string;
    headcount: number;
    hiredCount: number;
  };
  stagesWithCounts: JobPipelineStageWithCount[];
  applicants: WorkspaceApplicantListItem[];
  totalCount: number;
}

export interface WorkspaceApplicationTimelineEvent {
  id: string;
  eventType: string;
  visibility: ApplicationEventVisibility;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  payloadJson: Record<string, unknown> | null;
  createdAt: Date;
}

export interface WorkspaceApplicationScreeningAnswer {
  questionId: string;
  questionText: string;
  answerType: ScreeningAnswerType;
  isRequired: boolean;
  isKnockout: boolean;
  knockoutExpectedAnswer: string | null;
  answer: string | number | boolean | null;
  passedKnockout: boolean | null;
}

export interface WorkspaceInterviewRoundSummary {
  id: string;
  roundNumber: number;
  title: string;
  locationType: InterviewLocationType;
  meetingLink: string | null;
  locationAddress: string | null;
  status: InterviewRoundStatus;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
  icsSequence: number;
  invitationExpiresAt: Date | null;
  createdAt: Date;
  scorecardsCount: number;
}

export interface WorkspaceOfferSummary {
  id: string;
  salaryAmount: number;
  salaryCurrency: SalaryCurrency;
  salaryType: SalaryType;
  startDate: Date | null;
  benefitsSummaryPlain: string | null;
  notesPlain: string | null;
  status: OfferStatus;
  expiresAt: Date;
  respondedAt: Date | null;
  candidateResponseNote: string | null;
  createdAt: Date;
}

export interface WorkspaceApplicationChatMetadata {
  messageCount: number;
  unreadFromCandidateCount: number;
  lastMessageAt: Date | null;
  isReadOnly: boolean;
  readOnlyAfter: Date | null;
  canSendMessage: boolean;
}

export interface WorkspaceApplicationDetail {
  id: string;
  jobId: string;
  jobTitle: string;
  jobSlug: string;
  jobStatus: JobStatus;
  jobHeadcount: number;
  jobHiredCount: number;
  organizationId: string;
  organizationSlug: string;
  source: ApplicationSource;
  lifecycleState: ApplicationLifecycleState;
  currentStageId: string | null;
  currentStageName: string | null;
  currentStageType: PipelineStageType | null;
  cvVersionNo: number;
  cvSnapshotFilename: string | null;
  hasCvSnapshot: boolean;
  cvSnapshotUrl: string | null;
  cvPurgedAt: Date | null;
  coverLetter: string | null;
  knockoutFailed: boolean;
  cvRetentionConsent: boolean;
  firstViewedAt: Date | null;
  firstRespondedAt: Date | null;
  rejectionReasonCode: string | null;
  rejectionReasonLabel: string | null;
  rejectionNotePlain: string | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  candidate: {
    userId: string;
    name: string;
    email: string;
    phone: string | null;
    avatarUrl: string | null;
    headline: string | null;
    level: JobLevel | null;
    yearsOfExperience: number | null;
    bio: string | null;
    githubUrl: string | null;
    linkedinUrl: string | null;
    portfolioUrl: string | null;
    preferredCitySlug: string | null;
    preferredWorkingForm: WorkingForm | null;
    expectedSalaryVndGross: number | null;
    noticePeriod: string | null;
    profileCompletenessScore: number;
  };
  stages: Array<{
    id: string;
    name: string;
    stageType: PipelineStageType;
    sortOrder: number;
    isSystemLocked: boolean;
  }>;
  screeningAnswers: WorkspaceApplicationScreeningAnswer[];
  timeline: WorkspaceApplicationTimelineEvent[];
  interviewRounds: WorkspaceInterviewRoundSummary[];
  offers: WorkspaceOfferSummary[];
  chat: WorkspaceApplicationChatMetadata;
  permissions: {
    canMoveStage: boolean;
    canReject: boolean;
    canAddInternalNote: boolean;
    canExportCsv: boolean;
  };
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function serializeCandidateSkillsJsonForMatch(
  skillsJson: readonly Record<string, unknown>[] | null | undefined
): string {
  if (!Array.isArray(skillsJson) || skillsJson.length === 0) {
    return "";
  }
  const tokens: string[] = [];
  for (const entry of skillsJson) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const name = typeof entry.name === "string" ? entry.name.trim() : "";
    const slug = typeof entry.slug === "string" ? entry.slug.trim() : "";
    if (name) {
      tokens.push(name);
    }
    if (slug && slug !== name) {
      tokens.push(slug);
    }
    if (Array.isArray(entry.aliases)) {
      for (const alias of entry.aliases) {
        if (typeof alias === "string" && alias.trim()) {
          tokens.push(alias.trim());
        }
      }
    }
  }
  return tokens.join(", ");
}

/**
 * Verifies URL-scoped job access for an already-verified `OrgAccessContext` / `JobAccessContext`.
 * Mirrors `requireJobAccess` invariants:
 * - Job must belong to `ctx.organization.id` and not be soft-deleted.
 * - `hiring_manager` MUST have an explicit row in `job_collaborators` for `(jobId, userId)`.
 */
export async function assertContextJobAccess(
  ctx: OrgAccessContext | JobAccessContext,
  jobId: string
): Promise<{
  id: string;
  organizationId: string;
  title: string;
  slug: string;
  status: JobStatus;
  level: JobLevel;
  workingForm: WorkingForm;
  citySlug: string;
  headcount: number;
  hiredCount: number;
  collaboratorRole: JobCollaboratorRole | null;
}> {
  const [job] = await db
    .select({
      id: jobs.id,
      organizationId: jobs.organizationId,
      title: jobs.title,
      slug: jobs.slug,
      status: jobs.status,
      level: jobs.level,
      workingForm: jobs.workingForm,
      citySlug: jobs.citySlug,
      headcount: jobs.headcount,
      hiredCount: jobs.hiredCount,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.id, jobId),
        eq(jobs.organizationId, ctx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!job) {
    throw new ForbiddenError("Job not found in this organization workspace");
  }

  if (ctx.member.role === "hiring_manager") {
    const [collaborator] = await db
      .select({ role: jobCollaborators.role })
      .from(jobCollaborators)
      .where(
        and(
          eq(jobCollaborators.jobId, job.id),
          eq(jobCollaborators.userId, ctx.session.user.id)
        )
      )
      .limit(1);

    if (!collaborator) {
      throw new ForbiddenError("Hiring managers can only access jobs assigned to them");
    }

    return {
      ...job,
      collaboratorRole: collaborator.role,
    };
  }

  return {
    ...job,
    collaboratorRole: null,
  };
}

/**
 * Lists jobs visible to the authenticated workspace member in the Mini-ATS:
 * - `hiring_manager`: strictly scoped to jobs assigned in `job_collaborators`.
 * - `owner | company_admin | recruiter`: all non-deleted jobs in `ctx.organization.id`.
 */
export async function listWorkspaceAtsJobs(
  ctx: OrgAccessContext
): Promise<WorkspaceAtsJobSummary[]> {
  const jobRows =
    ctx.member.role === "hiring_manager"
      ? await db
          .select({
            id: jobs.id,
            organizationId: jobs.organizationId,
            title: jobs.title,
            slug: jobs.slug,
            status: jobs.status,
            level: jobs.level,
            workingForm: jobs.workingForm,
            citySlug: jobs.citySlug,
            headcount: jobs.headcount,
            hiredCount: jobs.hiredCount,
            publishedAt: jobs.publishedAt,
            deadlineAt: jobs.deadlineAt,
            createdAt: jobs.createdAt,
            collaboratorRole: jobCollaborators.role,
          })
          .from(jobs)
          .innerJoin(
            jobCollaborators,
            and(
              eq(jobCollaborators.jobId, jobs.id),
              eq(jobCollaborators.userId, ctx.session.user.id)
            )
          )
          .where(
            and(
              eq(jobs.organizationId, ctx.organization.id),
              isNull(jobs.deletedAt)
            )
          )
          .orderBy(desc(jobs.publishedAt), desc(jobs.createdAt))
      : await db
          .select({
            id: jobs.id,
            organizationId: jobs.organizationId,
            title: jobs.title,
            slug: jobs.slug,
            status: jobs.status,
            level: jobs.level,
            workingForm: jobs.workingForm,
            citySlug: jobs.citySlug,
            headcount: jobs.headcount,
            hiredCount: jobs.hiredCount,
            publishedAt: jobs.publishedAt,
            deadlineAt: jobs.deadlineAt,
            createdAt: jobs.createdAt,
            collaboratorRole: jobCollaborators.role,
          })
          .from(jobs)
          .leftJoin(
            jobCollaborators,
            and(
              eq(jobCollaborators.jobId, jobs.id),
              eq(jobCollaborators.userId, ctx.session.user.id)
            )
          )
          .where(
            and(
              eq(jobs.organizationId, ctx.organization.id),
              isNull(jobs.deletedAt)
            )
          )
          .orderBy(desc(jobs.publishedAt), desc(jobs.createdAt));

  if (jobRows.length === 0) {
    return [];
  }

  const jobIds = jobRows.map((row) => row.id);
  const countRows = await db
    .select({
      jobId: applications.jobId,
      totalCount: count(),
      activeCount: sql<number>`count(*) filter (where ${applications.lifecycleState} = 'active')`,
      unviewedCount: sql<number>`count(*) filter (where ${applications.lifecycleState} = 'active' and ${applications.firstViewedAt} is null)`,
    })
    .from(applications)
    .where(
      and(
        eq(applications.organizationId, ctx.organization.id),
        inArray(applications.jobId, jobIds)
      )
    )
    .groupBy(applications.jobId);

  const countsByJobId = new Map<
    string,
    { total: number; active: number; unviewed: number }
  >();
  for (const row of countRows) {
    countsByJobId.set(row.jobId, {
      total: Number(row.totalCount),
      active: Number(row.activeCount),
      unviewed: Number(row.unviewedCount),
    });
  }

  return jobRows.map((row) => {
    const counts = countsByJobId.get(row.id);
    return {
      id: row.id,
      organizationId: row.organizationId,
      title: row.title,
      slug: row.slug,
      status: row.status,
      level: row.level,
      workingForm: row.workingForm,
      citySlug: row.citySlug,
      headcount: row.headcount,
      hiredCount: row.hiredCount,
      publishedAt: row.publishedAt,
      deadlineAt: row.deadlineAt,
      createdAt: row.createdAt,
      activeApplicantsCount: counts?.active ?? 0,
      totalApplicantsCount: counts?.total ?? 0,
      unviewedApplicantsCount: counts?.unviewed ?? 0,
      collaboratorRole: row.collaboratorRole ?? null,
    };
  });
}

/**
 * Lists applicants for a single job with stage counts and filters
 * (`stageId`, `lifecycleState`, `knockout`, `search` by candidate name/email).
 * Enforces URL-scoped `requireJobAccess` semantics (blocks unassigned `hiring_manager` with 403).
 */
export async function listJobApplicants(
  ctx: OrgAccessContext | JobAccessContext,
  jobId: string,
  rawFilters: ListJobApplicantsFilterInput = {}
): Promise<ListJobApplicantsResult> {
  const job = await assertContextJobAccess(ctx, jobId);
  const parsedFilters = listJobApplicantsFilterSchema.parse(rawFilters);

  const baseConditions = [
    eq(applications.jobId, job.id),
    eq(applications.organizationId, ctx.organization.id),
  ];

  if (parsedFilters.lifecycleState !== "all") {
    baseConditions.push(eq(applications.lifecycleState, parsedFilters.lifecycleState));
  }
  if (parsedFilters.knockout === "passed") {
    baseConditions.push(eq(applications.knockoutFailed, false));
  } else if (parsedFilters.knockout === "failed") {
    baseConditions.push(eq(applications.knockoutFailed, true));
  }
  if (parsedFilters.search) {
    const pattern = `%${escapeLikePattern(parsedFilters.search)}%`;
    const searchPredicate = or(ilike(users.name, pattern), ilike(users.email, pattern));
    if (searchPredicate) {
      baseConditions.push(searchPredicate);
    }
  }

  const applicantConditions = parsedFilters.stageId
    ? [...baseConditions, eq(applications.currentStageId, parsedFilters.stageId)]
    : baseConditions;

  const [stages, stageCountRows, applicantRows, jobSkillRows] = await Promise.all([
    db
      .select({
        id: jobPipelineStages.id,
        name: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, job.id))
      .orderBy(asc(jobPipelineStages.sortOrder), asc(jobPipelineStages.id)),
    db
      .select({
        stageId: applications.currentStageId,
        totalCount: count(),
        activeCount: sql<number>`count(*) filter (where ${applications.lifecycleState} = 'active')`,
      })
      .from(applications)
      .innerJoin(users, eq(applications.candidateUserId, users.id))
      .where(and(...baseConditions))
      .groupBy(applications.currentStageId),
    db
      .select({
        id: applications.id,
        jobId: applications.jobId,
        candidateUserId: applications.candidateUserId,
        candidateName: users.name,
        candidateEmail: users.email,
        candidatePhone: users.phone,
        candidateAvatarUrl: users.avatarUrl,
        candidateHeadline: candidateProfiles.headline,
        candidateLevel: candidateProfiles.level,
        candidateYearsOfExperience: candidateProfiles.yearsOfExperience,
        candidateSkillsJson: candidateProfiles.skillsJson,
        source: applications.source,
        lifecycleState: applications.lifecycleState,
        currentStageId: applications.currentStageId,
        currentStageName: jobPipelineStages.name,
        currentStageType: jobPipelineStages.stageType,
        cvVersionNo: applications.cvVersionNo,
        cvSnapshotFilename: applications.cvSnapshotFilename,
        cvSnapshotStorageKey: applications.cvSnapshotStorageKey,
        cvExtractedTextSnapshot: applications.cvExtractedTextSnapshot,
        cvPurgedAt: applications.cvPurgedAt,
        knockoutFailed: applications.knockoutFailed,
        firstViewedAt: applications.firstViewedAt,
        firstRespondedAt: applications.firstRespondedAt,
        rejectionReasonCode: applications.rejectionReasonCode,
        closedAt: applications.closedAt,
        createdAt: applications.createdAt,
        updatedAt: applications.updatedAt,
      })
      .from(applications)
      .innerJoin(users, eq(applications.candidateUserId, users.id))
      .leftJoin(candidateProfiles, eq(applications.candidateUserId, candidateProfiles.userId))
      .leftJoin(jobPipelineStages, eq(applications.currentStageId, jobPipelineStages.id))
      .where(and(...applicantConditions))
      .orderBy(desc(applications.createdAt)),
    db
      .select({
        name: skills.name,
        canonicalSlug: skills.canonicalSlug,
        aliases: skills.aliases,
        requirementType: jobSkills.requirementType,
      })
      .from(jobSkills)
      .innerJoin(skills, eq(jobSkills.skillId, skills.id))
      .where(eq(jobSkills.jobId, job.id))
      .orderBy(asc(skills.name)),
  ]);

  const stageCountsById = new Map<string, { total: number; active: number }>();
  for (const row of stageCountRows) {
    if (row.stageId) {
      stageCountsById.set(row.stageId, {
        total: Number(row.totalCount),
        active: Number(row.activeCount),
      });
    }
  }

  const stagesWithCounts: JobPipelineStageWithCount[] = stages.map((stage) => {
    const counts = stageCountsById.get(stage.id);
    return {
      ...stage,
      applicantCount: counts?.total ?? 0,
      activeCount: counts?.active ?? 0,
    };
  });

  const appIds = applicantRows.map((row) => row.id);
  const interviewCountByAppId = new Map<string, number>();
  const pendingOfferIdByAppId = new Map<string, string>();

  if (appIds.length > 0) {
    const [roundCounts, pendingOffers] = await Promise.all([
      db
        .select({
          applicationId: interviewRounds.applicationId,
          total: count(),
        })
        .from(interviewRounds)
        .where(inArray(interviewRounds.applicationId, appIds))
        .groupBy(interviewRounds.applicationId),
      db
        .select({
          id: offers.id,
          applicationId: offers.applicationId,
        })
        .from(offers)
        .where(
          and(
            inArray(offers.applicationId, appIds),
            eq(offers.status, "pending")
          )
        ),
    ]);

    for (const row of roundCounts) {
      interviewCountByAppId.set(row.applicationId, Number(row.total));
    }
    for (const row of pendingOffers) {
      pendingOfferIdByAppId.set(row.applicationId, row.id);
    }
  }

  const applicants: WorkspaceApplicantListItem[] = applicantRows.map((row) => {
    const cvText =
      row.cvPurgedAt === null ? (row.cvExtractedTextSnapshot?.trim() ?? "") : "";
    const profileSkillsText = serializeCandidateSkillsJsonForMatch(row.candidateSkillsJson);
    const combinedSkillText = [cvText, profileSkillsText].filter(Boolean).join("\n");
    const computedMatch = computeDeterministicSkillMatch({
      rawText: combinedSkillText,
      jobSkills: jobSkillRows,
    });

    return {
      id: row.id,
      jobId: row.jobId,
      candidateUserId: row.candidateUserId,
      candidateName: row.candidateName,
      candidateEmail: row.candidateEmail,
      candidatePhone: row.candidatePhone,
      candidateAvatarUrl: row.candidateAvatarUrl,
      candidateHeadline: row.candidateHeadline ?? null,
      candidateLevel: row.candidateLevel ?? null,
      candidateYearsOfExperience: row.candidateYearsOfExperience ?? null,
      source: row.source,
      lifecycleState: row.lifecycleState,
      currentStageId: row.currentStageId,
      currentStageName: row.currentStageName ?? null,
      currentStageType: row.currentStageType ?? null,
      cvVersionNo: row.cvVersionNo,
      cvSnapshotFilename: row.cvSnapshotFilename,
      hasCvSnapshot: Boolean(row.cvSnapshotStorageKey && row.cvPurgedAt === null),
      knockoutFailed: row.knockoutFailed,
      firstViewedAt: row.firstViewedAt,
      firstRespondedAt: row.firstRespondedAt,
      rejectionReasonCode: row.rejectionReasonCode,
      closedAt: row.closedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      interviewRoundsCount: interviewCountByAppId.get(row.id) ?? 0,
      pendingOfferId: pendingOfferIdByAppId.get(row.id) ?? null,
      skillMatch: {
        score: computedMatch.score,
        mustHaveMatched: computedMatch.matchedMustCount,
        mustHaveTotal: computedMatch.totalMustCount,
        niceToHaveMatched: computedMatch.matchedNiceCount,
        niceToHaveTotal: computedMatch.totalNiceCount,
        hasSignal: computedMatch.hasSignal,
      },
    };
  });

  return {
    job: {
      id: job.id,
      organizationId: job.organizationId,
      title: job.title,
      slug: job.slug,
      status: job.status,
      level: job.level,
      workingForm: job.workingForm,
      citySlug: job.citySlug,
      headcount: job.headcount,
      hiredCount: job.hiredCount,
    },
    stagesWithCounts,
    applicants,
    totalCount: applicants.length,
  };
}

function extractStoredScreeningAnswer(stored: unknown): {
  answer: string | number | boolean | null;
  passedKnockout: boolean | null;
} {
  if (
    typeof stored === "string" ||
    typeof stored === "number" ||
    typeof stored === "boolean"
  ) {
    return { answer: stored, passedKnockout: null };
  }
  if (stored && typeof stored === "object") {
    const obj = stored as { answer?: unknown; passedKnockout?: unknown };
    const answer =
      typeof obj.answer === "string" ||
      typeof obj.answer === "number" ||
      typeof obj.answer === "boolean"
        ? obj.answer
        : null;
    const passedKnockout =
      typeof obj.passedKnockout === "boolean" ? obj.passedKnockout : null;
    return { answer, passedKnockout };
  }
  return { answer: null, passedKnockout: null };
}

function resolveRejectionReasonLabel(code: string | null): string | null {
  if (!code) {
    return null;
  }
  return REJECTION_REASON_LABELS[code as RejectionReasonCode] ?? code;
}

/**
 * Loads full workspace-side application detail for HR / Hiring Manager:
 * - Resolves application and enforces org ownership + `requireJobAccess` (IDOR & job-scoped RBAC).
 * - Includes candidate profile/contact, screening answers, FULL timeline (`candidate_visible` +
 *   `internal_only`), CV snapshot URL `/api/workspace/${orgSlug}/applications/${applicationId}/cv`,
 *   interview rounds summary, offers summary, and chat read-only metadata.
 */
export async function getWorkspaceApplicationDetail(
  ctx: OrgAccessContext | JobAccessContext,
  applicationId: string,
  options: { now?: Date } = {}
): Promise<WorkspaceApplicationDetail | null> {
  const now = options.now ?? new Date();

  const [row] = await db
    .select({
      id: applications.id,
      jobId: applications.jobId,
      organizationId: applications.organizationId,
      candidateUserId: applications.candidateUserId,
      source: applications.source,
      lifecycleState: applications.lifecycleState,
      currentStageId: applications.currentStageId,
      currentStageName: jobPipelineStages.name,
      currentStageType: jobPipelineStages.stageType,
      cvVersionNo: applications.cvVersionNo,
      cvSnapshotStorageKey: applications.cvSnapshotStorageKey,
      cvSnapshotFilename: applications.cvSnapshotFilename,
      cvPurgedAt: applications.cvPurgedAt,
      coverLetter: applications.coverLetter,
      screeningAnswersJson: applications.screeningAnswersJson,
      knockoutFailed: applications.knockoutFailed,
      cvRetentionConsent: applications.cvRetentionConsent,
      firstViewedAt: applications.firstViewedAt,
      firstRespondedAt: applications.firstRespondedAt,
      rejectionReasonCode: applications.rejectionReasonCode,
      rejectionNotePlain: applications.rejectionNotePlain,
      closedAt: applications.closedAt,
      createdAt: applications.createdAt,
      updatedAt: applications.updatedAt,
      candidateName: users.name,
      candidateEmail: users.email,
      candidatePhone: users.phone,
      candidateAvatarUrl: users.avatarUrl,
      candidateHeadline: candidateProfiles.headline,
      candidateLevel: candidateProfiles.level,
      candidateYearsOfExperience: candidateProfiles.yearsOfExperience,
      candidateBio: candidateProfiles.bio,
      candidateGithubUrl: candidateProfiles.githubUrl,
      candidateLinkedinUrl: candidateProfiles.linkedinUrl,
      candidatePortfolioUrl: candidateProfiles.portfolioUrl,
      candidatePreferredCitySlug: candidateProfiles.preferredCitySlug,
      candidatePreferredWorkingForm: candidateProfiles.preferredWorkingForm,
      candidateExpectedSalaryVndGross: candidateProfiles.expectedSalaryVndGross,
      candidateNoticePeriod: candidateProfiles.noticePeriod,
      candidateProfileCompletenessScore: candidateProfiles.profileCompletenessScore,
    })
    .from(applications)
    .innerJoin(users, eq(applications.candidateUserId, users.id))
    .leftJoin(candidateProfiles, eq(applications.candidateUserId, candidateProfiles.userId))
    .leftJoin(jobPipelineStages, eq(applications.currentStageId, jobPipelineStages.id))
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!row) {
    return null;
  }

  if (row.organizationId !== ctx.organization.id) {
    throw new ForbiddenError("Application does not belong to this organization workspace");
  }

  const job = await assertContextJobAccess(ctx, row.jobId);

  const [
    stages,
    screeningQuestions,
    eventRows,
    roundRows,
    offerRows,
    [chatAgg],
  ] = await Promise.all([
    db
      .select({
        id: jobPipelineStages.id,
        name: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, job.id))
      .orderBy(asc(jobPipelineStages.sortOrder), asc(jobPipelineStages.id)),
    db
      .select({
        id: jobScreeningQuestions.id,
        questionText: jobScreeningQuestions.questionText,
        answerType: jobScreeningQuestions.answerType,
        isRequired: jobScreeningQuestions.isRequired,
        isKnockout: jobScreeningQuestions.isKnockout,
        knockoutExpectedAnswer: jobScreeningQuestions.knockoutExpectedAnswer,
      })
      .from(jobScreeningQuestions)
      .where(eq(jobScreeningQuestions.jobId, job.id))
      .orderBy(asc(jobScreeningQuestions.sortOrder)),
    db
      .select({
        id: applicationEvents.id,
        eventType: applicationEvents.eventType,
        visibility: applicationEvents.visibility,
        actorUserId: applicationEvents.actorUserId,
        actorName: users.name,
        actorEmail: users.email,
        payloadJson: applicationEvents.payloadJson,
        createdAt: applicationEvents.createdAt,
      })
      .from(applicationEvents)
      .leftJoin(users, eq(applicationEvents.actorUserId, users.id))
      .where(eq(applicationEvents.applicationId, row.id))
      .orderBy(asc(applicationEvents.createdAt)),
    db
      .select({
        id: interviewRounds.id,
        roundNumber: interviewRounds.roundNumber,
        title: interviewRounds.title,
        locationType: interviewRounds.locationType,
        meetingLink: interviewRounds.meetingLink,
        locationAddress: interviewRounds.locationAddress,
        status: interviewRounds.status,
        scheduledStartAt: interviewRounds.scheduledStartAt,
        scheduledEndAt: interviewRounds.scheduledEndAt,
        icsSequence: interviewRounds.icsSequence,
        invitationExpiresAt: interviewRounds.invitationExpiresAt,
        createdAt: interviewRounds.createdAt,
      })
      .from(interviewRounds)
      .where(eq(interviewRounds.applicationId, row.id))
      .orderBy(asc(interviewRounds.roundNumber), asc(interviewRounds.createdAt)),
    db
      .select({
        id: offers.id,
        salaryAmount: offers.salaryAmount,
        salaryCurrency: offers.salaryCurrency,
        salaryType: offers.salaryType,
        startDate: offers.startDate,
        benefitsSummaryPlain: offers.benefitsSummaryPlain,
        notesPlain: offers.notesPlain,
        status: offers.status,
        expiresAt: offers.expiresAt,
        respondedAt: offers.respondedAt,
        candidateResponseNote: offers.candidateResponseNote,
        createdAt: offers.createdAt,
      })
      .from(offers)
      .where(eq(offers.applicationId, row.id))
      .orderBy(desc(offers.createdAt)),
    db
      .select({
        messageCount: count(),
        unreadFromCandidateCount: sql<number>`count(*) filter (where ${applicationMessages.senderSide} = 'candidate' and ${applicationMessages.readAt} is null)`,
        lastMessageAt: sql<Date | null>`max(${applicationMessages.createdAt})`,
      })
      .from(applicationMessages)
      .where(eq(applicationMessages.applicationId, row.id)),
  ]);

  const roundIds = roundRows.map((r) => r.id);
  const scorecardsCountByRoundId = new Map<string, number>();
  const viewerAssignedRoundIds = new Set<string>();
  const viewerSubmittedRoundIds = new Set<string>();

  if (roundIds.length > 0) {
    const [scorecardCounts, assignedPanelRows, selfSubmittedRows] = await Promise.all([
      db
        .select({
          interviewRoundId: interviewScorecards.interviewRoundId,
          total: count(),
        })
        .from(interviewScorecards)
        .where(inArray(interviewScorecards.interviewRoundId, roundIds))
        .groupBy(interviewScorecards.interviewRoundId),
      db
        .select({
          interviewRoundId: interviewRoundInterviewers.interviewRoundId,
        })
        .from(interviewRoundInterviewers)
        .where(
          and(
            inArray(interviewRoundInterviewers.interviewRoundId, roundIds),
            eq(interviewRoundInterviewers.interviewerUserId, ctx.session.user.id)
          )
        ),
      db
        .select({
          interviewRoundId: interviewScorecards.interviewRoundId,
        })
        .from(interviewScorecards)
        .where(
          and(
            inArray(interviewScorecards.interviewRoundId, roundIds),
            eq(interviewScorecards.evaluatorUserId, ctx.session.user.id)
          )
        ),
    ]);

    for (const sc of scorecardCounts) {
      scorecardsCountByRoundId.set(sc.interviewRoundId, Number(sc.total));
    }
    for (const assigned of assignedPanelRows) {
      viewerAssignedRoundIds.add(assigned.interviewRoundId);
    }
    for (const submitted of selfSubmittedRows) {
      viewerSubmittedRoundIds.add(submitted.interviewRoundId);
    }
  }

  const isHiringManagerViewer = ctx.member.role === "hiring_manager";
  const scrubTimelinePayload = (
    eventType: string,
    payloadJson: Record<string, unknown> | null
  ): Record<string, unknown> | null => {
    if (eventType !== "scorecard_submitted" || !payloadJson || !("recommendation" in payloadJson)) {
      return payloadJson;
    }
    const evRoundId =
      typeof payloadJson.interviewRoundId === "string" ? payloadJson.interviewRoundId : null;
    const blindLocked = evRoundId
      ? (viewerAssignedRoundIds.has(evRoundId) || isHiringManagerViewer) &&
        !viewerSubmittedRoundIds.has(evRoundId)
      : isHiringManagerViewer || viewerAssignedRoundIds.size > viewerSubmittedRoundIds.size;

    if (!blindLocked) {
      return payloadJson;
    }
    const { recommendation: _scrubbed, ...safePayload } = payloadJson;
    void _scrubbed;
    return safePayload;
  };

  const storedAnswers = row.screeningAnswersJson ?? {};
  const screeningAnswers: WorkspaceApplicationScreeningAnswer[] = screeningQuestions.map(
    (q) => {
      const extracted = extractStoredScreeningAnswer(storedAnswers[q.id]);
      return {
        questionId: q.id,
        questionText: q.questionText,
        answerType: q.answerType,
        isRequired: q.isRequired,
        isKnockout: q.isKnockout,
        knockoutExpectedAnswer: q.knockoutExpectedAnswer,
        answer: extracted.answer,
        passedKnockout: extracted.passedKnockout,
      };
    }
  );

  const readOnlyAfter = row.closedAt
    ? new Date(row.closedAt.getTime() + CHAT_READONLY_WINDOW_MS)
    : null;
  const isChatReadOnly = readOnlyAfter !== null && now.getTime() > readOnlyAfter.getTime();
  const isHrRole = ctx.member.role !== "hiring_manager";
  const canExportCsv =
    ctx.member.role === "owner" || ctx.member.role === "company_admin";
  const hasCvSnapshot = Boolean(row.cvSnapshotStorageKey && row.cvPurgedAt === null);

  return {
    id: row.id,
    jobId: job.id,
    jobTitle: job.title,
    jobSlug: job.slug,
    jobStatus: job.status,
    jobHeadcount: job.headcount,
    jobHiredCount: job.hiredCount,
    organizationId: ctx.organization.id,
    organizationSlug: ctx.organization.slug,
    source: row.source,
    lifecycleState: row.lifecycleState,
    currentStageId: row.currentStageId,
    currentStageName: row.currentStageName ?? null,
    currentStageType: row.currentStageType ?? null,
    cvVersionNo: row.cvVersionNo,
    cvSnapshotFilename: row.cvSnapshotFilename,
    hasCvSnapshot,
    cvSnapshotUrl: hasCvSnapshot
      ? `/api/workspace/${ctx.organization.slug}/applications/${row.id}/cv`
      : null,
    cvPurgedAt: row.cvPurgedAt,
    coverLetter: row.coverLetter,
    knockoutFailed: row.knockoutFailed,
    cvRetentionConsent: row.cvRetentionConsent,
    firstViewedAt: row.firstViewedAt,
    firstRespondedAt: row.firstRespondedAt,
    rejectionReasonCode: row.rejectionReasonCode,
    rejectionReasonLabel: resolveRejectionReasonLabel(row.rejectionReasonCode),
    rejectionNotePlain: row.rejectionNotePlain,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    candidate: {
      userId: row.candidateUserId,
      name: row.candidateName,
      email: row.candidateEmail,
      phone: row.candidatePhone,
      avatarUrl: row.candidateAvatarUrl,
      headline: row.candidateHeadline ?? null,
      level: row.candidateLevel ?? null,
      yearsOfExperience: row.candidateYearsOfExperience ?? null,
      bio: row.candidateBio ?? null,
      githubUrl: row.candidateGithubUrl ?? null,
      linkedinUrl: row.candidateLinkedinUrl ?? null,
      portfolioUrl: row.candidatePortfolioUrl ?? null,
      preferredCitySlug: row.candidatePreferredCitySlug ?? null,
      preferredWorkingForm: row.candidatePreferredWorkingForm ?? null,
      expectedSalaryVndGross: row.candidateExpectedSalaryVndGross ?? null,
      noticePeriod: row.candidateNoticePeriod ?? null,
      profileCompletenessScore: row.candidateProfileCompletenessScore ?? 0,
    },
    stages,
    screeningAnswers,
    timeline: eventRows.map((ev) => ({
      id: ev.id,
      eventType: ev.eventType,
      visibility: ev.visibility,
      actorUserId: ev.actorUserId,
      actorName: ev.actorName ?? null,
      actorEmail: ev.actorEmail ?? null,
      payloadJson: scrubTimelinePayload(ev.eventType, ev.payloadJson),
      createdAt: ev.createdAt,
    })),
    interviewRounds: roundRows.map((round) => ({
      ...round,
      scorecardsCount: scorecardsCountByRoundId.get(round.id) ?? 0,
    })),
    offers: offerRows,
    chat: {
      messageCount: Number(chatAgg?.messageCount ?? 0),
      unreadFromCandidateCount: Number(chatAgg?.unreadFromCandidateCount ?? 0),
      lastMessageAt: chatAgg?.lastMessageAt ? new Date(chatAgg.lastMessageAt) : null,
      isReadOnly: isChatReadOnly,
      readOnlyAfter,
      canSendMessage: !isChatReadOnly && isHrRole,
    },
    permissions: {
      canMoveStage: isHrRole && row.lifecycleState === "active",
      canReject: isHrRole && row.lifecycleState === "active",
      canAddInternalNote: true,
      canExportCsv,
    },
  };
}
