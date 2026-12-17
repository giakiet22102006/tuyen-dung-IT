// @vitest-environment node
import { Client } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import {
  buildPgPoolConfig,
  closeDb,
  DB_CONNECTION_TIMEOUT_MS,
  DB_IDLE_TIMEOUT_MS,
  DB_QUERY_TIMEOUT_MS,
  DB_STATEMENT_TIMEOUT_MS,
  resolvePgConnectionAndSsl,
} from "@/db";

afterAll(async () => {
  await closeDb();
});

describe("pg.Pool configuration for Supavisor & local Postgres (P0-PROD-01)", () => {
  it("disables SSL for loopback and internal Docker hosts by default", () => {
    const localUrls = [
      "postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2",
      "postgresql://postgres:postgres@localhost:5432/vn_itjobs_v2",
      "postgresql://postgres:postgres@[::1]:5432/vn_itjobs_v2",
      "postgresql://postgres:postgres@ci-postgres:5432/vn_itjobs_v2",
      "postgresql://postgres:postgres@host.docker.internal:5432/vn_itjobs_v2",
    ];

    for (const url of localUrls) {
      const resolved = resolvePgConnectionAndSsl(url);
      expect(resolved.ssl).toBe(false);
      expect(resolved.connectionString).toBe(url);
    }
  });

  it("enables rejectUnauthorized: false for Supabase Supavisor and strips sslmode cleanly", () => {
    const supavisorUrl =
      "postgresql://postgres.proj:secret@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require&uselibpqcompat=true";

    const config = buildPgPoolConfig({
      databaseUrl: supavisorUrl,
      isProd: true,
    });

    expect(config.ssl).toEqual({ rejectUnauthorized: false });
    expect(config.connectionString).toBe(
      "postgresql://postgres.proj:secret@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
    );

    // Verify pg.Client does not overwrite ssl with {} (verify-full) from connectionString
    const client = new Client(config);
    expect(client.ssl).toEqual({ rejectUnauthorized: false });
  });

  it("enables SSL for remote hosts without explicit sslmode and honors disable / verify-full", () => {
    const bareRemote = resolvePgConnectionAndSsl(
      "postgresql://postgres:secret@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres"
    );
    expect(bareRemote.ssl).toEqual({ rejectUnauthorized: false });

    const explicitDisable = resolvePgConnectionAndSsl(
      "postgresql://postgres:secret@db.internal.example.com:5432/app?sslmode=disable"
    );
    expect(explicitDisable.ssl).toBe(false);
    expect(explicitDisable.connectionString).toBe(
      "postgresql://postgres:secret@db.internal.example.com:5432/app"
    );

    const explicitVerifyFull = resolvePgConnectionAndSsl(
      "postgresql://postgres:secret@db.example.supabase.co:5432/postgres?sslmode=verify-full"
    );
    expect(explicitVerifyFull.ssl).toEqual({ rejectUnauthorized: true });
    expect(explicitVerifyFull.connectionString).toBe(
      "postgresql://postgres:secret@db.example.supabase.co:5432/postgres"
    );
  });

  it("applies bounded pool sizes, timeouts, and allowExitOnIdle per environment", () => {
    const prodConfig = buildPgPoolConfig({
      databaseUrl:
        "postgresql://postgres:secret@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres",
      isProd: true,
    });
    expect(prodConfig.max).toBe(5);
    expect(prodConfig.idleTimeoutMillis).toBe(DB_IDLE_TIMEOUT_MS);
    expect(prodConfig.connectionTimeoutMillis).toBe(DB_CONNECTION_TIMEOUT_MS);
    expect(prodConfig.statement_timeout).toBe(DB_STATEMENT_TIMEOUT_MS);
    expect(prodConfig.query_timeout).toBe(DB_QUERY_TIMEOUT_MS);
    expect(prodConfig.allowExitOnIdle).toBe(false);

    const devConfig = buildPgPoolConfig({
      databaseUrl: "postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2",
      isProd: false,
    });
    expect(devConfig.max).toBe(10);
    expect(devConfig.allowExitOnIdle).toBe(true);

    const customMaxConfig = buildPgPoolConfig({
      databaseUrl:
        "postgresql://postgres:secret@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres",
      isProd: true,
      poolMax: 8,
    });
    expect(customMaxConfig.max).toBe(8);
  });
});
