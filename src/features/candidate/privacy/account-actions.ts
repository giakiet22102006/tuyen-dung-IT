"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import {
  CandidateAccountOpsError,
  deleteCandidateAccount,
  type DeleteCandidateAccountResult,
} from "@/features/candidate/privacy/account-ops";
import {
  setCandidateAiCvConsent,
  type SetCandidateAiCvConsentResult,
} from "@/features/candidate/privacy/ai-consent";
import { auth } from "@/lib/auth";
import { extractRequestConsentMeta } from "@/lib/consent-context";
import { logger } from "@/lib/logger";

export interface DeleteCandidateAccountInput {
  confirmationPhrase: string;
}

export type DeleteCandidateAccountActionResult =
  | { ok: true; data: DeleteCandidateAccountResult }
  | { ok: false; error: string; code: string; statusCode: number };

const updateAiCvConsentSchema = z.object({
  granted: z.boolean(),
});

export interface UpdateAiCvConsentInput {
  granted: boolean;
}

export type UpdateAiCvConsentActionResult =
  | { ok: true; data: SetCandidateAiCvConsentResult }
  | { ok: false; error: string; code: string; statusCode: number };

async function resolveRequestHeaders(): Promise<Headers | undefined> {
  try {
    return await headers();
  } catch {
    return undefined;
  }
}

function safeRevalidatePath(path: string): void {
  try {
    revalidatePath(path);
  } catch {
    // No-op outside Next.js request context (e.g. integration tests)
  }
}

/**
 * Server Action for permanently deleting & anonymizing the authenticated user's account
 * under PDPL 91/2025/QH15. Requires exact confirmation phrase `"XOA TAI KHOAN"`.
 */
export async function deleteCandidateAccountAction(
  input: DeleteCandidateAccountInput
): Promise<DeleteCandidateAccountActionResult> {
  try {
    const reqHeaders = await resolveRequestHeaders();
    const session = await requireSession({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const data = await deleteCandidateAccount({
      userId: session.user.id,
      confirmationPhrase: input.confirmationPhrase,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (reqHeaders) {
      try {
        await auth.api.signOut({ headers: reqHeaders });
      } catch {
        // Best-effort session cookie clearing; DB sessions are already revoked in deleteCandidateAccount
      }
    }

    safeRevalidatePath("/");
    safeRevalidatePath("/candidate");
    safeRevalidatePath("/candidate/settings/privacy");

    return { ok: true, data };
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        statusCode: error.statusCode,
      };
    }
    if (error instanceof CandidateAccountOpsError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        statusCode: error.statusCode,
      };
    }
    logger.error({ err: error }, "deleteCandidateAccountAction failed");
    return {
      ok: false,
      error: "Không thể xóa tài khoản lúc này. Vui lòng thử lại sau.",
      code: "INTERNAL_ERROR",
      statusCode: 500,
    };
  }
}

/**
 * Server Action for granting or revoking PDPL `ai_cv_processing` consent.
 */
export async function updateAiCvConsentAction(
  input: UpdateAiCvConsentInput
): Promise<UpdateAiCvConsentActionResult> {
  try {
    const parsed = updateAiCvConsentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Dữ liệu cập nhật quyền xử lý CV bằng AI không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = await resolveRequestHeaders();
    const session = await requireSession({ headers: reqHeaders });

    const data = await setCandidateAiCvConsent({
      userId: session.user.id,
      granted: parsed.data.granted,
      headers: reqHeaders,
    });

    safeRevalidatePath("/candidate/settings/privacy");
    safeRevalidatePath("/candidate");

    return { ok: true, data };
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        statusCode: error.statusCode,
      };
    }
    logger.error({ err: error }, "updateAiCvConsentAction failed");
    return {
      ok: false,
      error: "Không thể cập nhật quyền xử lý CV bằng AI lúc này. Vui lòng thử lại sau.",
      code: "INTERNAL_ERROR",
      statusCode: 500,
    };
  }
}
