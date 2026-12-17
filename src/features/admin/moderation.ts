import { and, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  jobs,
  members,
  notifications,
  organizations,
  type JobStatus,
  type OrgVerificationStatus,
} from "@/db/schema";

export type ModerationTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ModerationResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code?: string };

interface NotificationSpec {
  type: string;
  title: string;
  bodyPlain: string;
  actionUrl: string;
  payloadJson?: Record<string, unknown>;
}

async function notifyOrgRecipients(
  tx: ModerationTx,
  organizationId: string,
  spec: NotificationSpec,
  extraUserIds: readonly (string | null | undefined)[] = []
): Promise<void> {
  const adminMembers = await tx
    .select({ userId: members.userId })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        inArray(members.role, ["owner", "company_admin"])
      )
    );

  const recipientIds = new Set<string>();
  for (const row of adminMembers) {
    recipientIds.add(row.userId);
  }
  for (const userId of extraUserIds) {
    if (userId) {
      recipientIds.add(userId);
    }
  }

  if (recipientIds.size === 0) {
    return;
  }

  // Notifications store plain text (HTML escaping happens once at template/UI layer).
  await tx.insert(notifications).values(
    Array.from(recipientIds).map((userId) => ({
      userId,
      type: spec.type,
      title: spec.title,
      bodyPlain: spec.bodyPlain,
      actionUrl: spec.actionUrl,
      payloadJson: spec.payloadJson ?? null,
    }))
  );
}

/**
 * Employer Reactivation Safety (Spec 5.1 & AGENTS.md):
 * Reactivates ONLY admin-paused jobs that are still open for hiring.
 * NEVER reactivates jobs where:
 *  1) paused_by_employer = true
 *  2) hired_count >= headcount
 *  3) deadline_at IS NOT NULL AND deadline_at <= now
 */
export async function reactivateEligibleOrgJobs(
  tx: ModerationTx,
  organizationId: string,
  now: Date = new Date()
): Promise<string[]> {
  const nowIso = now.toISOString();
  const reactivated = await tx
    .update(jobs)
    .set({
      status: "published",
      pausedByEmployer: false,
      moderationReason: null,
      publishedAt: sql`COALESCE(${jobs.publishedAt}, ${nowIso}::timestamptz)`,
      firstPublishedAt: sql`COALESCE(${jobs.firstPublishedAt}, ${nowIso}::timestamptz)`,
      updatedAt: now,
    })
    .where(
      and(
        eq(jobs.organizationId, organizationId),
        eq(jobs.status, "paused"),
        isNull(jobs.deletedAt),
        eq(jobs.pausedByEmployer, false),
        lt(jobs.hiredCount, jobs.headcount),
        or(isNull(jobs.deadlineAt), gt(jobs.deadlineAt, now))
      )
    )
    .returning({ id: jobs.id });

  return reactivated.map((row) => row.id);
}

export async function approveOrganization(params: {
  actorUserId: string;
  organizationId: string;
  note?: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    organizationId: string;
    orgSlug: string;
    verificationStatus: OrgVerificationStatus;
    reactivatedJobIds: string[];
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        verificationStatus: organizations.verificationStatus,
        bannedAt: organizations.bannedAt,
        deletedAt: organizations.deletedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, params.organizationId))
      .limit(1);

    if (!org || org.deletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy doanh nghiệp." };
    }

    if (org.bannedAt !== null || org.verificationStatus === "suspended") {
      return {
        ok: false,
        code: "ORG_SUSPENDED",
        error: "Doanh nghiệp đang bị tạm khóa. Vui lòng dùng thao tác mở khóa (Unban).",
      };
    }

    await tx
      .update(organizations)
      .set({
        verificationStatus: "verified",
        verifiedAt: now,
        verifiedByUserId: params.actorUserId,
        banReason: null,
        updatedAt: now,
      })
      .where(eq(organizations.id, org.id));

    const reactivatedJobIds = await reactivateEligibleOrgJobs(tx, org.id, now);

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: org.id,
      action: "admin.organization.approved",
      targetType: "organization",
      targetId: org.id,
      metadataJson: {
        previousStatus: org.verificationStatus,
        note: params.note ?? null,
        reactivatedJobIds,
      },
    });

    await notifyOrgRecipients(tx, org.id, {
      type: "organization_verified",
      title: "Doanh nghiệp đã được xác thực",
      bodyPlain: `Hồ sơ doanh nghiệp ${org.name} đã được quản trị viên phê duyệt và xác thực.`,
      actionUrl: `/workspace/${org.slug}/settings`,
      payloadJson: { organizationId: org.id },
    });

    return {
      ok: true,
      organizationId: org.id,
      orgSlug: org.slug,
      verificationStatus: "verified",
      reactivatedJobIds,
    };
  });
}

