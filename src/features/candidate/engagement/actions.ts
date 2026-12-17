"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  AuthGuardError,
  UnauthorizedError,
  requireSession,
} from "@/features/auth/guards";
import type { CreateJobAlertInput } from "@/features/candidate/engagement/schemas";
import {
  createJobAlert,
  deleteJobAlert,
  EngagementServiceError,
  toggleCompanyFollow,
  toggleJobAlert,
  toggleSavedJob,
  type CreateJobAlertResult,
  type ToggleCompanyFollowResult,
  type ToggleJobAlertResult,
  type ToggleSavedJobResult,
} from "@/features/candidate/engagement/service";
import { logger } from "@/lib/logger";

export interface EngagementActionErrorResult {
  ok: false;
  error: string;
  code?: string;
  statusCode?: number;
}

export type ToggleSavedJobActionResult =
  | { ok: true; data: ToggleSavedJobResult }
  | EngagementActionErrorResult;

export type ToggleCompanyFollowActionResult =
  | { ok: true; data: ToggleCompanyFollowResult }
  | EngagementActionErrorResult;

export type CreateJobAlertActionResult =
  | { ok: true; data: Omit<CreateJobAlertResult, "unsubscribeToken"> & { unsubscribeToken: string } }
  | EngagementActionErrorResult;

export type ToggleJobAlertActionResult =
  | { ok: true; data: ToggleJobAlertResult }
  | EngagementActionErrorResult;

export type DeleteJobAlertActionResult =
  | { ok: true; data: { id: string; deleted: true } }
  | EngagementActionErrorResult;

export interface EngagementActionOptions {
  headers?: Headers;
  clientKey?: string;
}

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
    // No-op when invoked outside Next.js request lifecycle (e.g. integration tests)
  }
}

function extractClientIp(reqHeaders?: Headers): string | undefined {
  if (!reqHeaders) {
    return undefined;
  }
  const forwardedFor = reqHeaders.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }
  const realIp = reqHeaders.get("x-real-ip")?.trim();
  return realIp || undefined;
}

function handleEngagementError(
  error: unknown,
  actionName: string
): EngagementActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof EngagementServiceError) {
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
    error: "Không thể cập nhật dữ liệu lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

export async function toggleSavedJobAction(
  jobId: string,
  options?: EngagementActionOptions
): Promise<ToggleSavedJobActionResult> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requireSession({ headers: reqHeaders });
    const data = await toggleSavedJob(session.user.id, jobId);
    safeRevalidatePath("/candidate");
    safeRevalidatePath("/candidate/saved");
    safeRevalidatePath("/search");
    return { ok: true, data };
  } catch (error) {
    return handleEngagementError(error, "toggleSavedJobAction");
  }
}

export async function toggleCompanyFollowAction(
  organizationId: string,
  options?: EngagementActionOptions
): Promise<ToggleCompanyFollowActionResult> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requireSession({ headers: reqHeaders });
    const data = await toggleCompanyFollow(session.user.id, organizationId);
    safeRevalidatePath("/candidate");
    safeRevalidatePath("/candidate/following");
    safeRevalidatePath("/companies");
    return { ok: true, data };
  } catch (error) {
    return handleEngagementError(error, "toggleCompanyFollowAction");
  }
}

/**
 * Creates a Job Alert for either a signed-in user or a guest (by email).
 */
export async function createJobAlertAction(
  input: CreateJobAlertInput,
  options?: EngagementActionOptions
): Promise<CreateJobAlertActionResult> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    let userId: string | null = null;
    let fallbackEmail: string | null = null;

    if (reqHeaders) {
      try {
        const session = await requireSession({ headers: reqHeaders });
        userId = session.user.id;
        fallbackEmail = session.user.email;
      } catch (authError) {
        if (!(authError instanceof UnauthorizedError)) {
          throw authError;
        }
      }
    }

    const data = await createJobAlert(input, {
      userId,
      fallbackEmail,
      clientKey: options?.clientKey ?? extractClientIp(reqHeaders),
    });

    safeRevalidatePath("/candidate/alerts");
    return { ok: true, data };
  } catch (error) {
    return handleEngagementError(error, "createJobAlertAction");
  }
}

export async function toggleJobAlertAction(
  alertId: string,
  options?: EngagementActionOptions
): Promise<ToggleJobAlertActionResult> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requireSession({ headers: reqHeaders });
    const data = await toggleJobAlert(session.user.id, alertId);
    safeRevalidatePath("/candidate/alerts");
    return { ok: true, data };
  } catch (error) {
    return handleEngagementError(error, "toggleJobAlertAction");
  }
}

export async function deleteJobAlertAction(
  alertId: string,
  options?: EngagementActionOptions
): Promise<DeleteJobAlertActionResult> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requireSession({ headers: reqHeaders });
    const data = await deleteJobAlert(session.user.id, alertId);
    safeRevalidatePath("/candidate/alerts");
    return { ok: true, data };
  } catch (error) {
    return handleEngagementError(error, "deleteJobAlertAction");
  }
}
