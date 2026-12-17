"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { applications, interviewRounds, jobs } from "@/db/schema";
import {
  getRoundScorecards,
  listApplicationScorecardsSummary,
} from "@/features/ats/scorecards/queries";
import {
  ScorecardServiceError,
  type ApplicationScorecardsSummary,
  type RoundScorecardsView,
  type SubmitInterviewScorecardInput,
  type SubmitInterviewScorecardResult,
} from "@/features/ats/scorecards/schemas";
import { submitInterviewScorecard } from "@/features/ats/scorecards/service";
import {
  AuthGuardError,
  requireJobAccess,
  requireOrgMember,
} from "@/features/auth/guards";
import { logger } from "@/lib/logger";

const uuidSchema = z.string().uuid();

export interface ScorecardActionErrorResult {
  ok: false;
  error: string;
  code: string;
  statusCode: number;
}

export type SubmitInterviewScorecardActionResult =
  | { ok: true; data: SubmitInterviewScorecardResult }
  | ScorecardActionErrorResult;

export type GetRoundScorecardsActionResult =
  | { ok: true; data: RoundScorecardsView }
  | ScorecardActionErrorResult;

export type ListApplicationScorecardsSummaryActionResult =
  | { ok: true; data: ApplicationScorecardsSummary }
  | ScorecardActionErrorResult;

function handleScorecardActionError(
  error: unknown,
  actionName: string
): ScorecardActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof ScorecardServiceError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  logger.error({ err: error }, `${actionName} failed`);
  return {
    ok: false,
    error: "Không thể xử lý scorecard phỏng vấn lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

function safeRevalidatePath(path: string): void {
  try {
    revalidatePath(path);
  } catch {
    // No-op outside Next.js request context
  }
}

async function resolveRoundJobAccess(
  orgSlug: string,
  roundId: string,
  reqHeaders: Headers
) {
  const orgCtx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
  if (!uuidSchema.safeParse(roundId).success) {
    throw new ScorecardServiceError("Mã vòng phỏng vấn không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [row] = await db
    .select({ jobId: applications.jobId })
    .from(interviewRounds)
    .innerJoin(applications, eq(interviewRounds.applicationId, applications.id))
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(interviewRounds.id, roundId),
        eq(applications.organizationId, orgCtx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!row) {
    throw new ScorecardServiceError("Không tìm thấy vòng phỏng vấn.", 404, "ROUND_NOT_FOUND");
  }

  return await requireJobAccess(orgSlug, row.jobId, { headers: reqHeaders });
}

async function resolveApplicationJobAccess(
  orgSlug: string,
  applicationId: string,
  reqHeaders: Headers
) {
  const orgCtx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
  if (!uuidSchema.safeParse(applicationId).success) {
    throw new ScorecardServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [row] = await db
    .select({ jobId: applications.jobId })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.organizationId, orgCtx.organization.id),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!row) {
    throw new ScorecardServiceError(
      "Không tìm thấy đơn ứng tuyển.",
      404,
      "APPLICATION_NOT_FOUND"
    );
  }

  return await requireJobAccess(orgSlug, row.jobId, { headers: reqHeaders });
}

export async function submitInterviewScorecardAction(
  orgSlug: string,
  input: SubmitInterviewScorecardInput,
  options?: { headers?: Headers }
): Promise<SubmitInterviewScorecardActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const ctx = await resolveRoundJobAccess(orgSlug, input.roundId, reqHeaders);
    const data = await submitInterviewScorecard(ctx, input);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants/${data.scorecard.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleScorecardActionError(error, "submitInterviewScorecardAction");
  }
}

export async function getRoundScorecardsAction(
  orgSlug: string,
  roundId: string,
  options?: { headers?: Headers }
): Promise<GetRoundScorecardsActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const ctx = await resolveRoundJobAccess(orgSlug, roundId, reqHeaders);
    const data = await getRoundScorecards(ctx, roundId);
    return { ok: true, data };
  } catch (error) {
    return handleScorecardActionError(error, "getRoundScorecardsAction");
  }
}

export async function listApplicationScorecardsSummaryAction(
  orgSlug: string,
  applicationId: string,
  options?: { headers?: Headers }
): Promise<ListApplicationScorecardsSummaryActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const ctx = await resolveApplicationJobAccess(orgSlug, applicationId, reqHeaders);
    const data = await listApplicationScorecardsSummary(ctx, applicationId);
    return { ok: true, data };
  } catch (error) {
    return handleScorecardActionError(error, "listApplicationScorecardsSummaryAction");
  }
}
