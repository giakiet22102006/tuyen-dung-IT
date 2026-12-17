import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  applicationMessages,
  applications,
  jobCollaborators,
  jobs,
  users,
} from "@/db/schema";
import {
  AtsMessageServiceError,
  computeChatReadOnlyState,
  type ApplicationMessageDto,
  type ApplicationMessagesThreadResult,
} from "@/features/ats/messages/schemas";
import { ForbiddenError, type OrgAccessContext } from "@/features/auth/guards";

const uuidSchema = z.string().uuid();

export async function assertWorkspaceMessageJobAccess(
  ctx: OrgAccessContext,
  jobId: string
): Promise<void> {
  if (ctx.member.role !== "hiring_manager") {
    return;
  }

  const [collaborator] = await db
    .select({ role: jobCollaborators.role })
    .from(jobCollaborators)
    .where(
      and(
        eq(jobCollaborators.jobId, jobId),
        eq(jobCollaborators.userId, ctx.session.user.id)
      )
    )
    .limit(1);

  if (!collaborator) {
    throw new ForbiddenError("Hiring managers can only access jobs assigned to them");
  }
}

async function fetchApplicationMessages(
  applicationId: string
): Promise<ApplicationMessageDto[]> {
  const rows = await db
    .select({
      id: applicationMessages.id,
      applicationId: applicationMessages.applicationId,
      senderUserId: applicationMessages.senderUserId,
      senderName: users.name,
      senderSide: applicationMessages.senderSide,
      bodyPlain: applicationMessages.bodyPlain,
      readAt: applicationMessages.readAt,
      createdAt: applicationMessages.createdAt,
    })
    .from(applicationMessages)
    .innerJoin(users, eq(applicationMessages.senderUserId, users.id))
    .where(eq(applicationMessages.applicationId, applicationId))
    .orderBy(asc(applicationMessages.createdAt), asc(applicationMessages.id));

  return rows.map((row) => ({
    id: row.id,
    applicationId: row.applicationId,
    senderUserId: row.senderUserId,
    senderName: row.senderName,
    senderSide: row.senderSide,
    bodyPlain: row.bodyPlain,
    readAt: row.readAt,
    createdAt: row.createdAt,
  }));
}

/**
 * Loads the 1-1 chat thread for the candidate who owns the application.
 */
export async function listCandidateApplicationMessages(
  userId: string,
  applicationId: string,
  now: Date = new Date()
): Promise<ApplicationMessagesThreadResult> {
  if (!uuidSchema.safeParse(applicationId).success) {
    throw new AtsMessageServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [app] = await db
    .select({
      id: applications.id,
      closedAt: applications.closedAt,
    })
    .from(applications)
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.candidateUserId, userId)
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

  const messages = await fetchApplicationMessages(app.id);
  const unreadCount = messages.filter(
    (msg) => msg.senderSide === "employer" && msg.readAt === null
  ).length;
  const readOnlyState = computeChatReadOnlyState({
    closedAt: app.closedAt,
    now,
    viewerOrgRole: null,
  });

  return {
    applicationId: app.id,
    messages,
    unreadCount,
    ...readOnlyState,
  };
}

/**
 * Loads the 1-1 chat thread for a workspace member with verified job access.
 * Hiring managers receive `isReadOnly: true, readOnlyReason: "hiring_manager_readonly"`
 * (or `"archived_14d"` if the 14-day post-close window has elapsed).
 */
export async function listWorkspaceApplicationMessages(
  ctx: OrgAccessContext,
  applicationId: string,
  now: Date = new Date()
): Promise<ApplicationMessagesThreadResult> {
  if (!uuidSchema.safeParse(applicationId).success) {
    throw new AtsMessageServiceError("Mã đơn ứng tuyển không hợp lệ.", 400, "VALIDATION_ERROR");
  }

  const [app] = await db
    .select({
      id: applications.id,
      jobId: applications.jobId,
      closedAt: applications.closedAt,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.organizationId, ctx.organization.id),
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

  await assertWorkspaceMessageJobAccess(ctx, app.jobId);

  const messages = await fetchApplicationMessages(app.id);
  const unreadCount = messages.filter(
    (msg) => msg.senderSide === "candidate" && msg.readAt === null
  ).length;
  const readOnlyState = computeChatReadOnlyState({
    closedAt: app.closedAt,
    now,
    viewerOrgRole: ctx.member.role,
  });

  return {
    applicationId: app.id,
    messages,
    unreadCount,
    ...readOnlyState,
  };
}
