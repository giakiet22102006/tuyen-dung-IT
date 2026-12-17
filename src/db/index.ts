import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "@/db/schema";
import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export type DbInstance = NodePgDatabase<typeof schema>;

export const DB_IDLE_TIMEOUT_MS = 20_000;
export const DB_CONNECTION_TIMEOUT_MS = 10_000;
export const DB_STATEMENT_TIMEOUT_MS = 15_000;
export const DB_QUERY_TIMEOUT_MS = 15_000;
export const DB_CLOSE_TIMEOUT_MS = 5_000;

interface GlobalDbState {
  pgPool?: Pool;
  drizzleDb?: DbInstance;
}

const globalForDb = globalThis as typeof globalThis & {
  __vnItjobsDb?: GlobalDbState;
};

function isLocalOrInternalDbHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "[::1]" ||
    !normalized.includes(".") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal")
  );
}

/**
 * Resolves connection string and TLS settings cleanly for both local/Docker Postgres
 * and remote Supabase Supavisor Transaction Pooler (`:6543`).
 *
 * Strips `sslmode` / `uselibpqcompat` from the URL before passing to `pg` so
 * `pg-connection-string` v2.x does not overwrite our explicit `ssl` object with
 * strict `verify-full` (`SELF_SIGNED_CERT_IN_CHAIN` on Supabase pooler) or emit warnings.
 */
export function resolvePgConnectionAndSsl(rawUrl: string): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean };
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { connectionString: rawUrl, ssl: false };
  }

  const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase() ?? null;
  if (sslMode !== null) {
    parsed.searchParams.delete("sslmode");
  }
  if (parsed.searchParams.has("uselibpqcompat")) {
    parsed.searchParams.delete("uselibpqcompat");
  }

  let ssl: false | { rejectUnauthorized: boolean };
  if (sslMode === "disable") {
    ssl = false;
  } else if (sslMode === "verify-full" || sslMode === "verify-ca") {
    ssl = { rejectUnauthorized: true };
  } else if (
    sslMode === "require" ||
    sslMode === "prefer" ||
    sslMode === "allow" ||
    sslMode === "no-verify"
  ) {
    ssl = { rejectUnauthorized: false };
  } else {
    ssl = isLocalOrInternalDbHost(parsed.hostname) ? false : { rejectUnauthorized: false };
  }

  return {
    connectionString: parsed.toString(),
    ssl,
  };
}

export interface BuildPgPoolConfigInput {
  databaseUrl: string;
  isProd: boolean;
  poolMax?: number;
}

/**
 * Builds bounded `pg.Pool` configuration safe for Supavisor Transaction Pooler (`:6543`)
 * and Vercel Serverless / Fluid Compute:
 * - `node-postgres` executes unnamed extended queries sequentially per checked-out client
 *   (no extended-query pipelining across queued queries on a busy socket, preventing P0-PROD-01).
 * - Client-side `query_timeout` + server `statement_timeout` bound stalled queries well below
 *   Vercel's 300s Lambda timeout.
 */
export function buildPgPoolConfig(input: BuildPgPoolConfigInput): PoolConfig {
  const { connectionString, ssl } = resolvePgConnectionAndSsl(input.databaseUrl);

  return {
    connectionString,
    ssl,
    max: input.poolMax ?? (input.isProd ? 5 : 10),
    idleTimeoutMillis: DB_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: DB_CONNECTION_TIMEOUT_MS,
    statement_timeout: DB_STATEMENT_TIMEOUT_MS,
    query_timeout: DB_QUERY_TIMEOUT_MS,
    allowExitOnIdle: !input.isProd,
  };
}

function createDbState(): Required<GlobalDbState> {
  const env = getServerEnv();
  const isProd = env.NODE_ENV === "production";

  const pgPool = new Pool(
    buildPgPoolConfig({
      databaseUrl: env.DATABASE_URL,
      isProd,
      poolMax: env.DATABASE_POOL_MAX,
    })
  );

  // Prevent unhandled EventEmitter 'error' crashes when Supavisor drops an idle backend socket
  pgPool.on("error", (err) => {
    logger.error({ err }, "[db] Unexpected idle PostgreSQL pool client error");
  });

  const drizzleDb = drizzle(pgPool, { schema });
  return { pgPool, drizzleDb };
}

function getDbState(): Required<GlobalDbState> {
  if (!globalForDb.__vnItjobsDb?.drizzleDb || !globalForDb.__vnItjobsDb?.pgPool) {
    globalForDb.__vnItjobsDb = createDbState();
  }
  return globalForDb.__vnItjobsDb as Required<GlobalDbState>;
}

export const db: DbInstance = getDbState().drizzleDb;

export async function closeDb(timeoutMs: number = DB_CLOSE_TIMEOUT_MS): Promise<void> {
  const state = globalForDb.__vnItjobsDb;
  if (!state?.pgPool) {
    return;
  }

  const pool = state.pgPool;
  globalForDb.__vnItjobsDb = undefined;

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const endPromise = pool.end();
  // Prevent unhandled rejection if timeout settles before pool.end() rejects
  endPromise.catch(() => undefined);

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Timed out closing PostgreSQL pool after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    await Promise.race([endPromise, timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export { schema };
