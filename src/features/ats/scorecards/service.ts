import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  applicationEvents,
  applications,
  interviewRoundInterviewers,
  interviewRounds,
  interviewScorecards,
  jobs,
} from "@/db/schema";
import { assertScorecardJobAccess } from "@/features/ats/scorecards/queries";
import {
  ScorecardServiceError,
  submitInterviewScorecardSchema,
  type ScorecardEntryDto,
  type SubmitInterviewScorecardInput,
  type SubmitInterviewScorecardResult,
} from "@/features/ats/scorecards/schemas";
import type { OrgAccessContext } from "@/features/auth/guards";
import { broadcastRealtimeEvent } from "@/lib/realtime";

const SCORABLE_ROUND_STATUSES = new Set([
  "scheduled",
  "reschedule_requested",
  "completed",
]);

function isPgUniqueViolation(error: unknown, constraintName?: string): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as {
    code?: string;
    constraint?: string;
    constraint_name?: string;
    cause?: unknown;
  };
  if (err.code === "23505") {
    const matchedConstraint = err.constraint_name ?? err.constraint;
    return !constraintName || matchedConstraint === constraintName;
  }
  if (err.cause && err.cause !== error) {
    return isPgUniqueViolation(err.cause, constraintName);
  }
  return false;
}

/**
 * Submits a submit-once immutable interview scorecard.
 * - Enforces tenant & job-level access (including hiring_manager job_collaborators and candidate denial).
 * - Maps uq_interview_scorecards_round_evaluator (PG 23505) to 409 SCORECARD_ALREADY_SUBMITTED.
 * - Appends an `internal_only` application_event (NEVER `candidate_visible`).
 * - Awaits Supabase Realtime broadcast post-commit without leaking scores to anchored peers.
 */
export async function submitInterviewScorecard(
  ctx: OrgAccessContext,
  rawInput: SubmitInterviewScorecardInput,
  options: { now?: Date } = {}
): Promise<SubmitInterviewScorecardResult> {
  const parsed = submitInterviewScorecardSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ScorecardServiceError(
      parsed.error.issues[0]?.message ?? "Dữ liệu scorecard không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const input = parsed.data;
  const now = options.now ?? new Date();

  const [roundMeta] = await db
    .select({
      roundId: interviewRounds.id,
      applicationId: interviewRounds.applicationId,
      roundNumber: interviewRounds.roundNumber,
      roundTitle: interviewRounds.title,
      roundStatus: interviewRounds.status,
      jobId: applications.jobId,
      candidateUserId: applications.candidateUserId,
    })
    .from(interviewRounds)
    .innerJoin(applications, eq(interviewRounds.applicationId, applications.id))
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(interviewRounds.id, input.roundId),
        eq(applications.organizationId, ctx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!roundMeta) {
    throw new ScorecardServiceError("Không tìm thấy vòng phỏng vấn.", 404, "ROUND_NOT_FOUND");
  }

  await assertScorecardJobAccess(ctx, roundMeta.jobId, roundMeta.candidateUserId);

  if (!SCORABLE_ROUND_STATUSES.has(roundMeta.roundStatus)) {
    throw new ScorecardServiceError(
      "Chỉ có thể nộp scorecard cho vòng phỏng vấn đã lên lịch hoặc đã hoàn thành.",
      409,
      "ROUND_NOT_SCORABLE"
    );
  }

  if (ctx.member.role === "hiring_manager") {
    const [panelist] = await db
      .select({ interviewerUserId: interviewRoundInterviewers.interviewerUserId })
      .from(interviewRoundInterviewers)
      .where(
        and(
          eq(interviewRoundInterviewers.interviewRoundId, roundMeta.roundId),
          eq(interviewRoundInterviewers.interviewerUserId, ctx.session.user.id)
        )
      )
      .limit(1);

    if (!panelist) {
      throw new ScorecardServiceError(
        "Bạn không nằm trong hội đồng phỏng vấn của vòng này nên không thể nộp scorecard.",
        403,
        "NOT_ASSIGNED_INTERVIEWER"
      );
    }
  }

  let txResult: {
    scorecard: ScorecardEntryDto;
    submittedCount: number;
  };

  try {
    txResult = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(interviewScorecards)
        .values({
          interviewRoundId: roundMeta.roundId,
          applicationId: roundMeta.applicationId,
          evaluatorUserId: ctx.session.user.id,
          technicalScore: input.technicalScore,
          problemSolvingScore: input.problemSolvingScore,
          communicationScore: input.communicationScore,
          cultureFitScore: input.cultureFitScore,
          recommendation: input.recommendation,
          strengthsPlain: input.strengthsPlain ?? null,
          concernsPlain: input.concernsPlain ?? null,
          submittedAt: now,
        })
        .returning();

      if (!inserted) {
        throw new ScorecardServiceError(
          "Không thể lưu scorecard phỏng vấn.",
          500,
          "SCORECARD_INSERT_FAILED"
        );
      }

      // Strictly internal_only and zero recommendation leak to preserve Anti-Anchoring Blind Guard.
      await tx.insert(applicationEvents).values({
        applicationId: roundMeta.applicationId,
        eventType: "scorecard_submitted",
        visibility: "internal_only",
        actorUserId: ctx.session.user.id,
        payloadJson: {
          interviewRoundId: roundMeta.roundId,
          roundNumber: roundMeta.roundNumber,
          roundTitle: roundMeta.roundTitle,
          scorecardId: inserted.id,
        },
        createdAt: now,
      });

      const [countRow] = await tx
        .select({
          submittedCount: sql<number>`count(*)::int`,
        })
        .from(interviewScorecards)
        .where(eq(interviewScorecards.interviewRoundId, roundMeta.roundId));

      return {
        scorecard: {
          id: inserted.id,
          interviewRoundId: inserted.interviewRoundId,
          applicationId: inserted.applicationId,
          evaluatorUserId: inserted.evaluatorUserId,
          evaluatorName: ctx.session.user.name,
          evaluatorRole: ctx.member.role,
          technicalScore: inserted.technicalScore,
          problemSolvingScore: inserted.problemSolvingScore,
          communicationScore: inserted.communicationScore,
          cultureFitScore: inserted.cultureFitScore,
          recommendation: inserted.recommendation,
          strengthsPlain: inserted.strengthsPlain,
          concernsPlain: inserted.concernsPlain,
          submittedAt: inserted.submittedAt,
        },
        submittedCount: Number(countRow?.submittedCount ?? 1),
      };
    });
  } catch (error) {
    if (isPgUniqueViolation(error, "uq_interview_scorecards_round_evaluator")) {
      throw new ScorecardServiceError(
        "Bạn đã nộp scorecard cho vòng phỏng vấn này rồi. Scorecard không thể sửa lại sau khi nộp.",
        409,
        "SCORECARD_ALREADY_SUBMITTED"
      );
    }
    throw error;
  }

  // Post-commit broadcast: only non-anchoring metadata (never raw scores/comments).
  await broadcastRealtimeEvent({
    topic: `round:${roundMeta.roundId}`,
    event: "scorecard_updated",
    payload: {
      roundId: roundMeta.roundId,
      applicationId: roundMeta.applicationId,
      scorecardId: txResult.scorecard.id,
      submittedCount: txResult.submittedCount,
      submittedAt: now.toISOString(),
    },
  });

  return txResult;
}
