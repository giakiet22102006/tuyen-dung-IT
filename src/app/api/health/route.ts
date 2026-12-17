import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { logger } from "@/lib/logger";
import { getRedisMode } from "@/lib/redis";

export const dynamic = "force-dynamic";

const HEALTH_DB_TIMEOUT_MS = 3_000;
const HEALTH_CACHE_TTL_MS = 5_000;

interface CachedReadiness {
  payload: {
    status: "ok";
    database: "connected";
    redis: ReturnType<typeof getRedisMode>;
  };
  expiresAt: number;
}

let cachedReadiness: CachedReadiness | null = null;

async function probeDatabaseReadiness(): Promise<void> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const queryPromise = db.execute(sql`SELECT 1`);
  // Swallow late rejection if the timeout branch settles first
  queryPromise.catch(() => undefined);

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Database readiness probe timed out after ${HEALTH_DB_TIMEOUT_MS}ms`));
    }, HEALTH_DB_TIMEOUT_MS);
  });

  try {
    await Promise.race([queryPromise, timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export async function GET(): Promise<NextResponse> {
  const now = Date.now();
  if (cachedReadiness && cachedReadiness.expiresAt > now) {
    return NextResponse.json(cachedReadiness.payload, { status: 200 });
  }

  const redis = getRedisMode();

  try {
    await probeDatabaseReadiness();

    const payload = {
      status: "ok" as const,
      database: "connected" as const,
      redis,
    };

    cachedReadiness = {
      payload,
      expiresAt: Date.now() + HEALTH_CACHE_TTL_MS,
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    // Never cache degraded 503 responses
    cachedReadiness = null;
    logger.warn({ err }, "Readiness check failed: database unreachable");

    return NextResponse.json(
      {
        status: "degraded",
        database: "error",
        redis,
      },
      { status: 503 }
    );
  }
}
