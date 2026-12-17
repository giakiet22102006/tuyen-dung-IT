"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import {
  CandidateAccountOpsError,
  deleteCandidateAccount,
  type DeleteCandidateAccountResult,
} from "@/features/candidate/privacy/account-ops";
import { extractRequestConsentMeta } from "@/lib/consent-context";
import { logger } from "@/lib/logger";

export interface DeleteCandidateAccountInput {
  confirmationPhrase: string;
}

export interface AccountActionOptions {
  headers?: Headers;
}

export type DeleteCandidateAccountActionResult =
  | { ok: true; data: DeleteCandidateAccountResult }
  | { ok: false; error: string; code: string; statusCode: number };

async function resolveOptionalHeaders(override?: Headers): Promise<Headers | undefined> {
  if (override) {
    return override;
  }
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
  input: DeleteCandidateAccountInput,
  options?: AccountActionOptions
): Promise<DeleteCandidateAccountActionResult> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requireSession({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const data = await deleteCandidateAccount({
      userId: session.user.id,
      confirmationPhrase: input.confirmationPhrase,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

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
