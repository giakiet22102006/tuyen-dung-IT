import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "@/db/schema";
import { getServerEnv } from "@/lib/env";

type DbInstance = PostgresJsDatabase<typeof schema>;

interface GlobalDbState {
  pgClient?: Sql;
  drizzleDb?: DbInstance;
}

const globalForDb = globalThis as typeof globalThis & {
  __vnItjobsDb?: GlobalDbState;
};

function createDbState(): Required<GlobalDbState> {
  const env = getServerEnv();
  const isProd = env.NODE_ENV === "production";

  // prepare: false is mandatory for Supavisor Transaction Pooler (port 6543)
  const pgClient = postgres(env.DATABASE_URL, {
    prepare: false,
    max: env.DATABASE_POOL_MAX ?? (isProd ? 5 : 10),
    idle_timeout: 20,
    connect_timeout: 10,
  });

  const drizzleDb = drizzle(pgClient, { schema });
  return { pgClient, drizzleDb };
}

function getDbState(): Required<GlobalDbState> {
  if (!globalForDb.__vnItjobsDb?.drizzleDb || !globalForDb.__vnItjobsDb?.pgClient) {
    globalForDb.__vnItjobsDb = createDbState();
  }
  return globalForDb.__vnItjobsDb as Required<GlobalDbState>;
}

export const db: DbInstance = getDbState().drizzleDb;

export async function closeDb(): Promise<void> {
  const state = globalForDb.__vnItjobsDb;
  if (!state?.pgClient) {
    return;
  }
  await state.pgClient.end({ timeout: 5 });
  globalForDb.__vnItjobsDb = undefined;
}

export { schema };
