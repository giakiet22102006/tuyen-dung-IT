"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type {
  SubmitDirectApplicationInput,
  SwapApplicationCvInput,
  WithdrawApplicationInput,
} from "@/features/applications/schemas";
import {
  ApplicationServiceError,
  submitDirectApplication,
  swapApplicationCv,
  withdrawApplication,
  type SubmitDirectApplicationResult,
  type SwapApplicationCvResult,
  type WithdrawApplicationResult,
} from "@/features/applications/service";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export interface ApplicationActionErrorResult {
  ok: false;
  error: string;
  code?: string;
  statusCode?: number;
  details?: Record<string, unknown>;
}

export type SubmitDirectApplicationActionResult =
  | { ok: true; data: SubmitDirectApplicationResult }
  | ApplicationActionErrorResult;

export type SwapApplicationCvActionResult =
  | { ok: true; data: SwapApplicationCvResult }
  | ApplicationActionErrorResult;

export type WithdrawApplicationActionResult =
  | { ok: true; data: WithdrawApplicationResult }
  | ApplicationActionErrorResult;

function handleApplicationActionError(
  error: unknown,
  actionName: string
): ApplicationActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof ApplicationServiceError) {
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
    error: "Không thể xử lý đơn ứng tuyển lúc này. Vui lòng thử lại.",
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

export async function submitDirectApplicationAction(
  input: SubmitDirectApplicationInput,
  options?: { headers?: Headers }
): Promise<SubmitDirectApplicationActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });
    const data = await submitDirectApplication(session.user.id, input, {
      headers: reqHeaders,
    });
    safeRevalidatePath("/candidate");
    safeRevalidatePath("/candidate/applications");
    safeRevalidatePath(`/jobs/${data.jobSlug}`);
    return { ok: true, data };
  } catch (error) {
    return handleApplicationActionError(error, "submitDirectApplicationAction");
  }
}

export async function swapApplicationCvAction(
  input: SwapApplicationCvInput,
  options?: { headers?: Headers }
): Promise<SwapApplicationCvActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });
    const data = await swapApplicationCv(session.user.id, input);
    safeRevalidatePath("/candidate/applications");
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleApplicationActionError(error, "swapApplicationCvAction");
  }
}

export async function withdrawApplicationAction(
  input: WithdrawApplicationInput,
  options?: { headers?: Headers }
): Promise<WithdrawApplicationActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });
    const data = await withdrawApplication(session.user.id, input);
    safeRevalidatePath("/candidate");
    safeRevalidatePath("/candidate/applications");
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleApplicationActionError(error, "withdrawApplicationAction");
  }
}
