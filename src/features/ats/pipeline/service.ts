import { and, asc, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  applications,
  jobCollaborators,
  jobPipelineStages,
  jobs,
  members,
  users,
  type JobCollaboratorRole,
  type OrgRole,
  type PipelineStageType,
} from "@/db/schema";
import {
  ForbiddenError,
  type JobAccessContext,
  type OrgAccessContext,
} from "@/features/auth/guards";
import {
  CUSTOM_PIPELINE_STAGE_TYPES,
  MAX_PIPELINE_STAGES_PER_JOB,
  TERMINAL_PIPELINE_STAGE_TYPES,
  createCustomPipelineStageSchema,
  deleteCustomPipelineStageSchema,
  removeJobCollaboratorSchema,
  renamePipelineStageSchema,
  reorderPipelineStagesSchema,
  upsertJobCollaboratorSchema,
  type CreateCustomPipelineStageInput,
  type DeleteCustomPipelineStageInput,
  type RemoveJobCollaboratorInput,
  type RenamePipelineStageInput,
  type ReorderPipelineStagesInput,
  type UpsertJobCollaboratorInput,
} from "@/features/ats/pipeline/schemas";

export const ATS_PIPELINE_WRITE_ROLES: readonly OrgRole[] = [
  "owner",
  "company_admin",
  "recruiter",
] as const;

export class AtsPipelineServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AtsPipelineServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface JobPipelineStageItem {
  id: string;
  jobId: string;
  name: string;
  stageType: PipelineStageType;
  sortOrder: number;
  isSystemLocked: boolean;
  applicantCount: number;
}

export interface JobCollaboratorItem {
  jobId: string;
  userId: string;
  role: JobCollaboratorRole;
  name: string;
  email: string;
  avatarUrl: string | null;
  orgRole: OrgRole | null;
  workEmail: string | null;
}

export interface AssignableOrgMemberItem {
  userId: string;
  memberId: string;
  orgRole: OrgRole;
  name: string;
  email: string;
  avatarUrl: string | null;
  workEmail: string | null;
}

function assertPipelineWriteRole(ctx: OrgAccessContext): void {
  if (!ATS_PIPELINE_WRITE_ROLES.includes(ctx.member.role)) {
    throw new ForbiddenError(
      "Chỉ Owner, Company Admin hoặc Recruiter mới có quyền cấu hình pipeline và cộng tác viên."
    );
  }
}

async function assertOrgJobExists(
  organizationId: string,
  jobId: string
): Promise<{ id: string; title: string }> {
  const [job] = await db
    .select({
      id: jobs.id,
      title: jobs.title,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.id, jobId),
        eq(jobs.organizationId, organizationId),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!job) {
    throw new AtsPipelineServiceError(
      "Không tìm thấy tin tuyển dụng trong workspace này.",
      404,
      "JOB_NOT_FOUND"
    );
  }

  return job;
}

function isCustomStageType(stageType: PipelineStageType): boolean {
  return (CUSTOM_PIPELINE_STAGE_TYPES as readonly string[]).includes(stageType);
}

/**
 * Lists all pipeline stages of a job (with applicant counts), ordered by `sortOrder ASC`.
 * Callers must authorize via `requireJobAccess(orgSlug, jobId)` before calling.
 */
export async function listJobPipelineStages(
  ctx: JobAccessContext
): Promise<JobPipelineStageItem[]> {
  const [stages, countRows] = await Promise.all([
    db
      .select({
        id: jobPipelineStages.id,
        jobId: jobPipelineStages.jobId,
        name: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, ctx.job.id))
      .orderBy(asc(jobPipelineStages.sortOrder), asc(jobPipelineStages.id)),
    db
      .select({
        stageId: applications.currentStageId,
        total: count(),
      })
      .from(applications)
      .where(
        and(
          eq(applications.jobId, ctx.job.id),
          eq(applications.organizationId, ctx.organization.id)
        )
      )
      .groupBy(applications.currentStageId),
  ]);

  const countByStageId = new Map<string, number>();
  for (const row of countRows) {
    if (row.stageId) {
      countByStageId.set(row.stageId, Number(row.total));
    }
  }

  return stages.map((stage) => ({
    ...stage,
    applicantCount: countByStageId.get(stage.id) ?? 0,
  }));
}

