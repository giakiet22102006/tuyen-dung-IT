"use server";

import { headers } from "next/headers";
import { z } from "zod";
import {
  AiScreeningError,
  generateInterviewKit,
  generateScreeningSummary,
  getCachedScreeningAndKit,
  type CachedScreeningAndKitResult,
  type InterviewKitResult,
  type ScreeningSummaryResult,
} from "@/features/ai/screening-kit";
import { AuthGuardError } from "@/features/auth/guards";
import { logger } from "@/lib/logger";

const uuidSchema = z.uuid("Mã hồ sơ ứng tuyển không hợp lệ.");

export type AiScreeningActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; statusCode?: number };

function handleScreeningActionError(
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
  if (error instanceof AiScreeningError) {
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
    error: "Không thể phân tích hồ sơ bằng AI lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

export async function generateScreeningSummaryAction(
  orgSlug: string,
  applicationId: string
): Promise<AiScreeningActionResult<ScreeningSummaryResult>> {
  try {
    const parsedId = uuidSchema.safeParse(applicationId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? "Mã hồ sơ ứng tuyển không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = await headers();
    const data = await generateScreeningSummary(orgSlug, parsedId.data, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleScreeningActionError(error, "generateScreeningSummaryAction");
  }
}

export async function generateInterviewKitAction(
  orgSlug: string,
  applicationId: string
): Promise<AiScreeningActionResult<InterviewKitResult>> {
  try {
    const parsedId = uuidSchema.safeParse(applicationId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? "Mã hồ sơ ứng tuyển không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = await headers();
    const data = await generateInterviewKit(orgSlug, parsedId.data, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleScreeningActionError(error, "generateInterviewKitAction");
  }
}

export async function getCachedScreeningAndKitAction(
  orgSlug: string,
  applicationId: string
): Promise<AiScreeningActionResult<CachedScreeningAndKitResult>> {
  try {
    const parsedId = uuidSchema.safeParse(applicationId);
    if (!parsedId.success) {
      return {
        ok: false,
        error: parsedId.error.issues[0]?.message ?? "Mã hồ sơ ứng tuyển không hợp lệ.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      };
    }

    const reqHeaders = await headers();
    const data = await getCachedScreeningAndKit(orgSlug, parsedId.data, {
      headers: reqHeaders,
    });
    return { ok: true, data };
  } catch (error) {
    return handleScreeningActionError(error, "getCachedScreeningAndKitAction");
  }
}
