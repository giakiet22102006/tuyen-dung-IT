import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processInterviewRemindersAndExpiries } from "@/features/ats/scheduling/service";
import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isValidCronBearer(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

async function handleInterviewRemindersCron(request: Request): Promise<NextResponse> {
  const env = getServerEnv();
  const cronSecret = env.CRON_SECRET;

  if (!cronSecret) {
    if (env.NODE_ENV === "production") {
      logger.error(
        "Interview reminders cron invoked in production without CRON_SECRET configured"
      );
      return NextResponse.json(
        { ok: false, error: "CRON_SECRET is not configured" },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const authHeader = request.headers.get("authorization");
  if (!isValidCronBearer(authHeader, cronSecret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();

  try {
    const result = await processInterviewRemindersAndExpiries(now);

    logger.info(
      {
        expiredRoundsCount: result.expiredRoundsCount,
        expiredOffersCount: result.expiredOffersCount,
        reminders24hClaimed: result.reminders24hClaimed,
        reminders24hSent: result.reminders24hSent,
        reminders24hFailed: result.reminders24hFailed,
        reminders2hClaimed: result.reminders2hClaimed,
        reminders2hSent: result.reminders2hSent,
        reminders2hFailed: result.reminders2hFailed,
      },
      "Interview reminders cron completed"
    );

    return NextResponse.json(
      {
        ok: true,
        ranAt: now.toISOString(),
        ...result,
      },
      { status: 200 }
    );
  } catch (error) {
    logger.error({ err: error }, "Interview reminders cron failed");
    return NextResponse.json(
      { ok: false, error: "Interview reminders cron execution failed" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleInterviewRemindersCron(request);
}

export async function GET(request: Request): Promise<NextResponse> {
  return handleInterviewRemindersCron(request);
}