export async function rejectOrganization(params: {
  actorUserId: string;
  organizationId: string;
  reason: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    organizationId: string;
    orgSlug: string;
    verificationStatus: OrgVerificationStatus;
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        verificationStatus: organizations.verificationStatus,
        deletedAt: organizations.deletedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, params.organizationId))
      .limit(1);

    if (!org || org.deletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy doanh nghiệp." };
    }

    await tx
      .update(organizations)
      .set({
        verificationStatus: "rejected",
        banReason: params.reason,
        updatedAt: now,
      })
      .where(eq(organizations.id, org.id));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: org.id,
      action: "admin.organization.rejected",
      targetType: "organization",
      targetId: org.id,
      metadataJson: {
        previousStatus: org.verificationStatus,
        reason: params.reason,
      },
    });

    await notifyOrgRecipients(tx, org.id, {
      type: "organization_rejected",
      title: "Yêu cầu xác thực doanh nghiệp cần bổ sung",
      bodyPlain: `Hồ sơ doanh nghiệp ${org.name} chưa được duyệt. Lý do: ${params.reason}`,
      actionUrl: `/workspace/${org.slug}/settings`,
      payloadJson: { organizationId: org.id, reason: params.reason },
    });

    return {
      ok: true,
      organizationId: org.id,
      orgSlug: org.slug,
      verificationStatus: "rejected",
    };
  });
}

export async function suspendOrganization(params: {
  actorUserId: string;
  organizationId: string;
  reason: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    organizationId: string;
    orgSlug: string;
    verificationStatus: OrgVerificationStatus;
    pausedJobIds: string[];
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        verificationStatus: organizations.verificationStatus,
        deletedAt: organizations.deletedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, params.organizationId))
      .limit(1);

    if (!org || org.deletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy doanh nghiệp." };
    }

    await tx
      .update(organizations)
      .set({
        verificationStatus: "suspended",
        bannedAt: now,
        banReason: params.reason,
        updatedAt: now,
      })
      .where(eq(organizations.id, org.id));

    // Only pause currently published jobs (marking pausedByEmployer = false).
    // Existing employer-paused jobs keep pausedByEmployer = true so unban never reopens them.
    const pausedRows = await tx
      .update(jobs)
      .set({
        status: "paused",
        pausedByEmployer: false,
        moderationReason: params.reason,
        updatedAt: now,
      })
      .where(
        and(eq(jobs.organizationId, org.id), eq(jobs.status, "published"), isNull(jobs.deletedAt))
      )
      .returning({ id: jobs.id });

    const pausedJobIds = pausedRows.map((row) => row.id);

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: org.id,
      action: "admin.organization.suspended",
      targetType: "organization",
      targetId: org.id,
      metadataJson: {
        previousStatus: org.verificationStatus,
        reason: params.reason,
        pausedJobIds,
      },
    });

    await notifyOrgRecipients(tx, org.id, {
      type: "organization_suspended",
      title: "Doanh nghiệp đã bị tạm khóa",
      bodyPlain: `Workspace ${org.name} đã bị tạm khóa. Lý do: ${params.reason}`,
      actionUrl: `/workspace/${org.slug}/settings`,
      payloadJson: { organizationId: org.id, reason: params.reason, pausedJobIds },
    });

    return {
      ok: true,
      organizationId: org.id,
      orgSlug: org.slug,
      verificationStatus: "suspended",
      pausedJobIds,
    };
  });
}

