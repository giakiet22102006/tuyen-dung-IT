"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  AuthGuardError,
  requireJobAccess,
  requireOrgMember,
} from "@/features/auth/guards";
import type {
  CreateCustomPipelineStageInput,
  DeleteCustomPipelineStageInput,
  RemoveJobCollaboratorInput,
  RenamePipelineStageInput,
  ReorderPipelineStagesInput,
  UpsertJobCollaboratorInput,
} from "@/features/ats/pipeline/schemas";
import {
  ATS_PIPELINE_WRITE_ROLES,
  AtsPipelineServiceError,
  createCustomPipelineStage,
  deleteCustomPipelineStage,
  listAssignableOrgMembers,
  listJobCollaborators,
  listJobPipelineStages,
  removeJobCollaborator,
  renamePipelineStage,
  reorderPipelineStages,
  upsertJobCollaborator,
  type AssignableOrgMemberItem,
  type JobCollaboratorItem,
  type JobPipelineStageItem,
} from "@/features/ats/pipeline/service";
import { logger } from "@/lib/logger";

export interface AtsPipelineActionErrorResult {
  ok: false;
  error: string;
  code?: string;
  statusCode?: number;
  details?: Record<string, unknown>;
}

export type AtsPipelineActionResult<T> =
  | { ok: true; data: T }
  | AtsPipelineActionErrorResult;

function handlePipelineActionError(
  error: unknown,
  actionName: string
): AtsPipelineActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof AtsPipelineServiceError) {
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
    error: "Không thể xử lý cấu hình pipeline lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

function safeRevalidatePath(path: string): void {
  try {
    revalidatePath(path);
  } catch {
    // No-op outside Next.js request context (e.g. integration tests)
  }
}

function revalidateWorkspaceAtsPaths(orgSlug: string, jobId?: string): void {
  safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
  safeRevalidatePath(`/workspace/${orgSlug}/jobs`);
  if (jobId) {
    safeRevalidatePath(`/workspace/${orgSlug}/jobs/${jobId}/ats`);
    safeRevalidatePath(`/workspace/${orgSlug}/jobs/${jobId}/pipeline`);
    safeRevalidatePath(`/workspace/${orgSlug}/jobs/${jobId}/applicants`);
  }
}

export async function listJobPipelineStagesAction(
  orgSlug: string,
  jobId: string
): Promise<AtsPipelineActionResult<JobPipelineStageItem[]>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireJobAccess(orgSlug, jobId, { headers: reqHeaders });
    const data = await listJobPipelineStages(ctx);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "listJobPipelineStagesAction");
  }
}

export async function createCustomPipelineStageAction(
  orgSlug: string,
  input: CreateCustomPipelineStageInput
): Promise<AtsPipelineActionResult<JobPipelineStageItem>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_PIPELINE_WRITE_ROLES, {
      headers: reqHeaders,
    });
    const data = await createCustomPipelineStage(ctx, input);
    revalidateWorkspaceAtsPaths(orgSlug, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "createCustomPipelineStageAction");
  }
}

export async function renamePipelineStageAction(
  orgSlug: string,
  input: RenamePipelineStageInput
): Promise<AtsPipelineActionResult<JobPipelineStageItem>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_PIPELINE_WRITE_ROLES, {
      headers: reqHeaders,
    });
    const data = await renamePipelineStage(ctx, input);
    revalidateWorkspaceAtsPaths(orgSlug, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "renamePipelineStageAction");
  }
}

export async function reorderPipelineStagesAction(
  orgSlug: string,
  input: ReorderPipelineStagesInput
): Promise<AtsPipelineActionResult<JobPipelineStageItem[]>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_PIPELINE_WRITE_ROLES, {
      headers: reqHeaders,
    });
    const data = await reorderPipelineStages(ctx, input);
    revalidateWorkspaceAtsPaths(orgSlug, input.jobId);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "reorderPipelineStagesAction");
  }
}

export async function deleteCustomPipelineStageAction(
  orgSlug: string,
  input: DeleteCustomPipelineStageInput
): Promise<AtsPipelineActionResult<{ deletedStageId: string; jobId: string }>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_PIPELINE_WRITE_ROLES, {
      headers: reqHeaders,
    });
    const data = await deleteCustomPipelineStage(ctx, input);
    revalidateWorkspaceAtsPaths(orgSlug, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "deleteCustomPipelineStageAction");
  }
}

export async function listJobCollaboratorsAction(
  orgSlug: string,
  jobId: string
): Promise<AtsPipelineActionResult<JobCollaboratorItem[]>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireJobAccess(orgSlug, jobId, { headers: reqHeaders });
    const data = await listJobCollaborators(ctx);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "listJobCollaboratorsAction");
  }
}

export async function listAssignableOrgMembersAction(
  orgSlug: string
): Promise<AtsPipelineActionResult<AssignableOrgMemberItem[]>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: reqHeaders });
    const data = await listAssignableOrgMembers(ctx);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "listAssignableOrgMembersAction");
  }
}

export async function upsertJobCollaboratorAction(
  orgSlug: string,
  input: UpsertJobCollaboratorInput
): Promise<AtsPipelineActionResult<JobCollaboratorItem>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_PIPELINE_WRITE_ROLES, {
      headers: reqHeaders,
    });
    const data = await upsertJobCollaborator(ctx, input);
    revalidateWorkspaceAtsPaths(orgSlug, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "upsertJobCollaboratorAction");
  }
}

export async function removeJobCollaboratorAction(
  orgSlug: string,
  input: RemoveJobCollaboratorInput
): Promise<AtsPipelineActionResult<{ jobId: string; userId: string }>> {
  try {
    const reqHeaders = await headers();
    const ctx = await requireOrgMember(orgSlug, ATS_PIPELINE_WRITE_ROLES, {
      headers: reqHeaders,
    });
    const data = await removeJobCollaborator(ctx, input);
    revalidateWorkspaceAtsPaths(orgSlug, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handlePipelineActionError(error, "removeJobCollaboratorAction");
  }
}
