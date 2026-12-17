import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  applications,
  interviewRoundInterviewers,
  interviewRounds,
  interviewScorecards,
  jobCollaborators,
  jobs,
  members,
  users,
} from "@/db/schema";
import { ForbiddenError, type OrgAccessContext } from "@/features/auth/guards";
import {
  ScorecardServiceError,
  type ApplicationScorecardsSummary,
  type RoundScorecardsView,
  type ScorecardAveragesDto,
  type ScorecardEntryDto,
  type ScorecardRecommendationBreakdown,
} from "@/features/ats/scorecards/schemas";

const uuidSchema = z.string().uuid();

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeScorecardAverages(
  entries: readonly ScorecardEntryDto[]
): ScorecardAveragesDto | null {
  if (entries.length === 0) {
    return null;
  }

  let technicalSum = 0;
  let problemSolvingSum = 0;
  let communicationSum = 0;
  let cultureFitSum = 0;

  const breakdown: ScorecardRecommendationBreakdown = {
    strong_hire: 0,
    hire: 0,
    lean_no_hire: 0,
    no_hire: 0,
  };

  for (const entry of entries) {
    technicalSum += entry.technicalScore;
    problemSolvingSum += entry.problemSolvingScore;
    communicationSum += entry.communicationScore;
    cultureFitSum += entry.cultureFitScore;
    breakdown[entry.recommendation] += 1;
  }

  const count = entries.length;
  const technical = roundToTwoDecimals(technicalSum / count);
  const problemSolving = roundToTwoDecimals(problemSolvingSum / count);
  const communication = roundToTwoDecimals(communicationSum / count);
  const cultureFit = roundToTwoDecimals(cultureFitSum / count);
  const overall = roundToTwoDecimals(
    (technicalSum + problemSolvingSum + communicationSum + cultureFitSum) / (count * 4)
  );

  return {
    technical,
    problemSolving,
    communication,
    cultureFit,
    overall,
    totalSubmitted: count,
    recommendationBreakdown: breakdown,
  };
}

/**
 * Enforces job-level RBAC for scorecard access:
 * - Denies any user attempting to view scorecards on their own candidate application (403).
 * - Enforces explicit job_collaborators membership for hiring_manager (403).
 */
export async function assertScorecardJobAccess(
  ctx: OrgAccessContext,
  jobId: string,
  candidateUserId: string
): Promise<void> {
  if (candidateUserId === ctx.session.user.id) {
    throw new ForbiddenError("Candidates are not permitted to access interview scorecards");
  }

  if (ctx.member.role !== "hiring_manager") {
    return;
  }

  const [collaborator] = await db
    .select({ role: jobCollaborators.role })
    .from(jobCollaborators)
    .where(
      and(
        eq(jobCollaborators.jobId, jobId),
        eq(jobCollaborators.userId, ctx.session.user.id)
      )
    )
    .limit(1);

  if (!collaborator) {
    throw new ForbiddenError("Hiring managers can only access jobs assigned to them");
  }
}

async function fetchRoundScorecardEntries(
  organizationId: string,
  roundIds: readonly string[]
): Promise<Map<string, ScorecardEntryDto[]>> {
  const byRound = new Map<string, ScorecardEntryDto[]>();
  if (roundIds.length === 0) {
    return byRound;
  }

  const rows = await db
    .select({
      id: interviewScorecards.id,
      interviewRoundId: interviewScorecards.interviewRoundId,
      applicationId: interviewScorecards.applicationId,
      evaluatorUserId: interviewScorecards.evaluatorUserId,
      evaluatorName: users.name,
      evaluatorRole: members.role,
      technicalScore: interviewScorecards.technicalScore,
      problemSolvingScore: interviewScorecards.problemSolvingScore,
      communicationScore: interviewScorecards.communicationScore,
      cultureFitScore: interviewScorecards.cultureFitScore,
      recommendation: interviewScorecards.recommendation,
      strengthsPlain: interviewScorecards.strengthsPlain,
      concernsPlain: interviewScorecards.concernsPlain,
      submittedAt: interviewScorecards.submittedAt,
    })
    .from(interviewScorecards)
    .innerJoin(users, eq(interviewScorecards.evaluatorUserId, users.id))
    .leftJoin(
      members,
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, interviewScorecards.evaluatorUserId)
      )
    )
    .where(inArray(interviewScorecards.interviewRoundId, [...roundIds]))
    .orderBy(asc(interviewScorecards.submittedAt), asc(interviewScorecards.id));

  for (const row of rows) {
    const list = byRound.get(row.interviewRoundId) ?? [];
    list.push({
      id: row.id,
      interviewRoundId: row.interviewRoundId,
      applicationId: row.applicationId,
      evaluatorUserId: row.evaluatorUserId,
      evaluatorName: row.evaluatorName,
      evaluatorRole: row.evaluatorRole ?? null,
      technicalScore: row.technicalScore,
      problemSolvingScore: row.problemSolvingScore,
      communicationScore: row.communicationScore,
      cultureFitScore: row.cultureFitScore,
      recommendation: row.recommendation,
      strengthsPlain: row.strengthsPlain,
      concernsPlain: row.concernsPlain,
      submittedAt: row.submittedAt,
    });
    byRound.set(row.interviewRoundId, list);
  }

  return byRound;
}

