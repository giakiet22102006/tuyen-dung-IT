import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { applications } from "@/db/schema";
import { markApplicationViewed } from "@/features/ats/applicants/service";
import {
  AuthGuardError,
  requireJobAccess,
  requireOrgMember,
} from "@/features/auth/guards";
import { PDF_INLINE_CSP_HEADER } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { getPrivateObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

function buildInlineContentDisposition(filename: string): string {
  const cleaned = filename.replace(/[\r\n"/\\]/g, "_").trim() || "cv-snapshot.pdf";
  const asciiFallback =
    cleaned.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "cv-snapshot.pdf";
  const encodedUtf8 = encodeURIComponent(cleaned);
  return `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

/**
 * Workspace-scoped, IDOR-safe endpoint for viewing an immutable application CV snapshot.
 * - Enforces URL-scoped `requireOrgMember` + `requireJobAccess(orgSlug, app.jobId)`
 *   (`hiring_manager` receives 403 on unassigned jobs or cross-org IDs).
 * - Idempotently marks `first_viewed_at` when NULL before returning the PDF.
 * - Strictly returns `Cache-Control: private, no-store`, inline PDF CSP (`PDF_INLINE_CSP_HEADER`),
 *   `X-Frame-Options: SAMEORIGIN`, and `X-Content-Type-Options: nosniff`.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ orgSlug: string; applicationId: string }> }
): Promise<NextResponse> {
  try {
    const { orgSlug, applicationId } = await context.params;
    const orgCtx = await requireOrgMember(orgSlug, undefined, {
      headers: request.headers,
    });

    if (!uuidSchema.safeParse(applicationId).success) {
      return NextResponse.json({ error: "Invalid application ID" }, { status: 400 });
    }

    const [app] = await db
      .select({
        id: applications.id,
        jobId: applications.jobId,
        organizationId: applications.organizationId,
        firstViewedAt: applications.firstViewedAt,
        cvSnapshotStorageKey: applications.cvSnapshotStorageKey,
        cvSnapshotFilename: applications.cvSnapshotFilename,
        cvPurgedAt: applications.cvPurgedAt,
      })
      .from(applications)
      .where(eq(applications.id, applicationId))
      .limit(1);

    if (!app) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 });
    }

    if (app.organizationId !== orgCtx.organization.id) {
      return NextResponse.json(
        { error: "Application does not belong to this organization workspace" },
        { status: 403 }
      );
    }

    const jobCtx = await requireJobAccess(orgSlug, app.jobId, {
      headers: request.headers,
    });

    if (!app.cvSnapshotStorageKey || app.cvPurgedAt !== null) {
      return NextResponse.json(
        { error: "Application CV snapshot not found or has been purged" },
        { status: 404 }
      );
    }

    const fileBuffer = await getPrivateObject(app.cvSnapshotStorageKey);
    if (!fileBuffer) {
      return NextResponse.json(
        { error: "Application CV snapshot file not found" },
        { status: 404 }
      );
    }

    if (app.firstViewedAt === null) {
      await markApplicationViewed(jobCtx, app.id);
    }

    const filename = app.cvSnapshotFilename ?? `application-${app.id}.pdf`;

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": buildInlineContentDisposition(filename),
        "Content-Length": String(fileBuffer.byteLength),
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": PDF_INLINE_CSP_HEADER,
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
      },
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    logger.error({ err: error }, "Failed to serve workspace application CV snapshot");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
