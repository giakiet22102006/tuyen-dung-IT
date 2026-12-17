"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  OFFER_HR_ROLES,
  OfferServiceError,
  type RespondToOfferInput,
  type RespondToOfferResult,
  type SendOfferInput,
  type SendOfferResult,
  type WithdrawOfferInput,
  type WithdrawOfferResult,
} from "@/features/ats/offers/schemas";
import {
  respondToOffer,
  sendOffer,
  withdrawOffer,
} from "@/features/ats/offers/service";
import {
  AuthGuardError,
  requireOrgMember,
  requireSession,
} from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export interface OfferActionErrorResult {
  ok: false;
  error: string;
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;
}

export type SendOfferActionResult =
  | { ok: true; data: SendOfferResult }
  | OfferActionErrorResult;

export type WithdrawOfferActionResult =
  | { ok: true; data: WithdrawOfferResult }
  | OfferActionErrorResult;

export type RespondToOfferActionResult =
  | { ok: true; data: RespondToOfferResult }
  | OfferActionErrorResult;

function handleOfferActionError(
  error: unknown,
  actionName: string
): OfferActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof OfferServiceError) {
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
    error: "Không thể xử lý Offer lúc này. Vui lòng thử lại.",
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

export async function sendOfferAction(
  orgSlug: string,
  input: SendOfferInput,
  options?: { headers?: Headers }
): Promise<SendOfferActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const ctx = await requireOrgMember(orgSlug, OFFER_HR_ROLES, {
      headers: reqHeaders,
    });
    const data = await sendOffer(ctx, input);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants/${data.offer.applicationId}`);
    safeRevalidatePath(`/candidate/applications/${data.offer.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleOfferActionError(error, "sendOfferAction");
  }
}

export async function withdrawOfferAction(
  orgSlug: string,
  input: WithdrawOfferInput,
  options?: { headers?: Headers }
): Promise<WithdrawOfferActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const ctx = await requireOrgMember(orgSlug, OFFER_HR_ROLES, {
      headers: reqHeaders,
    });
    const data = await withdrawOffer(ctx, input);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants/${data.applicationId}`);
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleOfferActionError(error, "withdrawOfferAction");
  }
}

export async function respondToOfferAction(
  input: RespondToOfferInput,
  options?: { headers?: Headers }
): Promise<RespondToOfferActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });
    const data = await respondToOffer(session.user.id, input);
    safeRevalidatePath("/candidate");
    safeRevalidatePath("/candidate/applications");
    safeRevalidatePath(`/candidate/applications/${data.applicationId}`);
    safeRevalidatePath("/search");
    return { ok: true, data };
  } catch (error) {
    return handleOfferActionError(error, "respondToOfferAction");
  }
}