/**
 * Creates a custom non-terminal pipeline stage (`screening` | `interview` | `offer`)
 * on a job belonging to `ctx.organization.id`, placing it before terminal system stages
 * (`hired`, `rejected`, `withdrawn`) and normalizing `sortOrder`.
 */
export async function createCustomPipelineStage(
  ctx: OrgAccessContext,
  rawInput: CreateCustomPipelineStageInput
): Promise<JobPipelineStageItem> {
  assertPipelineWriteRole(ctx);

  const parsed = createCustomPipelineStageSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AtsPipelineServiceError(
      parsed.error.issues[0]?.message ?? "Dữ liệu vòng tuyển dụng không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const input = parsed.data;
  await assertOrgJobExists(ctx.organization.id, input.jobId);

  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({
        id: jobPipelineStages.id,
        name: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, input.jobId))
      .orderBy(asc(jobPipelineStages.sortOrder), asc(jobPipelineStages.id))
      .for("update");

    if (existing.length >= MAX_PIPELINE_STAGES_PER_JOB) {
      throw new AtsPipelineServiceError(
        `Mỗi tin tuyển dụng chỉ hỗ trợ tối đa ${MAX_PIPELINE_STAGES_PER_JOB} vòng tuyển dụng.`,
        409,
        "PIPELINE_STAGE_LIMIT_REACHED"
      );
    }

    const normalizedNewName = input.name.toLowerCase();
    if (existing.some((stage) => stage.name.trim().toLowerCase() === normalizedNewName)) {
      throw new AtsPipelineServiceError(
        "Tên vòng tuyển dụng này đã tồn tại trong pipeline của vị trí.",
        409,
        "STAGE_NAME_DUPLICATE"
      );
    }

    // Determine insertion index: before requested stage (if valid non-applied) or before first terminal stage
    let insertIndex = existing.findIndex((stage) =>
      TERMINAL_PIPELINE_STAGE_TYPES.includes(stage.stageType)
    );
    if (insertIndex === -1) {
      insertIndex = existing.length;
    }

    if (input.insertBeforeStageId) {
      const requestedIdx = existing.findIndex((s) => s.id === input.insertBeforeStageId);
      if (requestedIdx === -1) {
        throw new AtsPipelineServiceError(
          "Không tìm thấy vòng tuyển dụng đích để chèn trước.",
          404,
          "STAGE_NOT_FOUND"
        );
      }
      const appliedIdx = existing.findIndex((s) => s.stageType === "applied");
      if (appliedIdx !== -1 && requestedIdx <= appliedIdx) {
        throw new AtsPipelineServiceError(
          "Không thể chèn vòng tùy chỉnh trước vòng Ứng tuyển mặc định.",
          409,
          "INVALID_STAGE_ORDER"
        );
      }
      insertIndex = requestedIdx;
    }

    const [created] = await tx
      .insert(jobPipelineStages)
      .values({
        jobId: input.jobId,
        name: input.name,
        stageType: input.stageType,
        sortOrder: insertIndex,
        isSystemLocked: false,
      })
      .returning();

    if (!created) {
      throw new AtsPipelineServiceError(
        "Không thể tạo vòng tuyển dụng mới.",
        500,
        "STAGE_CREATE_FAILED"
      );
    }

    // Re-sequence all stages deterministically
    const reorderedIds = [
      ...existing.slice(0, insertIndex).map((s) => s.id),
      created.id,
      ...existing.slice(insertIndex).map((s) => s.id),
    ];

    for (let idx = 0; idx < reorderedIds.length; idx++) {
      const stageId = reorderedIds[idx];
      if (!stageId) {
        continue;
      }
      await tx
        .update(jobPipelineStages)
        .set({ sortOrder: idx })
        .where(eq(jobPipelineStages.id, stageId));
    }

    return {
      id: created.id,
      jobId: created.jobId,
      name: created.name,
      stageType: created.stageType,
      sortOrder: insertIndex,
      isSystemLocked: false,
      applicantCount: 0,
    };
  });
}

