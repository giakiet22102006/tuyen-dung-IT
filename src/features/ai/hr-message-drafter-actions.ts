"use server";

import { headers } from "next/headers";
import {
  draftPoliteRejectionNote,
  draftTalentInviteMessage,
  HrMessageDrafterError,
  type DraftPoliteRejectionInput,
  type DraftTalentInviteInput,
  type HrMessageDraftResult,
} from "@/features/ai/hr-message-drafter";
import { AuthGuardError } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export type HrDrafterActionResult =
  | { ok: true; data: HrMessageDraftResult }
  | { ok: false; error: string; code?: string; statusCode?: number };

function handleHrDrafterError(
  error: unknown,
  actionName: string
): { ok: false; error: string; code?: string; statusCode?: number } {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof HrMessageDrafterError) {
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
    error: "Không thể soạn nháp nội dung AI lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

export async function draftPoliteRejectionNoteAction(
  orgSlug: string,
  input: DraftPoliteRejectionInput
): Promise<HrDrafterActionResult> {
  try {
    const reqHeaders = await headers();
    const data = await draftPoliteRejectionNote(orgSlug, input, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleHrDrafterError(error, "draftPoliteRejectionNoteAction");
  }
}

export async function draftTalentInviteMessageAction(
  orgSlug: string,
  input: DraftTalentInviteInput
): Promise<HrDrafterActionResult> {
  try {
    const reqHeaders = await headers();
    const data = await draftTalentInviteMessage(orgSlug, input, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleHrDrafterError(error, "draftTalentInviteMessageAction");
  }
}