/**
 * Loads scorecards for a single interview round with Anti-Anchoring Blind Guard:
 * - Assigned interviewers and hiring_managers CANNOT see peer scorecards or averages until
 *   they have submitted their own scorecard (`EXISTS` check in PostgreSQL).
 * - Non-interviewer owner/company_admin/recruiter can inspect submitted scorecards immediately.
 * - Candidates are strictly denied (403).
 */
export async function getRoundScorecards(
  ctx: OrgAccessContext,
  roundId: string
): Promise<RoundScorecardsView> {
  if (!uuidSchema.safeParse(roundId).success) {
    throw new ScorecardServiceError("Mã vòng phỏng vấn không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const viewerUserId = ctx.session.user.id;

  const [roundMeta] = await db
    .select({
      roundId: interviewRounds.id,
      applicationId: interviewRounds.applicationId,
      roundNumber: interviewRounds.roundNumber,
      roundTitle: interviewRounds.title,
      jobId: applications.jobId,
      candidateUserId: applications.candidateUserId,
      isAssignedInterviewer: sql<boolean>`EXISTS (
        SELECT 1 FROM ${interviewRoundInterviewers}
        WHERE ${interviewRoundInterviewers.interviewRoundId} = ${interviewRounds.id}
          AND ${interviewRoundInterviewers.interviewerUserId} = ${viewerUserId}
      )`,
      hasSelfSubmitted: sql<boolean>`EXISTS (
        SELECT 1 FROM ${interviewScorecards}
        WHERE ${interviewScorecards.interviewRoundId} = ${interviewRounds.id}
          AND ${interviewScorecards.evaluatorUserId} = ${viewerUserId}
      )`,
      submittedCount: sql<number>`(
        SELECT count(*)::int FROM ${interviewScorecards}
        WHERE ${interviewScorecards.interviewRoundId} = ${interviewRounds.id}
      )`,
      totalInterviewersCount: sql<number>`(
        SELECT count(*)::int FROM ${interviewRoundInterviewers}
        WHERE ${interviewRoundInterviewers.interviewRoundId} = ${interviewRounds.id}
      )`,
    })
    .from(interviewRounds)
    .innerJoin(applications, eq(interviewRounds.applicationId, applications.id))
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(interviewRounds.id, roundId),
        eq(applications.organizationId, ctx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!roundMeta) {
    throw new ScorecardServiceError("Không tìm thấy vòng phỏng vấn.", 404, "ROUND_NOT_FOUND");
  }

  await assertScorecardJobAccess(ctx, roundMeta.jobId, roundMeta.candidateUserId);

  const isHiringManager = ctx.member.role === "hiring_manager";
  const peersLocked =
    (Boolean(roundMeta.isAssignedInterviewer) || isHiringManager) &&
    !Boolean(roundMeta.hasSelfSubmitted);

  if (peersLocked) {
    // Anti-Anchoring Blind Guard: zero peer rows queried or returned.
    return {
      roundId: roundMeta.roundId,
      applicationId: roundMeta.applicationId,
      roundNumber: roundMeta.roundNumber,
      roundTitle: roundMeta.roundTitle,
      myScorecard: null,
      peersLocked: true,
      submittedCount: Number(roundMeta.submittedCount),
      totalInterviewersCount: Number(roundMeta.totalInterviewersCount),
      peerScorecards: [],
      averages: null,
    };
  }

  const entriesByRound = await fetchRoundScorecardEntries(ctx.organization.id, [
    roundMeta.roundId,
  ]);
  const allEntries = entriesByRound.get(roundMeta.roundId) ?? [];
  const myScorecard = allEntries.find((item) => item.evaluatorUserId === viewerUserId) ?? null;
  const peerScorecards = allEntries.filter((item) => item.evaluatorUserId !== viewerUserId);

  return {
    roundId: roundMeta.roundId,
    applicationId: roundMeta.applicationId,
    roundNumber: roundMeta.roundNumber,
    roundTitle: roundMeta.roundTitle,
    myScorecard,
    peersLocked: false,
    submittedCount: Number(roundMeta.submittedCount),
    totalInterviewersCount: Number(roundMeta.totalInterviewersCount),
    peerScorecards,
    averages: computeScorecardAverages(allEntries),
  };
}

/**
 * Loads scorecard summaries for all interview rounds on an application, enforcing the
 * Anti-Anchoring Blind Guard independently per round so locked rounds leak zero peer data.
 */
export async function listApplicationScorecardsSummary(
  ctx: OrgAccessContext,
  applicationId: string
): Promise<ApplicationScorecardsSummary> {
  if (!uuidSchema.safeParse(applicationId).success) {
    throw new ScorecardServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [appMeta] = await db
    .select({
      id: applications.id,
      jobId: applications.jobId,
      candidateUserId: applications.candidateUserId,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.organizationId, ctx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!appMeta) {
    throw new ScorecardServiceError(
      "Không tìm thấy đơn ứng tuyển.",
      404,
      "APPLICATION_NOT_FOUND"
    );
  }

  await assertScorecardJobAccess(ctx, appMeta.jobId, appMeta.candidateUserId);

  const viewerUserId = ctx.session.user.id;
  const isHiringManager = ctx.member.role === "hiring_manager";

  const roundRows = await db
    .select({
      roundId: interviewRounds.id,
      applicationId: interviewRounds.applicationId,
      roundNumber: interviewRounds.roundNumber,
      roundTitle: interviewRounds.title,
      isAssignedInterviewer: sql<boolean>`EXISTS (
        SELECT 1 FROM ${interviewRoundInterviewers}
        WHERE ${interviewRoundInterviewers.interviewRoundId} = ${interviewRounds.id}
          AND ${interviewRoundInterviewers.interviewerUserId} = ${viewerUserId}
      )`,
      hasSelfSubmitted: sql<boolean>`EXISTS (
        SELECT 1 FROM ${interviewScorecards}
        WHERE ${interviewScorecards.interviewRoundId} = ${interviewRounds.id}
          AND ${interviewScorecards.evaluatorUserId} = ${viewerUserId}
      )`,
      submittedCount: sql<number>`(
        SELECT count(*)::int FROM ${interviewScorecards}
        WHERE ${interviewScorecards.interviewRoundId} = ${interviewRounds.id}
      )`,
      totalInterviewersCount: sql<number>`(
        SELECT count(*)::int FROM ${interviewRoundInterviewers}
        WHERE ${interviewRoundInterviewers.interviewRoundId} = ${interviewRounds.id}
      )`,
    })
    .from(interviewRounds)
    .where(eq(interviewRounds.applicationId, appMeta.id))
    .orderBy(asc(interviewRounds.roundNumber), asc(interviewRounds.createdAt));

  const unlockedRoundIds: string[] = [];
  const lockMap = new Map<string, boolean>();

  for (const row of roundRows) {
    const peersLocked =
      (Boolean(row.isAssignedInterviewer) || isHiringManager) &&
      !Boolean(row.hasSelfSubmitted);
    lockMap.set(row.roundId, peersLocked);
    if (!peersLocked) {
      unlockedRoundIds.push(row.roundId);
    }
  }

  // Only query scorecard rows for rounds that are NOT blind-locked for this viewer.
  const entriesByRound = await fetchRoundScorecardEntries(
    ctx.organization.id,
    unlockedRoundIds
  );

  const rounds: RoundScorecardsView[] = roundRows.map((row) => {
    const peersLocked = lockMap.get(row.roundId) ?? true;
    if (peersLocked) {
      return {
        roundId: row.roundId,
        applicationId: row.applicationId,
        roundNumber: row.roundNumber,
        roundTitle: row.roundTitle,
        myScorecard: null,
        peersLocked: true,
        submittedCount: Number(row.submittedCount),
        totalInterviewersCount: Number(row.totalInterviewersCount),
        peerScorecards: [],
        averages: null,
      };
    }

    const allEntries = entriesByRound.get(row.roundId) ?? [];
    const myScorecard = allEntries.find((item) => item.evaluatorUserId === viewerUserId) ?? null;
    const peerScorecards = allEntries.filter((item) => item.evaluatorUserId !== viewerUserId);

    return {
      roundId: row.roundId,
      applicationId: row.applicationId,
      roundNumber: row.roundNumber,
      roundTitle: row.roundTitle,
      myScorecard,
      peersLocked: false,
      submittedCount: Number(row.submittedCount),
      totalInterviewersCount: Number(row.totalInterviewersCount),
      peerScorecards,
      averages: computeScorecardAverages(allEntries),
    };
  });

  return {
    applicationId: appMeta.id,
    rounds,
  };
}
