import { NextResponse } from "next/server";
import postgres from "postgres";
import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getRedisMode } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getServerEnv();
  const redis = getRedisMode();

  // Short-lived readiness connection (prepare: false for Supavisor Transaction Pooler compatibility)
  const sql = postgres(env.DATABASE_URL, {
    max: 1,
    connect_timeout: 3,
    prepare: false,
  });

  try {
    await sql`SELECT 1`;
    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        redis,
      },
      { status: 200 }
    );
  } catch (err) {
    logger.warn({ err }, "Readiness check failed: database unreachable");
    return NextResponse.json(
      {
        status: "degraded",
        database: "error",
        redis,
      },
      { status: 503 }
    );
  } finally {
    await sql.end({ timeout: 2 }).catch((closeErr) => {
      logger.warn({ err: closeErr }, "Failed to close readiness DB connection cleanly");
    });
  }
}
