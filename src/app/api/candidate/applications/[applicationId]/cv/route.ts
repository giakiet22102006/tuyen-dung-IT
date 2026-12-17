import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { applications } from "@/db/schema";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import { PDF_INLINE_CSP_HEADER } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { getPrivateObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function buildContentDisposition(filename: string): string {
  const cleaned = filename.replace(/[\r\n"/\\]/g, "_").trim() || "cv-snapshot.pdf";
  const asciiFallback =
    cleaned.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "cv-snapshot.pdf";
  const encodedUtf8 = encodeURIComponent(cleaned);
  return `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

/**
 * Ownership-enforced download endpoint for an immutable application CV snapshot.
 * Strictly returns Cache-Control: private, no-store and sandboxed CSP headers.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ applicationId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireSession({ headers: request.headers });
    const { applicationId } = await context.params;

    if (!uuidSchema.safeParse(applicationId).success) {
      return NextResponse.json({ error: "Invalid application ID" }, { status: 400 });
    }

    const [app] = await db
      .select({
        id: applications.id,
        cvSnapshotStorageKey: applications.cvSnapshotStorageKey,
        cvSnapshotFilename: applications.cvSnapshotFilename,
      })
      .from(applications)
      .where(
        and(
          eq(applications.id, applicationId),
          eq(applications.candidateUserId, session.user.id)
        )
      )
      .limit(1);

    if (!app || !app.cvSnapshotStorageKey) {
      return NextResponse.json({ error: "Application CV snapshot not found" }, { status: 404 });
    }

    const fileBuffer = await getPrivateObject(app.cvSnapshotStorageKey);
    if (!fileBuffer) {
      return NextResponse.json({ error: "Application CV snapshot file not found" }, { status: 404 });
    }

    const filename = app.cvSnapshotFilename ?? `application-${app.id}.pdf`;

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": buildContentDisposition(filename),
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
    logger.error({ err: error }, "Failed to serve application CV snapshot");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