/**
 * Renames a pipeline stage (and optionally updates `stageType` on custom unlocked stages).
 * Strictly protects `isSystemLocked = true` stages from `stageType` modification (`409 STAGE_SYSTEM_LOCKED`).
 */
export async function renamePipelineStage(
  ctx: OrgAccessContext,
  rawInput: RenamePipelineStageInput
): Promise<JobPipelineStageItem> {
  assertPipelineWriteRole(ctx);

  const parsed = renamePipelineStageSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AtsPipelineServiceError(
      parsed.error.issues[0]?.message ?? "Dữ liệu cập nhật vòng tuyển dụng không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const input = parsed.data;
  await assertOrgJobExists(ctx.organization.id, input.jobId);

  return await db.transaction(async (tx) => {
    const stages = await tx
      .select({
        id: jobPipelineStages.id,
        jobId: jobPipelineStages.jobId,
        name: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, input.jobId))
      .for("update");

    const target = stages.find((s) => s.id === input.stageId);
    if (!target) {
      throw new AtsPipelineServiceError(
        "Không tìm thấy vòng tuyển dụng trong vị trí này.",
        404,
        "STAGE_NOT_FOUND"
      );
    }

    if (
      target.isSystemLocked &&
      input.stageType !== undefined &&
      input.stageType !== target.stageType
    ) {
      throw new AtsPipelineServiceError(
        "Không thể thay đổi loại vòng (stageType) của vòng hệ thống đã khóa.",
        409,
        "STAGE_SYSTEM_LOCKED"
      );
    }

    if (
      !target.isSystemLocked &&
      input.stageType !== undefined &&
      !isCustomStageType(input.stageType)
    ) {
      throw new AtsPipelineServiceError(
        "Vòng tùy chỉnh chỉ có thể mang loại screening, interview hoặc offer.",
        400,
        "INVALID_CUSTOM_STAGE_TYPE"
      );
    }

    const normalizedName = input.name.toLowerCase();
    const hasDuplicate = stages.some(
      (s) => s.id !== target.id && s.name.trim().toLowerCase() === normalizedName
    );
    if (hasDuplicate) {
      throw new AtsPipelineServiceError(
        "Tên vòng tuyển dụng bị trùng với một vòng khác trong cùng vị trí.",
        409,
        "STAGE_NAME_DUPLICATE"
      );
    }

    const nextStageType = input.stageType ?? target.stageType;
    const [updated] = await tx
      .update(jobPipelineStages)
      .set({
        name: input.name,
        stageType: nextStageType,
      })
      .where(eq(jobPipelineStages.id, target.id))
      .returning();

    if (!updated) {
      throw new AtsPipelineServiceError(
        "Không thể cập nhật vòng tuyển dụng.",
        500,
        "STAGE_UPDATE_FAILED"
      );
    }

    const [countRow] = await tx
      .select({ total: count() })
      .from(applications)
      .where(
        and(
          eq(applications.jobId, input.jobId),
          eq(applications.currentStageId, target.id)
        )
      );

    return {
      id: updated.id,
      jobId: updated.jobId,
      name: updated.name,
      stageType: updated.stageType,
      sortOrder: updated.sortOrder,
      isSystemLocked: updated.isSystemLocked,
      applicantCount: Number(countRow?.total ?? 0),
    };
  });
}

/**
 * Reorders all pipeline stages of a job atomically.
 * Preserves system invariants: `applied` remains first, and terminal system stages
 * (`hired`, `rejected`, `withdrawn`) remain after all active non-terminal stages.
 */
export async function reorderPipelineStages(
  ctx: OrgAccessContext,
  rawInput: ReorderPipelineStagesInput
): Promise<JobPipelineStageItem[]> {
  assertPipelineWriteRole(ctx);

  const parsed = reorderPipelineStagesSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AtsPipelineServiceError(
      parsed.error.issues[0]?.message ?? "Danh sách thứ tự vòng tuyển dụng không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const input = parsed.data;
  await assertOrgJobExists(ctx.organization.id, input.jobId);

  const uniqueInputIds = new Set(input.orderedStageIds);
  if (uniqueInputIds.size !== input.orderedStageIds.length) {
    throw new AtsPipelineServiceError(
      "Danh sách sắp xếp chứa mã vòng tuyển dụng bị trùng lặp.",
      400,
      "DUPLICATE_STAGE_IDS"
    );
  }

  return await db.transaction(async (tx) => {
    const existing = await tx
      .select({
        id: jobPipelineStages.id,
        jobId: jobPipelineStages.jobId,
        name: jobPipelineStages.name,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, input.jobId))
      .for("update");

    if (existing.length !== input.orderedStageIds.length) {
      throw new AtsPipelineServiceError(
        "Danh sách sắp xếp phải bao gồm đầy đủ toàn bộ các vòng của vị trí.",
        400,
        "INCOMPLETE_STAGE_LIST"
      );
    }

    const byId = new Map(existing.map((stage) => [stage.id, stage]));
    const orderedStages: typeof existing = [];
    for (const id of input.orderedStageIds) {
      const stage = byId.get(id);
      if (!stage) {
        throw new AtsPipelineServiceError(
          "Danh sách sắp xếp chứa vòng không thuộc tin tuyển dụng này.",
          400,
          "STAGE_NOT_FOUND"
        );
      }
      orderedStages.push(stage);
    }

    const firstStage = orderedStages[0];
    const hasApplied = existing.some((s) => s.stageType === "applied");
    if (hasApplied && firstStage?.stageType !== "applied") {
      throw new AtsPipelineServiceError(
        "Vòng Ứng tuyển (applied) phải luôn đứng đầu tiên trong pipeline.",
        409,
        "INVALID_STAGE_ORDER"
      );
    }

    let seenTerminal = false;
    for (const stage of orderedStages) {
      const isTerminal = TERMINAL_PIPELINE_STAGE_TYPES.includes(stage.stageType);
      if (isTerminal) {
        seenTerminal = true;
      } else if (seenTerminal) {
        throw new AtsPipelineServiceError(
          "Không thể đặt vòng đang xử lý sau các vòng kết thúc (Đã tuyển / Từ chối / Rút đơn).",
          409,
          "INVALID_STAGE_ORDER"
        );
      }
    }

    for (let idx = 0; idx < orderedStages.length; idx++) {
      const stage = orderedStages[idx];
      if (!stage) {
        continue;
      }
      await tx
        .update(jobPipelineStages)
        .set({ sortOrder: idx })
        .where(eq(jobPipelineStages.id, stage.id));
    }

    const countRows = await tx
      .select({
        stageId: applications.currentStageId,
        total: count(),
      })
      .from(applications)
      .where(eq(applications.jobId, input.jobId))
      .groupBy(applications.currentStageId);

    const countByStageId = new Map<string, number>();
    for (const row of countRows) {
      if (row.stageId) {
        countByStageId.set(row.stageId, Number(row.total));
      }
    }

    return orderedStages.map((stage, idx) => ({
      ...stage,
      sortOrder: idx,
      applicantCount: countByStageId.get(stage.id) ?? 0,
    }));
  });
}

/**
 * Deletes a custom (non-system-locked) pipeline stage.
 * Blocks deleting system-locked stages (`409 STAGE_SYSTEM_LOCKED`) and stages that still
 * have applications referencing them (`409 STAGE_IN_USE`).
 */
export async function deleteCustomPipelineStage(
  ctx: OrgAccessContext,
  rawInput: DeleteCustomPipelineStageInput
): Promise<{ deletedStageId: string; jobId: string }> {
  assertPipelineWriteRole(ctx);

  const parsed = deleteCustomPipelineStageSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AtsPipelineServiceError(
      parsed.error.issues[0]?.message ?? "Dữ liệu xóa vòng tuyển dụng không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const input = parsed.data;
  await assertOrgJobExists(ctx.organization.id, input.jobId);

  return await db.transaction(async (tx) => {
    const stages = await tx
      .select({
        id: jobPipelineStages.id,
        stageType: jobPipelineStages.stageType,
        sortOrder: jobPipelineStages.sortOrder,
        isSystemLocked: jobPipelineStages.isSystemLocked,
      })
      .from(jobPipelineStages)
      .where(eq(jobPipelineStages.jobId, input.jobId))
      .orderBy(asc(jobPipelineStages.sortOrder), asc(jobPipelineStages.id))
      .for("update");

    const target = stages.find((s) => s.id === input.stageId);
    if (!target) {
      throw new AtsPipelineServiceError(
        "Không tìm thấy vòng tuyển dụng để xóa.",
        404,
        "STAGE_NOT_FOUND"
      );
    }

    if (target.isSystemLocked) {
      throw new AtsPipelineServiceError(
        "Không thể xóa vòng tuyển dụng hệ thống đã khóa.",
        409,
        "STAGE_SYSTEM_LOCKED"
      );
    }

    const [usageRow] = await tx
      .select({ total: count() })
      .from(applications)
      .where(
        and(
          eq(applications.jobId, input.jobId),
          eq(applications.currentStageId, target.id)
        )
      );

    const activeAppsInStage = Number(usageRow?.total ?? 0);
    if (activeAppsInStage > 0) {
      throw new AtsPipelineServiceError(
        "Không thể xóa vòng tuyển dụng đang có hồ sơ ứng viên. Hãy chuyển toàn bộ ứng viên sang vòng khác trước.",
        409,
        "STAGE_IN_USE",
        { applicantCount: activeAppsInStage }
      );
    }

    await tx.delete(jobPipelineStages).where(eq(jobPipelineStages.id, target.id));

    const remaining = stages.filter((s) => s.id !== target.id);
    for (let idx = 0; idx < remaining.length; idx++) {
      const stage = remaining[idx];
      if (!stage) {
        continue;
      }
      await tx
        .update(jobPipelineStages)
        .set({ sortOrder: idx })
        .where(eq(jobPipelineStages.id, stage.id));
    }

    return {
      deletedStageId: target.id,
      jobId: input.jobId,
    };
  });
}

/**
 * Lists assigned collaborators (`job_collaborators`) for a job.
 * Callers must authorize via `requireJobAccess(orgSlug, jobId)`.
 */
export async function listJobCollaborators(
  ctx: JobAccessContext
): Promise<JobCollaboratorItem[]> {
  const rows = await db
    .select({
      jobId: jobCollaborators.jobId,
      userId: jobCollaborators.userId,
      role: jobCollaborators.role,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      orgRole: members.role,
      workEmail: members.workEmail,
    })
    .from(jobCollaborators)
    .innerJoin(users, eq(jobCollaborators.userId, users.id))
    .leftJoin(
      members,
      and(
        eq(members.userId, jobCollaborators.userId),
        eq(members.organizationId, ctx.organization.id)
      )
    )
    .where(eq(jobCollaborators.jobId, ctx.job.id))
    .orderBy(asc(users.name));

  return rows;
}

/**
 * Lists active organization members who can be assigned as collaborators on jobs
 * in `ctx.organization.id`.
 */
export async function listAssignableOrgMembers(
  ctx: OrgAccessContext
): Promise<AssignableOrgMemberItem[]> {
  const rows = await db
    .select({
      userId: members.userId,
      memberId: members.id,
      orgRole: members.role,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      workEmail: members.workEmail,
    })
    .from(members)
    .innerJoin(users, eq(members.userId, users.id))
    .where(
      and(
        eq(members.organizationId, ctx.organization.id),
        isNull(users.deletedAt),
        isNull(users.bannedAt)
      )
    )
    .orderBy(asc(users.name));

  return rows;
}

/**
 * Assigns or updates a job collaborator role (`hiring_manager` | `interviewer` | `lead_recruiter`).
 * Strictly requires `owner | company_admin | recruiter` and verifies `target userId` is an active
 * member of the SAME `ctx.organization.id`.
 */
export async function upsertJobCollaborator(
  ctx: OrgAccessContext,
  rawInput: UpsertJobCollaboratorInput
): Promise<JobCollaboratorItem> {
  assertPipelineWriteRole(ctx);

  const parsed = upsertJobCollaboratorSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AtsPipelineServiceError(
      parsed.error.issues[0]?.message ?? "Dữ liệu gán cộng tác viên không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const input = parsed.data;
  await assertOrgJobExists(ctx.organization.id, input.jobId);

  const [orgMember] = await db
    .select({
      userId: members.userId,
      orgRole: members.role,
      workEmail: members.workEmail,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
    })
    .from(members)
    .innerJoin(users, eq(members.userId, users.id))
    .where(
      and(
        eq(members.organizationId, ctx.organization.id),
        eq(members.userId, input.userId),
        isNull(users.deletedAt),
        isNull(users.bannedAt)
      )
    )
    .limit(1);

  if (!orgMember) {
    throw new AtsPipelineServiceError(
      "Thành viên được chọn không thuộc doanh nghiệp này hoặc tài khoản không hoạt động.",
      404,
      "ORG_MEMBER_NOT_FOUND"
    );
  }

  await db
    .insert(jobCollaborators)
    .values({
      jobId: input.jobId,
      userId: input.userId,
      role: input.role,
    })
    .onConflictDoUpdate({
      target: [jobCollaborators.jobId, jobCollaborators.userId],
      set: {
        role: input.role,
      },
    });

  return {
    jobId: input.jobId,
    userId: input.userId,
    role: input.role,
    name: orgMember.name,
    email: orgMember.email,
    avatarUrl: orgMember.avatarUrl,
    orgRole: orgMember.orgRole,
    workEmail: orgMember.workEmail,
  };
}

/**
 * Removes a collaborator assignment from a job.
 * Strictly requires `owner | company_admin | recruiter`.
 */
export async function removeJobCollaborator(
  ctx: OrgAccessContext,
  rawInput: RemoveJobCollaboratorInput
): Promise<{ jobId: string; userId: string }> {
  assertPipelineWriteRole(ctx);

  const parsed = removeJobCollaboratorSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AtsPipelineServiceError(
      parsed.error.issues[0]?.message ?? "Dữ liệu gỡ cộng tác viên không hợp lệ.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const input = parsed.data;
  await assertOrgJobExists(ctx.organization.id, input.jobId);

  const deleted = await db
    .delete(jobCollaborators)
    .where(
      and(
        eq(jobCollaborators.jobId, input.jobId),
        eq(jobCollaborators.userId, input.userId)
      )
    )
    .returning({ userId: jobCollaborators.userId });

  if (deleted.length === 0) {
    throw new AtsPipelineServiceError(
      "Không tìm thấy cộng tác viên trên tin tuyển dụng này.",
      404,
      "COLLABORATOR_NOT_FOUND"
    );
  }

  return {
    jobId: input.jobId,
    userId: input.userId,
  };
}