export async function unbanOrganization(params: {
  actorUserId: string;
  organizationId: string;
  note?: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    organizationId: string;
    orgSlug: string;
    verificationStatus: OrgVerificationStatus;
    reactivatedJobIds: string[];
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        verificationStatus: organizations.verificationStatus,
        verifiedAt: organizations.verifiedAt,
        verifiedByUserId: organizations.verifiedByUserId,
        deletedAt: organizations.deletedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, params.organizationId))
      .limit(1);

    if (!org || org.deletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy doanh nghiệp." };
    }

    const restoredStatus: OrgVerificationStatus =
      org.verifiedAt !== null || org.verifiedByUserId !== null ? "verified" : "pending";

    await tx
      .update(organizations)
      .set({
        verificationStatus: restoredStatus,
        bannedAt: null,
        banReason: null,
        updatedAt: now,
      })
      .where(eq(organizations.id, org.id));

    const reactivatedJobIds = await reactivateEligibleOrgJobs(tx, org.id, now);

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: org.id,
      action: "admin.organization.unbanned",
      targetType: "organization",
      targetId: org.id,
      metadataJson: {
        previousStatus: org.verificationStatus,
        restoredStatus,
        note: params.note ?? null,
        reactivatedJobIds,
      },
    });

    await notifyOrgRecipients(tx, org.id, {
      type: "organization_unbanned",
      title: "Doanh nghiệp đã được mở khóa",
      bodyPlain: `Workspace ${org.name} đã được quản trị viên mở khóa (${reactivatedJobIds.length} tin đủ điều kiện được mở lại).`,
      actionUrl: `/workspace/${org.slug}/jobs`,
      payloadJson: { organizationId: org.id, reactivatedJobIds },
    });

    return {
      ok: true,
      organizationId: org.id,
      orgSlug: org.slug,
      verificationStatus: restoredStatus,
      reactivatedJobIds,
    };
  });
}

function checkJobReactivationEligibility(
  job: {
    pausedByEmployer: boolean;
    hiredCount: number;
    headcount: number;
    deadlineAt: Date | null;
  },
  now: Date
): { ok: true } | { ok: false; code: string; error: string } {
  if (job.pausedByEmployer) {
    return {
      ok: false,
      code: "PAUSED_BY_EMPLOYER",
      error: "Không thể kích hoạt lại tin đã bị nhà tuyển dụng chủ động tạm dừng.",
    };
  }
  if (job.hiredCount >= job.headcount) {
    return {
      ok: false,
      code: "HEADCOUNT_FILLED",
      error: "Không thể kích hoạt lại tin đã tuyển đủ số lượng (hired_count >= headcount).",
    };
  }
  if (job.deadlineAt !== null && job.deadlineAt <= now) {
    return {
      ok: false,
      code: "DEADLINE_EXPIRED",
      error: "Không thể kích hoạt lại tin đã quá hạn nộp hồ sơ.",
    };
  }
  return { ok: true };
}

export async function approveJobModeration(params: {
  actorUserId: string;
  jobId: string;
  note?: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    jobId: string;
    jobSlug: string;
    organizationId: string;
    orgSlug: string;
    status: JobStatus;
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: jobs.id,
        title: jobs.title,
        slug: jobs.slug,
        status: jobs.status,
        organizationId: jobs.organizationId,
        createdByUserId: jobs.createdByUserId,
        pausedByEmployer: jobs.pausedByEmployer,
        headcount: jobs.headcount,
        hiredCount: jobs.hiredCount,
        firstPublishedAt: jobs.firstPublishedAt,
        deadlineAt: jobs.deadlineAt,
        deletedAt: jobs.deletedAt,
        orgSlug: organizations.slug,
        orgVerificationStatus: organizations.verificationStatus,
        orgBannedAt: organizations.bannedAt,
        orgDeletedAt: organizations.deletedAt,
      })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(eq(jobs.id, params.jobId))
      .limit(1);

    if (!row || row.deletedAt !== null || row.orgDeletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy tin tuyển dụng." };
    }

    if (row.orgBannedAt !== null || row.orgVerificationStatus === "suspended") {
      return {
        ok: false,
        code: "ORG_SUSPENDED",
        error: "Không thể duyệt tin thuộc doanh nghiệp đang bị tạm khóa.",
      };
    }

    const eligibility = checkJobReactivationEligibility(row, now);
    if (!eligibility.ok) {
      return eligibility;
    }

    await tx
      .update(jobs)
      .set({
        status: "published",
        pausedByEmployer: false,
        moderationReason: params.note ?? null,
        publishedAt: now,
        firstPublishedAt: row.firstPublishedAt ?? now,
        updatedAt: now,
      })
      .where(eq(jobs.id, row.id));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: row.organizationId,
      action: "admin.job.approved",
      targetType: "job",
      targetId: row.id,
      metadataJson: {
        previousStatus: row.status,
        note: params.note ?? null,
      },
    });

    await notifyOrgRecipients(
      tx,
      row.organizationId,
      {
        type: "job_moderation_approved",
        title: "Tin tuyển dụng đã được duyệt",
        bodyPlain: `Tin tuyển dụng "${row.title}" đã được quản trị viên phê duyệt và xuất bản.`,
        actionUrl: `/workspace/${row.orgSlug}/jobs`,
        payloadJson: { jobId: row.id, jobSlug: row.slug },
      },
      [row.createdByUserId]
    );

    return {
      ok: true,
      jobId: row.id,
      jobSlug: row.slug,
      organizationId: row.organizationId,
      orgSlug: row.orgSlug,
      status: "published",
    };
  });
}

