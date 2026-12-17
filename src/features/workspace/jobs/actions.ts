"use server";

import { revalidatePath } from "next/cache";
import { AuthGuardError, requireOrgMember } from "@/features/auth/guards";
import type {
  CreateWorkspaceJobInput,
  UpdateWorkspaceJobInput,
} from "@/features/workspace/jobs/schemas";
import {
  closeWorkspaceJob,
  createWorkspaceJob,
  JOB_WRITE_ROLES,
  pauseWorkspaceJob,
  publishWorkspaceJob,
  resumeWorkspaceJob,
  updateWorkspaceJob,
  WorkspaceJobServiceError,
  type JobStatusTransitionResult,
  type MutatedJobSummary,
  type PublishWorkspaceJobResult,
} from "@/features/workspace/jobs/service";
import { logger } from "@/lib/logger";

export type JobActionErrorResult = {
  ok: false;
  error: string;
  code?: string;
  statusCode?: number;
};

export type CreateWorkspaceJobActionResult =
  | { ok: true; job: MutatedJobSummary }
  | JobActionErrorResult;

export type UpdateWorkspaceJobActionResult =
  | { ok: true; job: MutatedJobSummary }
  | JobActionErrorResult;

export type PublishWorkspaceJobActionResult =
  | { ok: true; result: PublishWorkspaceJobResult }
  | JobActionErrorResult;

export type JobTransitionActionResult =
  | { ok: true; result: JobStatusTransitionResult }
  | JobActionErrorResult;

function handleJobActionError(error: unknown, actionName: string): JobActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof WorkspaceJobServiceError) {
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
    error: "Không thể xử lý yêu cầu tin tuyển dụng lúc này. Vui lòng thử lại.",
    code: "INTERNAL_ERROR",
    statusCode: 500,
  };
}

function revalidateWorkspaceJobPaths(orgSlug: string, jobSlug?: string): void {
  revalidatePath(`/workspace/${orgSlug}/jobs`);
  revalidatePath("/");
  revalidatePath("/search");
  if (jobSlug) {
    revalidatePath(`/jobs/${jobSlug}`);
  }
}

export async function createWorkspaceJobAction(
  orgSlug: string,
  input: CreateWorkspaceJobInput
): Promise<CreateWorkspaceJobActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
    const job = await createWorkspaceJob(ctx, input);
    revalidateWorkspaceJobPaths(orgSlug, job.slug);
    return { ok: true, job };
  } catch (error) {
    return handleJobActionError(error, "createWorkspaceJobAction");
  }
}

export async function updateWorkspaceJobAction(
  orgSlug: string,
  jobId: string,
  input: UpdateWorkspaceJobInput
): Promise<UpdateWorkspaceJobActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
    const job = await updateWorkspaceJob(ctx, jobId, input);
    revalidateWorkspaceJobPaths(orgSlug, job.slug);
    revalidatePath(`/workspace/${orgSlug}/jobs/${jobId}/edit`);
    return { ok: true, job };
  } catch (error) {
    return handleJobActionError(error, "updateWorkspaceJobAction");
  }
}

export async function publishWorkspaceJobAction(
  orgSlug: string,
  jobId: string
): Promise<PublishWorkspaceJobActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
    const result = await publishWorkspaceJob(ctx, jobId);
    revalidateWorkspaceJobPaths(orgSlug, result.slug);
    revalidatePath("/admin/jobs");
    return { ok: true, result };
  } catch (error) {
    return handleJobActionError(error, "publishWorkspaceJobAction");
  }
}

export async function pauseWorkspaceJobAction(
  orgSlug: string,
  jobId: string
): Promise<JobTransitionActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
    const result = await pauseWorkspaceJob(ctx, jobId);
    revalidateWorkspaceJobPaths(orgSlug);
    return { ok: true, result };
  } catch (error) {
    return handleJobActionError(error, "pauseWorkspaceJobAction");
  }
}

export async function resumeWorkspaceJobAction(
  orgSlug: string,
  jobId: string
): Promise<JobTransitionActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
    const result = await resumeWorkspaceJob(ctx, jobId);
    revalidateWorkspaceJobPaths(orgSlug);
    return { ok: true, result };
  } catch (error) {
    return handleJobActionError(error, "resumeWorkspaceJobAction");
  }
}

export async function closeWorkspaceJobAction(
  orgSlug: string,
  jobId: string
): Promise<JobTransitionActionResult> {
  try {
    const ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
    const result = await closeWorkspaceJob(ctx, jobId);
    revalidateWorkspaceJobPaths(orgSlug);
    return { ok: true, result };
  } catch (error) {
    return handleJobActionError(error, "closeWorkspaceJobAction");
  }
}
