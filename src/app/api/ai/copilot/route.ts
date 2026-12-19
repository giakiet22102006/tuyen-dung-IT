import { NextResponse } from "next/server";
import { copilotRequestSchema, runCareerCopilot } from "@/features/ai/copilot";
import { auth } from "@/lib/auth";
import { extractRequestConsentMeta } from "@/lib/consent-context";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";

export const maxDuration = 45;

async function resolveCopilotRateLimitKey(reqHeaders: Headers): Promise<string> {
  try {
    const session = await auth.api.getSession({ headers: reqHeaders });
    if (session?.user?.id) {
      return `ai-copilot:user:${session.user.id}`;
    }
  } catch {
    // Public endpoint: fall back cleanly to hashed IP when unauthenticated
  }

  const meta = extractRequestConsentMeta(reqHeaders);
  return `ai-copilot:ip:${meta.ipHash ?? "anonymous"}`;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rateKey = await resolveCopilotRateLimitKey(request.headers);
    const rate = await checkRateLimit("ai_copilot", rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Bạn đã gửi quá nhiều câu hỏi tới Trợ lý AI trong giờ qua. Vui lòng thử lại sau.",
          code: "AI_COPILOT_RATE_LIMITED",
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "private, no-store",
            "Retry-After": String(Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000))),
          },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: "Nội dung yêu cầu JSON không hợp lệ.",
          code: "INVALID_JSON",
        },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const parsed = copilotRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? "Dữ liệu câu hỏi không hợp lệ.",
          code: "VALIDATION_ERROR",
        },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const data = await runCareerCopilot(parsed.data);

    return NextResponse.json(
      { ok: true, data },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    logger.error({ err: error }, "POST /api/ai/copilot failed");
    return NextResponse.json(
      {
        ok: false,
        error: "Không thể kết nối Trợ lý nghề nghiệp AI lúc này. Vui lòng thử lại sau.",
        code: "INTERNAL_ERROR",
      },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