export async function rejectJobModeration(params: {
  actorUserId: string;
  jobId: string;
  reason: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    jobId: string;
    jobSlug: string;
    organizationId: string;
    orgSlug: string;
    status: JobStatus;
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: jobs.id,
        title: jobs.title,
        slug: jobs.slug,
        status: jobs.status,
        organizationId: jobs.organizationId,
        createdByUserId: jobs.createdByUserId,
        deletedAt: jobs.deletedAt,
        orgSlug: organizations.slug,
        orgDeletedAt: organizations.deletedAt,
      })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(eq(jobs.id, params.jobId))
      .limit(1);

    if (!row || row.deletedAt !== null || row.orgDeletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy tin tuyển dụng." };
    }

    await tx
      .update(jobs)
      .set({
        status: "rejected_moderation",
        pausedByEmployer: false,
        moderationReason: params.reason,
        updatedAt: now,
      })
      .where(eq(jobs.id, row.id));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: row.organizationId,
      action: "admin.job.rejected",
      targetType: "job",
      targetId: row.id,
      metadataJson: {
        previousStatus: row.status,
        reason: params.reason,
      },
    });

    await notifyOrgRecipients(
      tx,
      row.organizationId,
      {
        type: "job_moderation_rejected",
        title: "Tin tuyển dụng bị từ chối kiểm duyệt",
        bodyPlain: `Tin tuyển dụng "${row.title}" chưa được phê duyệt. Lý do: ${params.reason}`,
        actionUrl: `/workspace/${row.orgSlug}/jobs`,
        payloadJson: { jobId: row.id, reason: params.reason },
      },
      [row.createdByUserId]
    );

    return {
      ok: true,
      jobId: row.id,
      jobSlug: row.slug,
      organizationId: row.organizationId,
      orgSlug: row.orgSlug,
      status: "rejected_moderation",
    };
  });
}

