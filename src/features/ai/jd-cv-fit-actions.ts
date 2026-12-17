"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  analyzeJdCvFit,
  JdCvFitError,
  type JdCvFitResult,
} from "@/features/ai/jd-cv-fit";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

const analyzeJdCvFitInputSchema = z.object({
  jobId: z.string().uuid("Mã tin tuyển dụng không hợp lệ."),
  cvId: z.string().uuid("Mã CV không hợp lệ."),
  aiConsentGranted: z.boolean().optional().default(false),
});

export type AnalyzeJdCvFitActionInput = z.input<typeof analyzeJdCvFitInputSchema>;

export type AnalyzeJdCvFitActionResult =
  | { ok: true; data: JdCvFitResult }
  | { ok: false; error: string; code?: string; statusCode?: number };

export async function analyzeJdCvFitAction(
  input: AnalyzeJdCvFitActionInput,
  options?: { headers?: Headers }
): Promise<AnalyzeJdCvFitActionResult> {
  try {
    const parsed = analyzeJdCvFitInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dữ liệu phân tích JD–CV không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });

    const data = await analyzeJdCvFit({
      userId: session.user.id,
      jobId: parsed.data.jobId,
      cvId: parsed.data.cvId,
      aiConsentGranted: parsed.data.aiConsentGranted,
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
    if (error instanceof JdCvFitError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        statusCode: error.statusCode,
      };
    }
    logger.error({ err: error }, "analyzeJdCvFitAction failed");
    return {
      ok: false,
      error: "Không thể phân tích mức độ phù hợp JD–CV lúc này. Vui lòng thử lại.",
      code: "INTERNAL_ERROR",
      statusCode: 500,
    };
  }
}
