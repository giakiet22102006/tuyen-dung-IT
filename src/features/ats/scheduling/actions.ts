"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  ATS_HR_ROLES,
  SchedulingServiceError,
  type CancelAvailabilitySlotResult,
  type CancelInterviewRoundInput,
  type CancelInterviewRoundResult,
  type CompleteInterviewRoundResult,
  type CreatedAvailabilitySlotResult,
  type CreateAvailabilitySlotInput,
  type CreateInterviewRoundInput,
  type CreateInterviewRoundResult,
  type RequestRescheduleInterviewRoundInput,
  type RequestRescheduleInterviewRoundResult,
  type SelectInterviewSlotOptionInput,
  type SelectInterviewSlotOptionResult,
} from "@/features/ats/scheduling/schemas";
import {
  cancelAvailabilitySlot,
  cancelInterviewRound,
  completeInterviewRound,
  createAvailabilitySlot,
  createAvailabilitySlotsBatch,
  createInterviewRound,
  requestRescheduleInterviewRound,
  selectInterviewSlotOption,
} from "@/features/ats/scheduling/service";
import { AuthGuardError, requireOrgMember, requireSession } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export interface SchedulingActionErrorResult {
  ok: false;
  error: string;
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;
}

export type SchedulingActionResult<T> =
  | { ok: true; data: T }
  | SchedulingActionErrorResult;

function handleSchedulingActionError(
  error: unknown,
  actionName: string
): SchedulingActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof SchedulingServiceError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
      details: error.details,
    };
  }
  logger.error({ err: error }, `${actionName} failed`);
  return {
    ok: false,
    error: "Không thể xử lý lịch phỏng vấn lúc này. Vui lòng thử lại.",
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

export async function createAvailabilitySlotAction(
  orgSlug: string,
  input: CreateAvailabilitySlotInput
): Promise<SchedulingActionResult<CreatedAvailabilitySlotResult>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
    const data = await createAvailabilitySlot(ctx, input);
    safeRevalidatePath(`/workspace/${orgSlug}/availability`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "createAvailabilitySlotAction");
  }
}

export async function createAvailabilitySlotsBatchAction(
  orgSlug: string,
  inputs: readonly CreateAvailabilitySlotInput[]
): Promise<SchedulingActionResult<CreatedAvailabilitySlotResult[]>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
    const data = await createAvailabilitySlotsBatch(ctx, inputs);
    safeRevalidatePath(`/workspace/${orgSlug}/availability`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "createAvailabilitySlotsBatchAction");
  }
}

export async function cancelAvailabilitySlotAction(
  orgSlug: string,
  slotId: string
): Promise<SchedulingActionResult<CancelAvailabilitySlotResult>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
    const data = await cancelAvailabilitySlot(ctx, slotId);
    safeRevalidatePath(`/workspace/${orgSlug}/availability`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "cancelAvailabilitySlotAction");
  }
}

export async function createInterviewRoundAction(
  orgSlug: string,
  input: CreateInterviewRoundInput
): Promise<SchedulingActionResult<CreateInterviewRoundResult>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_HR_ROLES, { headers: reqHeaders });
    const data = await createInterviewRound(ctx, input);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/workspace/${orgSlug}/availability`);
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "createInterviewRoundAction");
  }
}

export async function cancelInterviewRoundAction(
  orgSlug: string,
  input: CancelInterviewRoundInput
): Promise<SchedulingActionResult<CancelInterviewRoundResult>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_HR_ROLES, { headers: reqHeaders });
    const data = await cancelInterviewRound(ctx, input.roundId, input.reason);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/workspace/${orgSlug}/availability`);
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "cancelInterviewRoundAction");
  }
}

export async function completeInterviewRoundAction(
  orgSlug: string,
  roundId: string
): Promise<SchedulingActionResult<CompleteInterviewRoundResult>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_HR_ROLES, { headers: reqHeaders });
    const data = await completeInterviewRound(ctx, roundId);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "completeInterviewRoundAction");
  }
}

export async function selectInterviewSlotOptionAction(
  input: SelectInterviewSlotOptionInput
): Promise<SchedulingActionResult<SelectInterviewSlotOptionResult>> {
  try {
    const reqHeaders = await headers();
    const session = await requireSession({ headers: reqHeaders });
    const data = await selectInterviewSlotOption(session.user.id, input);
    safeRevalidatePath("/candidate/applications");
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "selectInterviewSlotOptionAction");
  }
}

export async function requestRescheduleInterviewRoundAction(
  input: RequestRescheduleInterviewRoundInput
): Promise<SchedulingActionResult<RequestRescheduleInterviewRoundResult>> {
  try {
    const reqHeaders = await headers();
    const session = await requireSession({ headers: reqHeaders });
    const data = await requestRescheduleInterviewRound(session.user.id, input);
    safeRevalidatePath("/candidate/applications");
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleSchedulingActionError(error, "requestRescheduleInterviewRoundAction");
  }
}