export async function adminHideJob(params: {
  actorUserId: string;
  jobId: string;
  reason: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    jobId: string;
    jobSlug: string;
    organizationId: string;
    orgSlug: string;
    status: JobStatus;
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: jobs.id,
        title: jobs.title,
        slug: jobs.slug,
        status: jobs.status,
        pausedByEmployer: jobs.pausedByEmployer,
        organizationId: jobs.organizationId,
        createdByUserId: jobs.createdByUserId,
        deletedAt: jobs.deletedAt,
        orgSlug: organizations.slug,
        orgDeletedAt: organizations.deletedAt,
      })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(eq(jobs.id, params.jobId))
      .limit(1);

    if (!row || row.deletedAt !== null || row.orgDeletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy tin tuyển dụng." };
    }

    if (row.status === "paused" && row.pausedByEmployer) {
      return {
        ok: false,
        code: "PAUSED_BY_EMPLOYER",
        error: "Tin tuyển dụng hiện đã được nhà tuyển dụng chủ động tạm dừng.",
      };
    }

    await tx
      .update(jobs)
      .set({
        status: "paused",
        pausedByEmployer: false,
        moderationReason: params.reason,
        updatedAt: now,
      })
      .where(eq(jobs.id, row.id));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: row.organizationId,
      action: "admin.job.hidden",
      targetType: "job",
      targetId: row.id,
      metadataJson: {
        previousStatus: row.status,
        reason: params.reason,
      },
    });

    await notifyOrgRecipients(
      tx,
      row.organizationId,
      {
        type: "job_hidden_by_admin",
        title: "Tin tuyển dụng đã bị tạm ẩn bởi quản trị viên",
        bodyPlain: `Tin tuyển dụng "${row.title}" đã bị tạm ẩn. Lý do: ${params.reason}`,
        actionUrl: `/workspace/${row.orgSlug}/jobs`,
        payloadJson: { jobId: row.id, reason: params.reason },
      },
      [row.createdByUserId]
    );

    return {
      ok: true,
      jobId: row.id,
      jobSlug: row.slug,
      organizationId: row.organizationId,
      orgSlug: row.orgSlug,
      status: "paused",
    };
  });
}

export async function adminRestoreJob(params: {
  actorUserId: string;
  jobId: string;
  note?: string;
  now?: Date;
}): Promise<
  ModerationResult<{
    jobId: string;
    jobSlug: string;
    organizationId: string;
    orgSlug: string;
    status: JobStatus;
  }>
> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: jobs.id,
        title: jobs.title,
        slug: jobs.slug,
        status: jobs.status,
        pausedByEmployer: jobs.pausedByEmployer,
        headcount: jobs.headcount,
        hiredCount: jobs.hiredCount,
        publishedAt: jobs.publishedAt,
        firstPublishedAt: jobs.firstPublishedAt,
        deadlineAt: jobs.deadlineAt,
        organizationId: jobs.organizationId,
        createdByUserId: jobs.createdByUserId,
        deletedAt: jobs.deletedAt,
        orgSlug: organizations.slug,
        orgVerificationStatus: organizations.verificationStatus,
        orgBannedAt: organizations.bannedAt,
        orgDeletedAt: organizations.deletedAt,
      })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(eq(jobs.id, params.jobId))
      .limit(1);

    if (!row || row.deletedAt !== null || row.orgDeletedAt !== null) {
      return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy tin tuyển dụng." };
    }

    if (row.orgBannedAt !== null || row.orgVerificationStatus === "suspended") {
      return {
        ok: false,
        code: "ORG_SUSPENDED",
        error: "Không thể khôi phục tin thuộc doanh nghiệp đang bị tạm khóa.",
      };
    }

    if (row.status !== "paused") {
      return {
        ok: false,
        code: "INVALID_STATUS",
        error: "Chỉ có thể khôi phục các tin đang ở trạng thái tạm ẩn (paused).",
      };
    }

    const eligibility = checkJobReactivationEligibility(row, now);
    if (!eligibility.ok) {
      return eligibility;
    }

    await tx
      .update(jobs)
      .set({
        status: "published",
        pausedByEmployer: false,
        moderationReason: null,
        publishedAt: row.publishedAt ?? now,
        firstPublishedAt: row.firstPublishedAt ?? now,
        updatedAt: now,
      })
      .where(eq(jobs.id, row.id));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      organizationId: row.organizationId,
      action: "admin.job.restored",
      targetType: "job",
      targetId: row.id,
      metadataJson: {
        previousStatus: row.status,
        note: params.note ?? null,
      },
    });

    await notifyOrgRecipients(
      tx,
      row.organizationId,
      {
        type: "job_restored_by_admin",
        title: "Tin tuyển dụng đã được khôi phục",
        bodyPlain: `Tin tuyển dụng "${row.title}" đã được quản trị viên khôi phục hiển thị.`,
        actionUrl: `/workspace/${row.orgSlug}/jobs`,
        payloadJson: { jobId: row.id, jobSlug: row.slug },
      },
      [row.createdByUserId]
    );

    return {
      ok: true,
      jobId: row.id,
      jobSlug: row.slug,
      organizationId: row.organizationId,
      orgSlug: row.orgSlug,
      status: "published",
    };
  });
}
