"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  generateCandidateInterviewPrep,
  InterviewPrepError,
  type CandidateInterviewPrepResult,
} from "@/features/ai/interview-prep";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

const generateInterviewPrepActionInputSchema = z.object({
  applicationId: z.string().uuid("Mã hồ sơ ứng tuyển không hợp lệ."),
  grantAiConsentNow: z.boolean().optional().default(false),
});

export type GenerateCandidateInterviewPrepActionInput = z.input<
  typeof generateInterviewPrepActionInputSchema
>;

export type GenerateCandidateInterviewPrepActionResult =
  | { ok: true; data: CandidateInterviewPrepResult }
  | { ok: false; error: string; code?: string; statusCode?: number };

/**
 * Server Action for candidate Post-Invite Personalized Interview Prep.
 * Strictly strips all internal service options (`skipCache`, `skipRateLimit`, `geminiClient`, `headers`).
 */
export async function generateCandidateInterviewPrepAction(
  input: GenerateCandidateInterviewPrepActionInput
): Promise<GenerateCandidateInterviewPrepActionResult> {
  try {
    const parsed = generateInterviewPrepActionInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dữ liệu ôn tập phỏng vấn không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = await headers();
    const session = await requireSession({ headers: reqHeaders });

    const data = await generateCandidateInterviewPrep(
      session.user.id,
      parsed.data.applicationId,
      { grantAiConsentNow: parsed.data.grantAiConsentNow },
      { headers: reqHeaders }
    );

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
    if (error instanceof InterviewPrepError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        statusCode: error.statusCode,
      };
    }
    logger.error({ err: error }, "generateCandidateInterviewPrepAction failed");
    return {
      ok: false,
      error: "Không thể tạo bộ ôn tập phỏng vấn AI lúc này. Vui lòng thử lại.",
      code: "INTERNAL_ERROR",
      statusCode: 500,
    };
  }
}
