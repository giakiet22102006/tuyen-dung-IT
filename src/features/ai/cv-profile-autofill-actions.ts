"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  CvAutofillError,
  extractProfileDraftFromCv,
  type CvProfileAutofillResult,
} from "@/features/ai/cv-profile-autofill";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

const extractProfileDraftFromCvInputSchema = z.object({
  cvId: z.string().uuid("Mã CV không hợp lệ."),
  grantAiConsentNow: z.boolean().optional().default(false),
});

export type ExtractProfileDraftFromCvActionInput = z.input<
  typeof extractProfileDraftFromCvInputSchema
>;

export type ExtractProfileDraftFromCvActionResult =
  | { ok: true; data: CvProfileAutofillResult }
  | { ok: false; error: string; code?: string; statusCode?: number };

/**
 * Public Server Action for CV PDF -> IT Profile Auto-Fill.
 * Strictly strips all internal service options (`skipCache`, `skipRateLimit`, `geminiClient`, `headers`)
 * so untrusted RPC callers cannot bypass rate limiting or caching.
 */
export async function extractProfileDraftFromCvAction(
  input: ExtractProfileDraftFromCvActionInput
): Promise<ExtractProfileDraftFromCvActionResult> {
  try {
    const parsed = extractProfileDraftFromCvInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dữ liệu yêu cầu tự điền hồ sơ không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = await headers();
    const session = await requireSession({ headers: reqHeaders });

    const data = await extractProfileDraftFromCv({
      userId: session.user.id,
      cvId: parsed.data.cvId,
      grantAiConsentNow: parsed.data.grantAiConsentNow,
      headers: reqHeaders,
    });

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
    if (error instanceof CvAutofillError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        statusCode: error.statusCode,
      };
    }
    logger.error({ err: error }, "extractProfileDraftFromCvAction failed");
    return {
      ok: false,
      error: "Không thể phân tích CV lúc này. Vui lòng thử lại sau.",
      code: "INTERNAL_ERROR",
      statusCode: 500,
    };
  }
}
