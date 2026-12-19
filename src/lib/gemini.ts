import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getServerEnv, type ServerEnv } from "@/lib/env";

export const DEFAULT_GEMINI_LITE_MODEL = "gemini-3.5-flash-lite" as const;
export const DEFAULT_GEMINI_SMART_MODEL = "gemini-4-hydrogen" as const;

export type GeminiModelTier = "lite" | "smart";

/**
 * Resolves the Gemini model name for the requested tier from server environment overrides
 * (`GEMINI_LITE_MODEL` / `GEMINI_SMART_MODEL`), falling back to Free Tier defaults.
 */
export function resolveGeminiModel(
  tier: GeminiModelTier,
  env: Pick<ServerEnv, "GEMINI_LITE_MODEL" | "GEMINI_SMART_MODEL"> = getServerEnv()
): string {
  if (tier === "smart") {
    return env.GEMINI_SMART_MODEL ?? DEFAULT_GEMINI_SMART_MODEL;
  }
  return env.GEMINI_LITE_MODEL ?? DEFAULT_GEMINI_LITE_MODEL;
}

/**
 * Creates a `@google/genai` client strictly bounded for Vercel serverless execution (PM-007):
 * hard HTTP timeout and `retryOptions: { attempts: 1 }` to prevent multi-minute retry storms.
 */
export function createBoundedGeminiClient(apiKey: string, timeoutMs: number): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      retryOptions: { attempts: 1 },
    },
  });
}

/**
 * Returns per-request options for `ai.interactions.create(..., getGeminiRequestOptions(timeoutMs))`
 * enforcing bounded timeout and zero SDK retries (PM-007).
 */
export function getGeminiRequestOptions(timeoutMs: number): {
  timeout: number;
  maxRetries: number;
} {
  return {
    timeout: timeoutMs,
    maxRetries: 0,
  };
}

/**
 * Zod string schema for LLM outputs: trims and slices to `maxLen` BEFORE asserting `.min(minLen)`
 * so valid long Vietnamese LLM responses are normalized instead of throwing `ZodError`.
 */
export function llmBoundedString(minLen: number, maxLen: number) {
  return z
    .string()
    .transform((val) => val.trim().slice(0, maxLen).trim())
    .pipe(z.string().min(minLen));
}

/**
 * Returns true when a Gemini API error is a transient capacity/rate spike (`503` / `429`),
 * allowing a single bounded fallback from the Smart reasoning tier to the Lite tier.
 */
export function isTransientGeminiCapacityError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const record = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
    error?: { error?: { code?: unknown; message?: unknown } };
  };

  if (
    record.status === 503 ||
    record.status === 429 ||
    record.statusCode === 503 ||
    record.statusCode === 429
  ) {
    return true;
  }

  const nestedCode = record.error?.error?.code;
  if (
    record.code === "service_unavailable" ||
    record.code === "resource_exhausted" ||
    nestedCode === "service_unavailable" ||
    nestedCode === "resource_exhausted"
  ) {
    return true;
  }

  const message =
    typeof record.message === "string"
      ? record.message
      : typeof record.error?.error?.message === "string"
        ? record.error.error.message
        : "";
  return /\b(?:503|429|service_unavailable|resource_exhausted)\b|high demand/i.test(message);
}
