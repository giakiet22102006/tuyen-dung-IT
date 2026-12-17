"use server";

import { revalidatePath } from "next/cache";
import {
  getWorkspaceApplicationDetail,
  listJobApplicants,
  listWorkspaceAtsJobs,
  type ListJobApplicantsResult,
  type WorkspaceApplicationDetail,
  type WorkspaceAtsJobSummary,
} from "@/features/ats/applicants/queries";
import type {
  AddApplicationInternalNoteInput,
  ListJobApplicantsFilterInput,
  MoveApplicationStageInput,
  RejectApplicationInput,
} from "@/features/ats/applicants/schemas";
import {
  ATS_APPLICANT_MUTATION_ROLES,
  AtsApplicantServiceError,
  addApplicationInternalNote,
  markApplicationViewed,
  moveApplicationStage,
  rejectApplication,
  type AddApplicationInternalNoteResult,
  type MarkApplicationViewedResult,
  type MoveApplicationStageResult,
  type RejectApplicationResult,
} from "@/features/ats/applicants/service";
import {
  AuthGuardError,
  requireJobAccess,
  requireOrgMember,
} from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export interface AtsApplicantActionErrorResult {
  ok: false;
  error: string;
  code?: string;
  statusCode?: number;
  details?: Record<string, unknown>;
}

export type AtsApplicantActionResult<T> =
  | { ok: true; data: T }
  | AtsApplicantActionErrorResult;

function handleApplicantActionError(
  error: unknown,
  actionName: string
): AtsApplicantActionErrorResult {
  if (error instanceof AuthGuardError) {
    return {
      ok: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    };
  }
  if (error instanceof AtsApplicantServiceError) {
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
    error: "Không thể xử lý hồ sơ ứng viên lúc này. Vui lòng thử lại.",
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

function revalidateApplicantPaths(
  orgSlug: string,
  applicationId: string,
  jobId?: string
): void {
  safeRevalidatePath(`/workspace/${orgSlug}/applicants`);
  safeRevalidatePath(`/workspace/${orgSlug}/applicants/${applicationId}`);
  if (jobId) {
    safeRevalidatePath(`/workspace/${orgSlug}/jobs/${jobId}/ats`);
    safeRevalidatePath(`/workspace/${orgSlug}/jobs/${jobId}/applicants`);
  }
  safeRevalidatePath(`/candidate/applications`);
  safeRevalidatePath(`/candidate/applications/${applicationId}`);
}

export async function listWorkspaceAtsJobsAction(
  orgSlug: string,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<WorkspaceAtsJobSummary[]>> {
  try {
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: options?.headers });
    const data = await listWorkspaceAtsJobs(ctx);
    return { ok: true, data };
  } catch (error) {
    return handleApplicantActionError(error, "listWorkspaceAtsJobsAction");
  }
}

export async function listJobApplicantsAction(
  orgSlug: string,
  jobId: string,
  filters?: ListJobApplicantsFilterInput,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<ListJobApplicantsResult>> {
  try {
    const ctx = await requireJobAccess(orgSlug, jobId, { headers: options?.headers });
    const data = await listJobApplicants(ctx, jobId, filters);
    return { ok: true, data };
  } catch (error) {
    return handleApplicantActionError(error, "listJobApplicantsAction");
  }
}

export async function getWorkspaceApplicationDetailAction(
  orgSlug: string,
  applicationId: string,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<WorkspaceApplicationDetail>> {
  try {
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: options?.headers });
    const detail = await getWorkspaceApplicationDetail(ctx, applicationId);
    if (!detail) {
      return {
        ok: false,
        error: "Không tìm thấy hồ sơ ứng tuyển.",
        code: "APPLICATION_NOT_FOUND",
        statusCode: 404,
      };
    }
    return { ok: true, data: detail };
  } catch (error) {
    return handleApplicantActionError(error, "getWorkspaceApplicationDetailAction");
  }
}

export async function markApplicationViewedAction(
  orgSlug: string,
  applicationId: string,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<MarkApplicationViewedResult>> {
  try {
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: options?.headers });
    const data = await markApplicationViewed(ctx, applicationId);
    if (data.newlyViewed) {
      revalidateApplicantPaths(orgSlug, applicationId);
    }
    return { ok: true, data };
  } catch (error) {
    return handleApplicantActionError(error, "markApplicationViewedAction");
  }
}

export async function moveApplicationStageAction(
  orgSlug: string,
  input: MoveApplicationStageInput,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<MoveApplicationStageResult>> {
  try {
    const ctx = await requireOrgMember(orgSlug, ATS_APPLICANT_MUTATION_ROLES, {
      headers: options?.headers,
    });
    const data = await moveApplicationStage(ctx, input);
    revalidateApplicantPaths(orgSlug, data.applicationId, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handleApplicantActionError(error, "moveApplicationStageAction");
  }
}

export async function addApplicationInternalNoteAction(
  orgSlug: string,
  input: AddApplicationInternalNoteInput,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<AddApplicationInternalNoteResult>> {
  try {
    const ctx = await requireOrgMember(orgSlug, undefined, { headers: options?.headers });
    const data = await addApplicationInternalNote(ctx, input);
    revalidateApplicantPaths(orgSlug, data.applicationId, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handleApplicantActionError(error, "addApplicationInternalNoteAction");
  }
}

export async function rejectApplicationAction(
  orgSlug: string,
  input: RejectApplicationInput,
  options?: { headers?: Headers }
): Promise<AtsApplicantActionResult<RejectApplicationResult>> {
  try {
    const ctx = await requireOrgMember(orgSlug, ATS_APPLICANT_MUTATION_ROLES, {
      headers: options?.headers,
    });
    const data = await rejectApplication(ctx, input);
    revalidateApplicantPaths(orgSlug, data.applicationId, data.jobId);
    return { ok: true, data };
  } catch (error) {
    return handleApplicantActionError(error, "rejectApplicationAction");
  }
}
