"use server";

import {
  AI_JD_ALLOWED_ROLES,
  AiJdAssistantError,
  generateJdFromBullets,
  jdLintInputSchema,
  lintJdQuality,
  type JdGenerationInput,
  type JdGenerationResult,
  type JdLintInput,
  type JdLintResult,
} from "@/features/ai/jd-assistant";
import { AuthGuardError, requireOrgMember } from "@/features/auth/guards";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";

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
  input: JdGenerationInput,
  options?: { headers?: Headers; skipRateLimit?: boolean }
): Promise<AiJdActionResult<JdGenerationResult>> {
  try {
    const data = await generateJdFromBullets(orgSlug, input, {
      headers: options?.headers,
      skipRateLimit: options?.skipRateLimit,
    });
    return { ok: true, data };
  } catch (error) {
    return handleJdActionError(error, "generateJdFromBulletsAction");
  }
}

export async function lintJdQualityAction(
  orgSlug: string,
  input: JdLintInput,
  options?: { headers?: Headers; skipRateLimit?: boolean }
): Promise<AiJdActionResult<JdLintResult>> {
  try {
    const orgCtx = await requireOrgMember(orgSlug, AI_JD_ALLOWED_ROLES, {
      headers: options?.headers,
    });

    if (!options?.skipRateLimit) {
      const rate = await checkRateLimit(
        "ai_jd",
        `ai-jd:${orgCtx.organization.id}:${orgCtx.session.user.id}`
      );
      if (!rate.allowed) {
        return {
          ok: false,
          error: "Bạn đã vượt quá hạn mức kiểm tra JD trong giờ qua. Vui lòng thử lại sau.",
          code: "AI_JD_RATE_LIMITED",
          statusCode: 429,
        };
      }
    }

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
