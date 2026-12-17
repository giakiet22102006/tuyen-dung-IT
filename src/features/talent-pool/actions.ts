"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { AuthGuardError, requireOrgMember, requireSession } from "@/features/auth/guards";
import {
  TALENT_POOL_ROLES,
  TalentPoolServiceError,
  type AcceptTalentInviteInput,
  type AcceptTalentInviteResult,
  type CancelTalentInviteResult,
  type DeclineTalentInviteResult,
  type SendTalentInviteInput,
  type SendTalentInviteResult,
} from "@/features/talent-pool/schemas";
import {
  acceptTalentInvite,
  cancelTalentInvite,
  declineTalentInvite,
  sendTalentInvite,
} from "@/features/talent-pool/service";
import { logger } from "@/lib/logger";

export type TalentPoolActionErrorResult = {
  ok: false;
  error: string;
  code: string;
  statusCode: number;
};

export type SendTalentInviteActionResult =
  | { ok: true; result: SendTalentInviteResult }
  | TalentPoolActionErrorResult;

export type CancelTalentInviteActionResult =
  | { ok: true; result: CancelTalentInviteResult }
  | TalentPoolActionErrorResult;

export type AcceptTalentInviteActionResult =
  | { ok: true; result: AcceptTalentInviteResult }
  | TalentPoolActionErrorResult;

export type DeclineTalentInviteActionResult =
  | { ok: true; result: DeclineTalentInviteResult }
  | TalentPoolActionErrorResult;

function handleTalentPoolActionError(
  error: unknown,
  actionName: string
): TalentPoolActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof TalentPoolServiceError) {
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
    error: "Không thể xử lý yêu cầu Talent Pool lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

export async function sendTalentInviteAction(
  orgSlug: string,
  input: SendTalentInviteInput
): Promise<SendTalentInviteActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, TALENT_POOL_ROLES);
    const result = await sendTalentInvite(ctx, input);
    revalidatePath(`/workspace/${orgSlug}/talent`);
    revalidatePath("/candidate/invites");
    return { ok: true, result };
  } catch (error) {
    return handleTalentPoolActionError(error, "sendTalentInviteAction");
  }
}

export async function cancelTalentInviteAction(
  orgSlug: string,
  inviteId: string
): Promise<CancelTalentInviteActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, TALENT_POOL_ROLES);
    const result = await cancelTalentInvite(ctx, inviteId);
    revalidatePath(`/workspace/${orgSlug}/talent`);
    revalidatePath("/candidate/invites");
    return { ok: true, result };
  } catch (error) {
    return handleTalentPoolActionError(error, "cancelTalentInviteAction");
  }
}

export async function acceptTalentInviteAction(
  input: AcceptTalentInviteInput
): Promise<AcceptTalentInviteActionResult> {
  try {
    const [session, reqHeaders] = await Promise.all([requireSession(), headers()]);
    const result = await acceptTalentInvite(session.user.id, input, { headers: reqHeaders });
    revalidatePath("/candidate/invites");
    revalidatePath("/candidate/applications");
    revalidatePath(`/workspace/${result.orgSlug}/talent`);
    return { ok: true, result };
  } catch (error) {
    return handleTalentPoolActionError(error, "acceptTalentInviteAction");
  }
}

export async function declineTalentInviteAction(
  inviteId: string
): Promise<DeclineTalentInviteActionResult> {
  try {
    const session = await requireSession();
    const result = await declineTalentInvite(session.user.id, inviteId);
    revalidatePath("/candidate/invites");
    return { ok: true, result };
  } catch (error) {
    return handleTalentPoolActionError(error, "declineTalentInviteAction");
  }
}
