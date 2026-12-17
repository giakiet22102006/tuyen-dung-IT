import { type NextRequest, NextResponse } from "next/server";
import { PDF_INLINE_CSP_HEADER } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { getPrivateObject, verifyLocalSignedToken } from "@/lib/storage";

export const dynamic = "force-dynamic";

const PRIVATE_SECURITY_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": PDF_INLINE_CSP_HEADER,
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
} as const;

/**
 * Streams a private CV object in local/Docker/CI mode after verifying its HMAC-SHA256 signed token.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const key = request.nextUrl.searchParams.get("key") ?? "";
  const expires = request.nextUrl.searchParams.get("expires") ?? "";
  const sig = request.nextUrl.searchParams.get("sig") ?? "";

  if (!verifyLocalSignedToken(key, expires, sig)) {
    return NextResponse.json(
      { error: "Liên kết tải tệp không hợp lệ hoặc đã hết hạn.", code: "INVALID_SIGNED_URL" },
      { status: 403, headers: PRIVATE_SECURITY_HEADERS }
    );
  }

  try {
    const bytes = await getPrivateObject(key);
    if (!bytes) {
      return NextResponse.json(
        { error: "Không tìm thấy tệp CV được yêu cầu.", code: "FILE_NOT_FOUND" },
        { status: 404, headers: PRIVATE_SECURITY_HEADERS }
      );
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        ...PRIVATE_SECURITY_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": 'inline; filename="cv.pdf"',
      },
    });
  } catch (error) {
    logger.error({ err: error }, "GET /api/storage/signed failed");
    return NextResponse.json(
      { error: "Không thể đọc tệp từ bộ lưu trữ riêng tư.", code: "INTERNAL_ERROR" },
      { status: 500, headers: PRIVATE_SECURITY_HEADERS }
    );
  }
}
