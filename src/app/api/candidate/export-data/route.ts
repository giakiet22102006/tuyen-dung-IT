import { NextResponse } from "next/server";
import { AuthGuardError, requireSession } from "@/features/auth/guards";
import {
  CandidateAccountOpsError,
  exportCandidatePersonalData,
} from "@/features/candidate/privacy/account-ops";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const PRIVATE_EXPORT_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

/**
 * GET /api/candidate/export-data
 * Exports all personal data owned by the authenticated user as a downloadable JSON file
 * under PDPL 91/2025/QH15 (zero secrets, zero internal_only events).
 */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const session = await requireSession({ headers: request.headers });
    const rateLimit = await checkRateLimit("data_export", session.user.id);
    if (!rateLimit.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
      return NextResponse.json(
        {
          error: "Bạn đã xuất dữ liệu quá nhiều lần. Vui lòng thử lại sau 1 giờ.",
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: {
            ...PRIVATE_EXPORT_HEADERS,
            "Retry-After": String(retryAfterSeconds),
          },
        }
      );
    }

    const payload = await exportCandidatePersonalData(session.user.id);
    const serialized = JSON.stringify(payload, null, 2);

    return new NextResponse(serialized, {
      status: 200,
      headers: {
        ...PRIVATE_EXPORT_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="vnitjobs-my-data.json"',
      },
    });
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode, headers: PRIVATE_EXPORT_HEADERS }
      );
    }
    if (error instanceof CandidateAccountOpsError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode, headers: PRIVATE_EXPORT_HEADERS }
      );
    }
    logger.error({ err: error }, "GET /api/candidate/export-data failed");
    return NextResponse.json(
      { error: "Không thể xuất dữ liệu cá nhân lúc này.", code: "INTERNAL_ERROR" },
      { status: 500, headers: PRIVATE_EXPORT_HEADERS }
    );
  }
}
