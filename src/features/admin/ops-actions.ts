"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  AuthGuardError,
  UnauthorizedError,
  requirePlatformAdmin,
  requireSession,
} from "@/features/auth/guards";
import type {
  CreateSkillInput,
  DeleteSkillInput,
  MergeSkillsInput,
  SubmitContactFeedbackInput,
  UpdateOrganizationQuotaInput,
  UpdateReportStatusInput,
  UpdateSkillInput,
} from "@/features/admin/ops-schemas";
import {
  createSkill,
  deleteSkill,
  mergeSkills,
  submitContactFeedback,
  updateOrganizationQuota,
  updateReportStatus,
  updateSkill,
  type AdminOpsResult,
  type AdminSkillItem,
  type MergeSkillsStats,
  type OrganizationQuotaSnapshot,
} from "@/features/admin/ops-service";
import type { ReportFeedbackStatus } from "@/db/schema";
import { extractRequestConsentMeta } from "@/lib/consent-context";
import { logger } from "@/lib/logger";

export interface OpsActionOptions {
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
    // No-op outside Next.js request context (e.g. integration tests)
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

function handleOpsActionError(
  error: unknown,
  actionName: string
): { ok: false; error: string; code: string; statusCode: number } {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  logger.error({ err: error, actionName }, "Admin ops server action failed");
  return {
    ok: false,
    error: "Không thể hoàn tất thao tác quản trị lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

export async function createSkillAction(
  input: CreateSkillInput,
  options?: OpsActionOptions
): Promise<AdminOpsResult<{ skill: AdminSkillItem }>> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requirePlatformAdmin({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const result = await createSkill({
      ...input,
      actorUserId: session.user.id,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (result.ok) {
      safeRevalidatePath("/admin/skills");
      safeRevalidatePath("/admin/audit-logs");
      safeRevalidatePath("/search");
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "createSkillAction");
  }
}

export async function updateSkillAction(
  input: UpdateSkillInput,
  options?: OpsActionOptions
): Promise<AdminOpsResult<{ skill: AdminSkillItem }>> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requirePlatformAdmin({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const result = await updateSkill({
      ...input,
      actorUserId: session.user.id,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (result.ok) {
      safeRevalidatePath("/admin/skills");
      safeRevalidatePath("/admin/audit-logs");
      safeRevalidatePath("/search");
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "updateSkillAction");
  }
}

export async function deleteSkillAction(
  input: DeleteSkillInput,
  options?: OpsActionOptions
): Promise<AdminOpsResult<{ deletedSkillId: string }>> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requirePlatformAdmin({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const result = await deleteSkill({
      ...input,
      actorUserId: session.user.id,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (result.ok) {
      safeRevalidatePath("/admin/skills");
      safeRevalidatePath("/admin/audit-logs");
      safeRevalidatePath("/search");
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "deleteSkillAction");
  }
}

export async function mergeSkillsAction(
  input: MergeSkillsInput,
  options?: OpsActionOptions
): Promise<AdminOpsResult<{ targetSkill: AdminSkillItem; stats: MergeSkillsStats }>> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requirePlatformAdmin({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const result = await mergeSkills({
      ...input,
      actorUserId: session.user.id,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (result.ok) {
      safeRevalidatePath("/admin/skills");
      safeRevalidatePath("/admin/audit-logs");
      safeRevalidatePath("/search");
      safeRevalidatePath("/");
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "mergeSkillsAction");
  }
}

export async function updateOrganizationQuotaAction(
  input: UpdateOrganizationQuotaInput,
  options?: OpsActionOptions
): Promise<
  AdminOpsResult<{
    organizationId: string;
    orgSlug: string;
    before: OrganizationQuotaSnapshot;
    after: OrganizationQuotaSnapshot;
  }>
> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requirePlatformAdmin({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const result = await updateOrganizationQuota({
      ...input,
      actorUserId: session.user.id,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (result.ok) {
      safeRevalidatePath("/admin/organizations");
      safeRevalidatePath("/admin/audit-logs");
      safeRevalidatePath(`/workspace/${result.orgSlug}`);
      safeRevalidatePath(`/workspace/${result.orgSlug}/jobs`);
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "updateOrganizationQuotaAction");
  }
}

export async function updateReportStatusAction(
  input: UpdateReportStatusInput,
  options?: OpsActionOptions
): Promise<
  AdminOpsResult<{
    reportId: string;
    status: ReportFeedbackStatus;
    resolutionNotePlain: string | null;
    resolvedByUserId: string | null;
    resolvedAt: Date | null;
  }>
> {
  try {
    const reqHeaders = await resolveOptionalHeaders(options?.headers);
    const session = await requirePlatformAdmin({ headers: reqHeaders });
    const meta = extractRequestConsentMeta(reqHeaders);

    const result = await updateReportStatus({
      ...input,
      actorUserId: session.user.id,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    if (result.ok) {
      safeRevalidatePath("/admin");
      safeRevalidatePath("/admin/reports");
      safeRevalidatePath("/admin/audit-logs");
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "updateReportStatusAction");
  }
}

/**
 * Public contact/feedback submission action (works for both signed-in users and guests with email).
 * Rate-limited via the `contact_feedback` bucket.
 */
export async function submitContactFeedbackAction(
  input: SubmitContactFeedbackInput,
  options?: OpsActionOptions
): Promise<
  AdminOpsResult<{
    reportId: string;
    status: ReportFeedbackStatus;
    createdAt: Date;
  }>
> {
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

    const result = await submitContactFeedback(input, {
      userId,
      fallbackEmail,
      clientKey: options?.clientKey ?? extractClientIp(reqHeaders),
    });

    if (result.ok) {
      safeRevalidatePath("/admin");
      safeRevalidatePath("/admin/reports");
    }

    return result;
  } catch (error) {
    return handleOpsActionError(error, "submitContactFeedbackAction");
  }
}
