"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { applications, jobs } from "@/db/schema";
import {
  ATS_CHAT_EMPLOYER_SEND_ROLES,
  AtsMessageServiceError,
  type MarkApplicationMessagesReadResult,
  type SendApplicationMessageInput,
  type SendApplicationMessageResult,
} from "@/features/ats/messages/schemas";
import {
  markApplicationMessagesRead,
  sendCandidateApplicationMessage,
  sendWorkspaceApplicationMessage,
} from "@/features/ats/messages/service";
import {
  AuthGuardError,
  requireJobAccess,
  requireOrgMember,
  requireSession,
} from "@/features/auth/guards";
import { logger } from "@/lib/logger";

const uuidSchema = z.string().uuid();

export interface AtsMessageActionErrorResult {
  ok: false;
  error: string;
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;
}

export type SendApplicationMessageActionResult =
  | { ok: true; data: SendApplicationMessageResult }
  | AtsMessageActionErrorResult;

export type MarkApplicationMessagesReadActionResult =
  | { ok: true; data: MarkApplicationMessagesReadResult }
  | AtsMessageActionErrorResult;

function handleMessageActionError(
  error: unknown,
  actionName: string
): AtsMessageActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof AtsMessageServiceError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
      details: error.details,
    };
  }
  logger.error({ err: error }, `${actionName} failed`);
  return {
    ok: false,
    error: "Không thể xử lý tin nhắn lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

function safeRevalidatePath(path: string): void {
  try {
    revalidatePath(path);
  } catch {
    // No-op outside Next.js request context
  }
}

export async function sendCandidateApplicationMessageAction(
  input: SendApplicationMessageInput,
  options?: { headers?: Headers }
): Promise<SendApplicationMessageActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });
    const data = await sendCandidateApplicationMessage(session.user.id, input);
    safeRevalidatePath(`/candidate/applications/${data.message.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleMessageActionError(error, "sendCandidateApplicationMessageAction");
  }
}

export async function sendWorkspaceApplicationMessageAction(
  orgSlug: string,
  input: SendApplicationMessageInput,
  options?: { headers?: Headers }
): Promise<SendApplicationMessageActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const ctx = await requireOrgMember(orgSlug, ATS_CHAT_EMPLOYER_SEND_ROLES, {
      headers: reqHeaders,
    });
    const data = await sendWorkspaceApplicationMessage(ctx, input);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
    safeRevalidatePath(`/workspace/${orgSlug}/applicants/${data.message.applicationId}`);
    return { ok: true, data };
  } catch (error) {
    return handleMessageActionError(error, "sendWorkspaceApplicationMessageAction");
  }
}

export async function markCandidateMessagesReadAction(
  applicationId: string,
  options?: { headers?: Headers }
): Promise<MarkApplicationMessagesReadActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const session = await requireSession({ headers: reqHeaders });
    const data = await markApplicationMessagesRead(session.user.id, applicationId, "candidate");
    return { ok: true, data };
  } catch (error) {
    return handleMessageActionError(error, "markCandidateMessagesReadAction");
  }
}

export async function markWorkspaceMessagesReadAction(
  orgSlug: string,
  applicationId: string,
  options?: { headers?: Headers }
): Promise<MarkApplicationMessagesReadActionResult> {
  try {
    const reqHeaders = options?.headers ?? (await headers());
    const orgCtx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
    if (!uuidSchema.safeParse(applicationId).success) {
      throw new AtsMessageServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
    }

    const [app] = await db
      .select({ jobId: applications.jobId })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .where(
        and(
          eq(applications.id, applicationId),
          eq(applications.organizationId, orgCtx.organization.id),
          isNull(jobs.deletedAt)
        )
      )
      .limit(1);

    if (!app) {
      throw new AtsMessageServiceError(
        "Không tìm thấy đơn ứng tuyển.",
        404,
        "APPLICATION_NOT_FOUND"
      );
    }

    const jobCtx = await requireJobAccess(orgSlug, app.jobId, { headers: reqHeaders });
    const data = await markApplicationMessagesRead(
      jobCtx.session.user.id,
      applicationId,
      "employer"
    );
    return { ok: true, data };
  } catch (error) {
    return handleMessageActionError(error, "markWorkspaceMessagesReadAction");
  }
}
