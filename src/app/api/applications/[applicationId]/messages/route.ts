import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { applications, jobs, organizations } from "@/db/schema";
import {
  listCandidateApplicationMessages,
  listWorkspaceApplicationMessages,
} from "@/features/ats/messages/queries";
import { AtsMessageServiceError } from "@/features/ats/messages/schemas";
import {
  AuthGuardError,
  requireJobAccess,
  requireSession,
} from "@/features/auth/guards";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

const uuidSchema = z.string().uuid();

/**
 * Private polling/bootstrap endpoint for 1-1 application chat messages.
 * Authorizes either:
 * 1. The candidate who owns the application (`applications.candidate_user_id === session.user.id`), OR
 * 2. A workspace organization member verified through `requireJobAccess(orgSlug, jobId)`.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ applicationId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireSession({ headers: request.headers });
    const { applicationId } = await context.params;

    if (!uuidSchema.safeParse(applicationId).success) {
      return NextResponse.json(
        { error: "Mã đơn ứng tuyển không hợp lệ.", code: "INVALID_APPLICATION_ID" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const [appMeta] = await db
      .select({
        id: applications.id,
        jobId: applications.jobId,
        candidateUserId: applications.candidateUserId,
        orgSlug: organizations.slug,
      })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .innerJoin(organizations, eq(applications.organizationId, organizations.id))
      .where(
        and(
          eq(applications.id, applicationId),
          isNull(jobs.deletedAt),
          isNull(organizations.deletedAt)
        )
      )
      .limit(1);

    if (!appMeta) {
      return NextResponse.json(
        { error: "Không tìm thấy đơn ứng tuyển.", code: "APPLICATION_NOT_FOUND" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const url = new URL(request.url);
    const requestedScope = url.searchParams.get("scope");

    const thread =
      appMeta.candidateUserId === session.user.id && requestedScope !== "workspace"
        ? await listCandidateApplicationMessages(session.user.id, appMeta.id)
        : await (async () => {
            const jobCtx = await requireJobAccess(appMeta.orgSlug, appMeta.jobId, {
              headers: request.headers,
            });
            return listWorkspaceApplicationMessages(jobCtx, appMeta.id);
          })();

    return NextResponse.json(
      {
        messages: thread.messages,
        isReadOnly: thread.isReadOnly,
        readOnlyReason: thread.readOnlyReason,
        readOnlyAt: thread.readOnlyAt,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    if (error instanceof AtsMessageServiceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    logger.error({ err: error }, "Failed to fetch application messages");
    return NextResponse.json(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
