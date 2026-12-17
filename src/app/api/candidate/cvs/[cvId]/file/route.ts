import { type NextRequest, NextResponse } from "next/server";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import { getCandidateCvForOwner } from "@/features/candidate/cvs/service";
import { PDF_INLINE_CSP_HEADER } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { createSignedPrivateUrl, getPrivateObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

const PRIVATE_SECURITY_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": PDF_INLINE_CSP_HEADER,
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
} as const;

function buildContentDisposition(filename: string, asAttachment: boolean): string {
  const cleaned = filename.replace(/[\r\n"\\]/g, "_").trim() || "cv.pdf";
  const asciiFallback = cleaned.replace(/[^\x20-\x7e]/g, "_") || "cv.pdf";
  const disposition = asAttachment ? "attachment" : "inline";
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(cleaned)}`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ cvId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireSession({ headers: request.headers });
    const { cvId } = await context.params;

    const cv = await getCandidateCvForOwner(session.user.id, cvId);
    if (!cv) {
      return NextResponse.json(
        { error: "Không tìm thấy CV hoặc bạn không có quyền truy cập.", code: "CV_NOT_FOUND" },
        { status: 404, headers: PRIVATE_SECURITY_HEADERS }
      );
    }

    const asAttachment = request.nextUrl.searchParams.get("download") === "1";

    const signed = await createSignedPrivateUrl(cv.storageKey);
    if (signed.mode === "supabase") {
      let redirectUrl = signed.url;
      if (asAttachment) {
        const url = new URL(signed.url);
        url.searchParams.set("download", cv.originalFilename);
        redirectUrl = url.toString();
      }
      return NextResponse.redirect(redirectUrl, {
        status: 307,
        headers: PRIVATE_SECURITY_HEADERS,
      });
    }

    const bytes = await getPrivateObject(cv.storageKey);
    if (!bytes) {
      return NextResponse.json(
        { error: "Tệp CV không tồn tại trên bộ lưu trữ.", code: "FILE_NOT_FOUND" },
        { status: 404, headers: PRIVATE_SECURITY_HEADERS }
      );
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        ...PRIVATE_SECURITY_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": buildContentDisposition(cv.originalFilename, asAttachment),
      },
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode, headers: PRIVATE_SECURITY_HEADERS }
      );
    }
    logger.error({ err: error }, "GET /api/candidate/cvs/[cvId]/file failed");
    return NextResponse.json(
      { error: "Không thể tải tệp CV lúc này.", code: "INTERNAL_ERROR" },
      { status: 500, headers: PRIVATE_SECURITY_HEADERS }
    );
  }
}
