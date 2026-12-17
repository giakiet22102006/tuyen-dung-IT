// @vitest-environment node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dynamic as jwksDynamic, GET as getJwks } from "@/app/.well-known/jwks.json/route";
import {
  dynamic as oidcDynamic,
  GET as getOidcConfig,
} from "@/app/.well-known/openid-configuration/route";
import { GET as getHealth } from "@/app/api/health/route";
import { closeDb, db } from "@/db";
import {
  applications,
  interviewRoundInterviewers,
  interviewRounds,
  jobCollaborators,
  jobs,
  members,
  organizations,
  users,
} from "@/db/schema";
import { getServerEnv } from "@/lib/env";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const TEST_AUTH_ROLE = `rt_test_auth_${TEST_RUN_ID}`;
const TEST_ANON_ROLE = `rt_test_anon_${TEST_RUN_ID}`;

const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];
let rawSql: ReturnType<typeof postgres>;
let privateSchemaPreExisted = false;

async function createTestUser(tag: string, overrides: Partial<typeof users.$inferInsert> = {}) {
  const [user] = await db
    .insert(users)
    .values({
      email: `rt-infra-${TEST_RUN_ID}-${tag}@vnitjobs.me`,
      name: `RT Infra ${tag}`,
      emailVerified: true,
      ...overrides,
    })
    .returning();

  if (!user) {
    throw new Error(`Failed to create user ${tag}`);
  }
  createdUserIds.push(user.id);
  return user;
}

async function createTestOrg(
  tag: string,
  overrides: Partial<typeof organizations.$inferInsert> = {}
) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `RT Infra Org ${tag}`,
      slug: `rt-infra-org-${TEST_RUN_ID}-${tag}`,
      verificationStatus: "verified",
      ...overrides,
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create org ${tag}`);
  }
  createdOrgIds.push(org.id);
  return org;
}

async function createTestJob(organizationId: string, tag: string) {
  const [job] = await db
    .insert(jobs)
    .values({
      organizationId,
      title: `Senior Engineer ${tag}`,
      slug: `rt-infra-job-${TEST_RUN_ID}-${tag}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      descriptionHtml: "<p>TypeScript & PostgreSQL</p>",
      status: "published",
    })
    .returning();

  if (!job) {
    throw new Error(`Failed to create job ${tag}`);
  }
  return job;
}

async function callCanSubscribeAsRole(
  roleName: string,
  topic: string | null,
  userId: string | null
): Promise<boolean> {
  return rawSql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL ROLE ${roleName}`);
    const rows = await tx.unsafe<{ allowed: boolean }[]>(
      "SELECT private.can_subscribe_realtime_topic($1::text, $2::uuid) AS allowed",
      [topic, userId]
    );
    return rows[0]?.allowed ?? false;
  });
}

beforeAll(async () => {
  const env = getServerEnv();
  rawSql = postgres(env.DATABASE_URL, { prepare: false, max: 2 });

  const existingPrivate = await rawSql<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.schemata WHERE schema_name = 'private'
    ) AS exists
  `;
  privateSchemaPreExisted = existingPrivate[0]?.exists ?? false;

  // Create real non-superuser, non-BYPASSRLS roles to mirror Supabase authenticated & anon roles
  await rawSql.unsafe(
    `CREATE ROLE ${TEST_AUTH_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
  );
  await rawSql.unsafe(
    `CREATE ROLE ${TEST_ANON_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
  );

  // Load and execute the private schema + SECURITY DEFINER function directly from docs/v2/supabase-realtime-rls.sql
  const rlsSqlPath = path.resolve(process.cwd(), "docs/v2/supabase-realtime-rls.sql");
  const fullRlsSql = await fs.readFile(rlsSqlPath, "utf8");
  const splitMatch = fullRlsSql.match(
    /^(?:DO \$\$|ALTER TABLE realtime\.messages ENABLE ROW LEVEL SECURITY;)/m
  );
  if (
    !splitMatch ||
    splitMatch.index === undefined ||
    !fullRlsSql.includes("ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY")
  ) {
    throw new Error("Expected realtime.messages marker in docs/v2/supabase-realtime-rls.sql");
  }

  const functionDdl = fullRlsSql
    .slice(0, splitMatch.index)
    .replaceAll("TO authenticated;", `TO ${TEST_AUTH_ROLE};`);

  await rawSql.unsafe(functionDdl);
});

