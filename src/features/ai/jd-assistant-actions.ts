"use server";

import { headers } from "next/headers";
import {
  AI_JD_ALLOWED_ROLES,
  AiJdAssistantError,
  generateJdFromBullets,
  jdLintInputSchema,
  lintJdQuality,
  suggestKnockoutQuestions,
  type JdGenerationInput,
  type JdGenerationResult,
  type JdLintInput,
  type JdLintResult,
  type KnockoutSuggestionInput,
  type KnockoutSuggestionResult,
} from "@/features/ai/jd-assistant";
import { AuthGuardError, requireOrgMember } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export type AiJdActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; statusCode?: number };

function handleJdActionError(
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
  if (error instanceof AiJdAssistantError) {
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
    error: "Không thể xử lý yêu cầu Trợ lý JD lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

export async function generateJdFromBulletsAction(
  orgSlug: string,
  input: JdGenerationInput
): Promise<AiJdActionResult<JdGenerationResult>> {
  try {
    const reqHeaders = await headers();
    const data = await generateJdFromBullets(orgSlug, input, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleJdActionError(error, "generateJdFromBulletsAction");
  }
}

export async function lintJdQualityAction(
  orgSlug: string,
  input: JdLintInput
): Promise<AiJdActionResult<JdLintResult>> {
  try {
    const reqHeaders = await headers();
    await requireOrgMember(orgSlug, AI_JD_ALLOWED_ROLES, {
      headers: reqHeaders,
    });

    const parsed = jdLintInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dữ liệu kiểm tra chất lượng JD không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const data = lintJdQuality(parsed.data);
    return { ok: true, data };
  } catch (error) {
    return handleJdActionError(error, "lintJdQualityAction");
  }
}

export async function suggestKnockoutQuestionsAction(
  orgSlug: string,
  input: KnockoutSuggestionInput
): Promise<AiJdActionResult<KnockoutSuggestionResult>> {
  try {
    const reqHeaders = await headers();
    const data = await suggestKnockoutQuestions(orgSlug, input, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleJdActionError(error, "suggestKnockoutQuestionsAction");
  }
}