afterAll(async () => {
  vi.restoreAllMocks();

  if (createdOrgIds.length > 0) {
    await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }

  if (rawSql) {
    await rawSql.unsafe(
      `REVOKE ALL ON FUNCTION private.can_subscribe_realtime_topic(text, uuid) FROM ${TEST_AUTH_ROLE}`
    );
    await rawSql.unsafe(`REVOKE ALL ON SCHEMA private FROM ${TEST_AUTH_ROLE}`);
    await rawSql.unsafe(`REVOKE ALL ON public.applications FROM ${TEST_AUTH_ROLE}`);
    await rawSql.unsafe(`REVOKE USAGE ON SCHEMA public FROM ${TEST_AUTH_ROLE}`);

    if (!privateSchemaPreExisted) {
      await rawSql.unsafe("DROP SCHEMA IF EXISTS private CASCADE");
    }

    await rawSql.unsafe(`DROP ROLE IF EXISTS ${TEST_AUTH_ROLE}`);
    await rawSql.unsafe(`DROP ROLE IF EXISTS ${TEST_ANON_ROLE}`);
    await rawSql.end({ timeout: 5 });
  }

  await closeDb();
});

describe("Track 1: OIDC Discovery, JWKS, Health Cache, Migration 0000 & Realtime RLS", () => {
  it("1. serves RFC 8414 OIDC discovery and ES256 JWKS with CDN Cache-Control headers", async () => {
    const originalAppUrl = process.env.APP_URL;
    try {
      process.env.APP_URL = "https://vnitjobs.me///";

      expect(oidcDynamic).toBe("force-dynamic");
      const oidcRes = getOidcConfig();
      expect(oidcRes.status).toBe(200);
      expect(oidcRes.headers.get("cache-control")).toBe(
        "public, s-maxage=3600, stale-while-revalidate=86400"
      );

      const oidcBody = (await oidcRes.json()) as {
        issuer: string;
        jwks_uri: string;
        id_token_signing_alg_values_supported: string[];
        subject_types_supported: string[];
        response_types_supported: string[];
      };

      expect(oidcBody).toEqual({
        issuer: "https://vnitjobs.me",
        jwks_uri: "https://vnitjobs.me/.well-known/jwks.json",
        id_token_signing_alg_values_supported: ["ES256"],
        subject_types_supported: ["public"],
        response_types_supported: ["id_token"],
      });
    } finally {
      if (originalAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = originalAppUrl;
      }
    }

    expect(jwksDynamic).toBe("force-dynamic");
    const jwksRes = await getJwks();
    expect(jwksRes.status).toBe(200);
    expect(jwksRes.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=600"
    );

    const jwksBody = (await jwksRes.json()) as { keys: Array<{ kty?: string; alg?: string }> };
    expect(Array.isArray(jwksBody.keys)).toBe(true);
    expect(jwksBody.keys.length).toBeGreaterThanOrEqual(1);
    expect(jwksBody.keys.some((key) => key.alg === "ES256" || key.kty === "EC")).toBe(true);
  });

  it("2. serves /api/health via singleton db with 5s OK cache and never caches 503", async () => {
    let fakeNow = Date.now() + 60_000;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => fakeNow);
    const executeSpy = vi.spyOn(db, "execute");

    try {
      // First call hits singleton db.execute and returns 200 OK
      const firstRes = await getHealth();
      expect(firstRes.status).toBe(200);
      const firstBody = (await firstRes.json()) as {
        status: string;
        database: string;
        redis: string;
      };
      expect(firstBody.status).toBe("ok");
      expect(firstBody.database).toBe("connected");
      expect(executeSpy).toHaveBeenCalledTimes(1);

      // Second call within 5000ms is served from in-memory cache without re-querying DB
      fakeNow += 2_000;
      const cachedRes = await getHealth();
      expect(cachedRes.status).toBe(200);
      expect(await cachedRes.json()).toEqual(firstBody);
      expect(executeSpy).toHaveBeenCalledTimes(1);

      // After 5000ms cache expires, a DB error returns 503 degraded and is NOT cached
      fakeNow += 3_500;
      executeSpy.mockRejectedValueOnce(new Error("Simulated DB outage"));

      const degradedRes = await getHealth();
      expect(degradedRes.status).toBe(503);
      const degradedBody = (await degradedRes.json()) as { status: string; database: string };
      expect(degradedBody.status).toBe("degraded");
      expect(degradedBody.database).toBe("error");
      expect(executeSpy).toHaveBeenCalledTimes(2);

      // Immediate retry (0ms later) must probe DB again and recover to 200 OK
      const recoveredRes = await getHealth();
      expect(recoveredRes.status).toBe(200);
      const recoveredBody = (await recoveredRes.json()) as { status: string; database: string };
      expect(recoveredBody.status).toBe("ok");
      expect(recoveredBody.database).toBe("connected");
      expect(executeSpy).toHaveBeenCalledTimes(3);
    } finally {
      executeSpy.mockRestore();
      nowSpy.mockRestore();
    }
  });

  it("3. dynamically resolves unaccent extension schema in migration 0000", async () => {
    const migrationPath = path.resolve(process.cwd(), "drizzle/0000_extensions_and_functions.sql");
    const migrationSql = await fs.readFile(migrationPath, "utf8");
    const statements = migrationSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await rawSql.unsafe(stmt);
    }

    const [extRow] = await rawSql<{ nspname: string }[]>`
      SELECT n.nspname
      FROM pg_catalog.pg_extension AS e
      JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace
      WHERE e.extname = 'unaccent'
    `;
    expect(extRow?.nspname).toBeTruthy();

    const [procRow] = await rawSql<
      { provolatile: string; proparallel: string; proisstrict: boolean; prosrc: string }[]
    >`
      SELECT p.provolatile, p.proparallel, p.proisstrict, p.prosrc
      FROM pg_catalog.pg_proc AS p
      JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'f_unaccent_vn'
    `;
    expect(procRow?.provolatile).toBe("i");
    expect(procRow?.proparallel).toBe("s");
    expect(procRow?.proisstrict).toBe(true);
    expect(procRow?.prosrc).toContain(
      `${extRow?.nspname}.unaccent('${extRow?.nspname}.unaccent'::regdictionary, $1)`
    );

    const [vnRow] = await rawSql<{ out: string | null; nil: string | null }[]>`
      SELECT
        public.f_unaccent_vn('Lập trình viên Đắk Lắk') AS out,
        public.f_unaccent_vn(NULL) AS nil
    `;
    expect(vnRow?.out).toBe("lap trinh vien dak lak");
    expect(vnRow?.nil).toBeNull();
  });

  it("4. enforces private.can_subscribe_realtime_topic under a non-superuser role against RLS-enabled public.*", async () => {
    // Verify SQL policy file locks down authenticated + realtime.messages properly
    const rlsSqlPath = path.resolve(process.cwd(), "docs/v2/supabase-realtime-rls.sql");
    const rlsSql = await fs.readFile(rlsSqlPath, "utf8");
    expect(rlsSql).toContain("GRANT USAGE ON SCHEMA private TO authenticated;");
    expect(rlsSql).toContain(
      "GRANT EXECUTE ON FUNCTION private.can_subscribe_realtime_topic(text, uuid) TO authenticated;"
    );
    expect(rlsSql).toContain(
      "private.can_subscribe_realtime_topic((select realtime.topic()), (select auth.uid()))"
    );

    // Seed entities
    const candidate = await createTestUser("candidate");
    const hrRecruiter = await createTestUser("hr");
    const assignedHm = await createTestUser("hm-assigned");
    const unassignedHm = await createTestUser("hm-unassigned");
    const activeInterviewer = await createTestUser("interviewer-active");
    const exInterviewer = await createTestUser("interviewer-ex");
    const deletedCandidate = await createTestUser("deleted-cand", {
      deletedAt: new Date(),
    });
    const bannedHr = await createTestUser("banned-hr", {
      bannedAt: new Date(),
    });
    const outsider = await createTestUser("outsider");

    const activeOrg = await createTestOrg("active");
    const bannedOrg = await createTestOrg("banned", { bannedAt: new Date() });

    await db.insert(members).values([
      { organizationId: activeOrg.id, userId: hrRecruiter.id, role: "recruiter" },
      { organizationId: activeOrg.id, userId: assignedHm.id, role: "hiring_manager" },
      { organizationId: activeOrg.id, userId: unassignedHm.id, role: "hiring_manager" },
      { organizationId: activeOrg.id, userId: activeInterviewer.id, role: "hiring_manager" },
      { organizationId: activeOrg.id, userId: bannedHr.id, role: "company_admin" },
      { organizationId: bannedOrg.id, userId: hrRecruiter.id, role: "owner" },
    ]);

    const activeJob = await createTestJob(activeOrg.id, "active");
    const bannedOrgJob = await createTestJob(bannedOrg.id, "banned");

    await db.insert(jobCollaborators).values({
      jobId: activeJob.id,
      userId: assignedHm.id,
      role: "hiring_manager",
    });

    const [activeApp] = await db
      .insert(applications)
      .values({
        jobId: activeJob.id,
        organizationId: activeOrg.id,
        candidateUserId: candidate.id,
      })
      .returning();

    const [deletedCandApp] = await db
      .insert(applications)
      .values({
        jobId: activeJob.id,
        organizationId: activeOrg.id,
        candidateUserId: deletedCandidate.id,
      })
      .returning();

    const [bannedOrgApp] = await db
      .insert(applications)
      .values({
        jobId: bannedOrgJob.id,
        organizationId: bannedOrg.id,
        candidateUserId: candidate.id,
      })
      .returning();

    if (!activeApp || !deletedCandApp || !bannedOrgApp) {
      throw new Error("Failed to seed test applications");
    }

    const [round] = await db
      .insert(interviewRounds)
      .values({
        applicationId: activeApp.id,
        title: "Technical Round 1",
        icsUid: `rt-infra-ics-${TEST_RUN_ID}@vnitjobs.me`,
      })
      .returning();

    if (!round) {
      throw new Error("Failed to seed interview round");
    }

    // Assign both activeInterviewer (member) and exInterviewer (NOT in members)
    await db.insert(interviewRoundInterviewers).values([
      { interviewRoundId: round.id, interviewerUserId: activeInterviewer.id },
      { interviewRoundId: round.id, interviewerUserId: exInterviewer.id },
    ]);

    // Prove RLS default-deny blocks direct SELECT on public.applications for non-superuser role
    await rawSql.unsafe(`GRANT USAGE ON SCHEMA public TO ${TEST_AUTH_ROLE}`);
    await rawSql.unsafe(`GRANT SELECT ON public.applications TO ${TEST_AUTH_ROLE}`);
    const directCount = await rawSql.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL ROLE ${TEST_AUTH_ROLE}`);
      const rows = await tx.unsafe<{ cnt: string }[]>(
        "SELECT count(*)::text AS cnt FROM public.applications"
      );
      return Number(rows[0]?.cnt ?? -1);
    });
    expect(directCount).toBe(0);

    // Prove ungranted PUBLIC/anon role cannot invoke private.can_subscribe_realtime_topic
    await expect(
      callCanSubscribeAsRole(TEST_ANON_ROLE, `app:${activeApp.id}`, candidate.id)
    ).rejects.toMatchObject({ code: "42501" });

    const appTopic = `app:${activeApp.id}`;
    const roundTopic = `round:${round.id}`;

    // Allowed cases under non-superuser role via SECURITY DEFINER
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, candidate.id)).toBe(true);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, hrRecruiter.id)).toBe(true);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, assignedHm.id)).toBe(true);

    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, candidate.id)).toBe(true);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, hrRecruiter.id)).toBe(true);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, assignedHm.id)).toBe(true);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, activeInterviewer.id)).toBe(
      true
    );

    // Denied cases: unauthorized / ex-employee / unassigned HM / deleted user / banned user / banned org
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, outsider.id)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, outsider.id)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, unassignedHm.id)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, unassignedHm.id)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, activeInterviewer.id)).toBe(
      false
    );

    // Ex-interviewer removed from public.members MUST be denied even though still in interview_round_interviewers
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, exInterviewer.id)).toBe(false);

    // Deleted candidate and banned HR MUST be denied
    expect(
      await callCanSubscribeAsRole(TEST_AUTH_ROLE, `app:${deletedCandApp.id}`, deletedCandidate.id)
    ).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, bannedHr.id)).toBe(false);

    // Banned organization MUST deny both candidate and HR
    expect(
      await callCanSubscribeAsRole(TEST_AUTH_ROLE, `app:${bannedOrgApp.id}`, candidate.id)
    ).toBe(false);
    expect(
      await callCanSubscribeAsRole(TEST_AUTH_ROLE, `app:${bannedOrgApp.id}`, hrRecruiter.id)
    ).toBe(false);

    // Soft-deleted organization MUST also deny
    await db
      .update(organizations)
      .set({ deletedAt: new Date() })
      .where(eq(organizations.id, activeOrg.id));
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, candidate.id)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, roundTopic, activeInterviewer.id)).toBe(
      false
    );

    // NULL / unknown / malformed topics return false safely without cast errors
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, appTopic, null)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, null, candidate.id)).toBe(false);
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, "app:not-a-uuid", candidate.id)).toBe(
      false
    );
    expect(await callCanSubscribeAsRole(TEST_AUTH_ROLE, "round:123", candidate.id)).toBe(false);
    expect(
      await callCanSubscribeAsRole(TEST_AUTH_ROLE, `other:${activeApp.id}`, candidate.id)
    ).toBe(false);
  });
});
