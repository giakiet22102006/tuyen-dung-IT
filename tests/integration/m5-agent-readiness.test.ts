// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as skillMdGet } from "@/app/.well-known/agent-skills/[skillName]/SKILL.md/route";
import { GET as agentSkillsIndexGet } from "@/app/.well-known/agent-skills/index.json/route";
import { GET as aiCatalogGet } from "@/app/.well-known/ai-catalog.json/route";
import { GET as apiCatalogGet } from "@/app/.well-known/api-catalog/route";
import { GET as ardGet } from "@/app/.well-known/ard.json/route";
import { GET as mcpManifestGet } from "@/app/.well-known/mcp.json/route";
import { GET as mcpServerCardGet } from "@/app/.well-known/mcp/server-card.json/route";
import {
  GET as wellKnownSearchGet,
  POST as wellKnownSearchPost,
} from "@/app/.well-known/search/route";
import { GET as v1JobsSearchGet } from "@/app/api/v1/jobs/search/route";
import {
  GET as v1SalaryGet,
  POST as v1SalaryPost,
} from "@/app/api/v1/salary/gross-net/route";
import { GET as mcpGet, POST as mcpPost } from "@/app/mcp/route";
import { closeDb, db } from "@/db";
import { companyTrustMetrics, jobs, organizations } from "@/db/schema";
import { runSeed } from "@/db/seed";
import { buildStaticSitemapXml } from "@/features/seo/sitemaps";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";

const TEST_RUN_ID = randomUUID().slice(0, 8);
const createdOrgIds: string[] = [];
const createdJobIds: string[] = [];

const FIXTURE = {
  orgId: randomUUID(),
  orgSlug: `m5-agent-org-${TEST_RUN_ID}`,
  orgName: `Agent Ready Labs ${TEST_RUN_ID}`,
  activeJobId: randomUUID(),
  activeJobSlug: `m5-agent-active-rust-${TEST_RUN_ID}`,
  activeJobTitle: `Senior Rust Distributed Engineer ${TEST_RUN_ID}`,
  expiredJobId: randomUUID(),
  expiredJobSlug: `m5-agent-expired-rust-${TEST_RUN_ID}`,
  expiredJobTitle: `Expired Rust Engineer ${TEST_RUN_ID}`,
};

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

beforeAll(async () => {
  await runSeed();

  await db.insert(organizations).values({
    id: FIXTURE.orgId,
    name: FIXTURE.orgName,
    slug: FIXTURE.orgSlug,
    citySlug: "ho-chi-minh",
    address: "District 1, Ho Chi Minh City",
    companyModel: "product",
    companySize: "50_149",
    verificationStatus: "verified",
    verifiedEmailDomains: [`agent-${TEST_RUN_ID}.vn`],
    verifiedAt: new Date("2026-01-15T00:00:00Z"),
  });
  createdOrgIds.push(FIXTURE.orgId);

  await db.insert(companyTrustMetrics).values({
    organizationId: FIXTURE.orgId,
    totalApps90d: 18,
    respondedApps14d90d: 16,
    responseRate90d: "88.89",
    medianResponseHours90d: "18.5",
    sampleQualified: true,
    computedAt: new Date("2026-06-01T00:00:00Z"),
  });

  await db.insert(jobs).values([
    {
      id: FIXTURE.activeJobId,
      organizationId: FIXTURE.orgId,
      title: FIXTURE.activeJobTitle,
      slug: FIXTURE.activeJobSlug,
      level: "senior",
      workingForm: "remote",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 50_000_000,
      salaryMax: 70_000_000,
      isNegotiable: false,
      salaryMinVndGrossEquiv: 50_000_000,
      salaryMaxVndGrossEquiv: 70_000_000,
      benefits: ["MacBook Pro", "Remote-first"],
      descriptionHtml: "<p>Build high-throughput Rust microservices on PostgreSQL 16.</p>",
      headcount: 2,
      hiredCount: 0,
      status: "published",
      publishedAt: new Date(),
      firstPublishedAt: new Date(),
      deadlineAt: new Date("2028-06-01T00:00:00Z"),
    },
    {
      id: FIXTURE.expiredJobId,
      organizationId: FIXTURE.orgId,
      title: FIXTURE.expiredJobTitle,
      slug: FIXTURE.expiredJobSlug,
      level: "senior",
      workingForm: "remote",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 40_000_000,
      salaryMax: 60_000_000,
      isNegotiable: false,
      salaryMinVndGrossEquiv: 40_000_000,
      salaryMaxVndGrossEquiv: 60_000_000,
      benefits: [],
      descriptionHtml: "<p>Expired role that must never appear in active searches.</p>",
      headcount: 1,
      hiredCount: 0,
      status: "published",
      publishedAt: new Date("2025-01-01T00:00:00Z"),
      firstPublishedAt: new Date("2025-01-01T00:00:00Z"),
      deadlineAt: new Date("2025-02-01T00:00:00Z"),
    },
  ]);
  createdJobIds.push(FIXTURE.activeJobId, FIXTURE.expiredJobId);
});

beforeEach(() => {
  resetInMemoryRateLimitStore();
});

afterAll(async () => {
  if (createdJobIds.length > 0) {
    await db.delete(jobs).where(inArray(jobs.id, createdJobIds));
  }
  if (createdOrgIds.length > 0) {
    await db
      .delete(companyTrustMetrics)
      .where(inArray(companyTrustMetrics.organizationId, createdOrgIds));
    await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
  }
  await closeDb();
});

describe("M5 Agent Readiness v2 — Discovery & Catalog Routes", () => {
  it("serves RFC 9727 /.well-known/api-catalog with linkset+json", async () => {
    const res = apiCatalogGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/linkset+json; charset=utf-8");

    const data = (await res.json()) as { linkset: Array<{ anchor: string }> };
    expect(Array.isArray(data.linkset)).toBe(true);
    const anchors = data.linkset.map((item) => item.anchor);
    expect(anchors.some((a) => a.endsWith("/api/v1"))).toBe(true);
    expect(anchors.some((a) => a.endsWith("/mcp"))).toBe(true);
    expect(JSON.stringify(data)).not.toContain("vn-itjobs.com");
  });

  it("serves /.well-known/ai-catalog.json and /.well-known/ard.json for v2", async () => {
    const aiRes = aiCatalogGet();
    expect(aiRes.status).toBe(200);
    const aiJson = (await aiRes.json()) as {
      domain: string;
      version: string;
      contact: { email: string };
      contentSignal: { aiTrain: string; search: string; aiInput: string };
    };
    expect(aiJson.domain).toBe("vnitjobs.me");
    expect(aiJson.version).toBe("2.0.0");
    expect(aiJson.contact.email).toBe("contact@vnitjobs.me");
    expect(aiJson.contentSignal).toEqual({
      aiTrain: "no",
      search: "yes",
      aiInput: "yes",
    });
    expect(aiRes.headers.get("content-signal")).toBe(
      "ai-train=no, search=yes, ai-input=yes"
    );

    const ardRes = ardGet();
    expect(ardRes.status).toBe(200);
    const ardJson = (await ardRes.json()) as {
      ard: string;
      service: { contactEmail: string };
      protocols: { mcp: { protocolVersion: string } };
    };
    expect(ardJson.ard).toBe("1.0");
    expect(ardJson.service.contactEmail).toBe("contact@vnitjobs.me");
    expect(ardJson.protocols.mcp.protocolVersion).toBe("2025-03-26");
  });

  it("serves Agent Skills v0.2.0 index with exact SHA-256 matching SKILL.md bytes", async () => {
    const indexRes = agentSkillsIndexGet();
    expect(indexRes.status).toBe(200);
    const indexJson = (await indexRes.json()) as {
      $schema: string;
      skills: Array<{ name: string; type: string; url: string; digest: string }>;
    };

    expect(indexJson.$schema).toContain("0.2.0");
    expect(indexJson.skills.map((s) => s.name)).toEqual(["it-job-search", "it-salary-2026"]);

    for (const entry of indexJson.skills) {
      const mdRes = await skillMdGet(
        new Request(`https://vnitjobs.me/.well-known/agent-skills/${entry.name}/SKILL.md`),
        { params: Promise.resolve({ skillName: entry.name }) }
      );
      expect(mdRes.status).toBe(200);
      expect(mdRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");

      const bytes = Buffer.from(await mdRes.arrayBuffer());
      expect(bytes.includes(0x0d)).toBe(false); // LF-only line endings
      const computedDigest = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
      expect(entry.digest).toBe(computedDigest);
    }

    const unknownRes = await skillMdGet(
      new Request("https://vnitjobs.me/.well-known/agent-skills/unknown-skill/SKILL.md"),
      { params: Promise.resolve({ skillName: "unknown-skill" }) }
    );
    expect(unknownRes.status).toBe(404);
  });

  it("serves /.well-known/mcp/server-card.json (SEP-1649) and /.well-known/mcp.json", async () => {
    const cardRes = mcpServerCardGet();
    expect(cardRes.status).toBe(200);
    const card = (await cardRes.json()) as {
      protocolVersion: string;
      transport: { type: string; endpoint: string };
      tools: Array<{ name: string }>;
    };
    expect(card.protocolVersion).toBe("2025-03-26");
    expect(card.transport.type).toBe("streamable-http");
    expect(card.transport.endpoint).toMatch(/\/mcp$/);
    expect(card.tools.map((t) => t.name)).toEqual([
      "search_jobs",
      "get_job_details",
      "list_companies",
      "get_company_details",
      "calculate_salary_2026",
      "get_platform_info",
    ]);

    const manifestRes = mcpManifestGet();
    expect(manifestRes.status).toBe(200);
    const manifest = (await manifestRes.json()) as { readOnly: boolean; protocolVersion: string };
    expect(manifest.readOnly).toBe(true);
    expect(manifest.protocolVersion).toBe("2025-03-26");
  });
});

describe("M5 Agent Readiness v2 — /.well-known/search & Public v1 REST", () => {
  it("negotiates text/markdown by default and application/json on Accept header, respecting activeJobWhere", async () => {
    const mdRes = await wellKnownSearchGet(
      new Request(`https://vnitjobs.me/.well-known/search?q=${encodeURIComponent(TEST_RUN_ID)}`)
    );
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(mdRes.headers.get("accept-query")).toBe("text/plain, application/json");
    expect(mdRes.headers.get("vary")).toBe("Accept");
    expect(mdRes.headers.get("content-signal")).toBe(
      "ai-train=no, search=yes, ai-input=yes"
    );
    expect(mdRes.headers.get("cache-control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=120"
    );

    const mdText = await mdRes.text();
    expect(mdText).toContain(FIXTURE.activeJobTitle);
    expect(mdText).not.toContain(FIXTURE.expiredJobTitle);

    const jsonRes = await wellKnownSearchPost(
      new Request("https://vnitjobs.me/.well-known/search", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ q: TEST_RUN_ID }),
      })
    );
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get("content-type")).toContain("application/json");
    expect(jsonRes.headers.get("cache-control")).toBe("private, no-store");
    const jsonData = (await jsonRes.json()) as {
      total: number;
      items: Array<{ slug: string }>;
    };
    expect(jsonData.total).toBe(1);
    expect(jsonData.items.map((item) => item.slug)).toEqual([FIXTURE.activeJobSlug]);

    // Bad JSON on POST returns 400 with private, no-store (never CDN-cacheable)
    const badPostRes = await wellKnownSearchPost(
      new Request("https://vnitjobs.me/.well-known/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-valid-json",
      })
    );
    expect(badPostRes.status).toBe(400);
    expect(badPostRes.headers.get("cache-control")).toBe("private, no-store");

    // Oversized body (> 16 KB) returns 413 with private, no-store
    const oversizedSearchRes = await wellKnownSearchPost(
      new Request("https://vnitjobs.me/.well-known/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q: "a".repeat(20_000) }),
      })
    );
    expect(oversizedSearchRes.status).toBe(413);
    expect(oversizedSearchRes.headers.get("cache-control")).toBe("private, no-store");

    // Rate-limited (429) on /.well-known/search returns private, no-store
    const floodIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    let lastStatus = 200;
    let lastCacheControl: string | null = null;
    for (let i = 0; i < 65; i += 1) {
      const res = await wellKnownSearchGet(
        new Request(`https://vnitjobs.me/.well-known/search?q=${encodeURIComponent(TEST_RUN_ID)}`, {
          headers: { "x-forwarded-for": floodIp },
        })
      );
      lastStatus = res.status;
      lastCacheControl = res.headers.get("cache-control");
      if (lastStatus === 429) {
        break;
      }
    }
    expect(lastStatus).toBe(429);
    expect(lastCacheControl).toBe("private, no-store");
  });

  it("serves GET /api/v1/jobs/search respecting activeJobWhere", async () => {
    const res = await v1JobsSearchGet(
      new Request(`https://vnitjobs.me/api/v1/jobs/search?q=${encodeURIComponent(TEST_RUN_ID)}`)
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      success: boolean;
      total: number;
      items: Array<{ slug: string; company: { slug: string } }>;
    };
    expect(data.success).toBe(true);
    expect(data.total).toBe(1);
    expect(data.items[0]?.slug).toBe(FIXTURE.activeJobSlug);
    expect(data.items[0]?.company.slug).toBe(FIXTURE.orgSlug);
  });

  it("serves GET and POST /api/v1/salary/gross-net with 2026 Decree 161 boundary", async () => {
    const h1Res = await v1SalaryGet(
      new Request(
        "https://vnitjobs.me/api/v1/salary/gross-net?amount=60000000&direction=gross_to_net&region=1&dependents=0&effectiveDate=2026-06-30"
      )
    );
    expect(h1Res.status).toBe(200);
    expect(h1Res.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=600"
    );
    const h1Data = (await h1Res.json()) as {
      success: boolean;
      breakdown: { grossVnd: number; netVnd: number; policy: { policyCode: string; siHiCap: number } };
    };
    expect(h1Data.success).toBe(true);
    expect(h1Data.breakdown.policy.policyCode).toBe("vn_2026_h1");
    expect(h1Data.breakdown.policy.siHiCap).toBe(46_800_000);

    const h2Res = await v1SalaryPost(
      new Request("https://vnitjobs.me/api/v1/salary/gross-net", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amount: 60_000_000,
          direction: "gross_to_net",
          region: 1,
          dependents: 0,
          effectiveDate: "2026-07-01",
        }),
      })
    );
    expect(h2Res.status).toBe(200);
    expect(h2Res.headers.get("cache-control")).toBe("private, no-store");
    const h2Data = (await h2Res.json()) as {
      success: boolean;
      breakdown: { grossVnd: number; netVnd: number; policy: { policyCode: string; siHiCap: number } };
    };
    expect(h2Data.breakdown.policy.policyCode).toBe("vn_2026_h2_decree_161");
    expect(h2Data.breakdown.policy.siHiCap).toBe(50_600_000);
    expect(h2Data.breakdown.netVnd).not.toBe(h1Data.breakdown.netVnd);

    const badRes = await v1SalaryGet(
      new Request("https://vnitjobs.me/api/v1/salary/gross-net?amount=-100")
    );
    expect(badRes.status).toBe(400);
    expect(badRes.headers.get("cache-control")).toBe("private, no-store");

    const oversizedSalaryRes = await v1SalaryPost(
      new Request("https://vnitjobs.me/api/v1/salary/gross-net", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount: 50_000_000, pad: "x".repeat(20_000) }),
      })
    );
    expect(oversizedSalaryRes.status).toBe(413);
    expect(oversizedSalaryRes.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("M5 Agent Readiness v2 — MCP Streamable HTTP (/mcp)", () => {
  it("handles GET metadata, initialize, notifications/initialized, ping, tools/list, and batch cap", async () => {
    const metaRes = mcpGet();
    expect(metaRes.status).toBe(200);
    const meta = (await metaRes.json()) as { protocolVersion: string; toolsCount: number };
    expect(meta.protocolVersion).toBe("2025-03-26");
    expect(meta.toolsCount).toBe(6);

    const initRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      })
    );
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get("cache-control")).toBe("private, no-store");
    expect(initRes.headers.get("content-signal")).toBe(
      "ai-train=no, search=yes, ai-input=yes"
    );
    const initJson = (await initRes.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(initJson.result.protocolVersion).toBe("2025-03-26");
    expect(initJson.result.serverInfo.name).toBe("vn-itjobs-mcp");

    const notifRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      })
    );
    expect(notifRes.status).toBe(202);

    const listRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
    expect(listJson.result.tools).toHaveLength(6);

    const oversizedBatch = Array.from({ length: 11 }, (_, idx) => ({
      jsonrpc: "2.0",
      id: idx + 1,
      method: "ping",
    }));
    const batchErrRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(oversizedBatch),
      })
    );
    expect(batchErrRes.status).toBe(400);
    expect(batchErrRes.headers.get("cache-control")).toBe("private, no-store");
    const batchErr = (await batchErrRes.json()) as { error: { code: number } };
    expect(batchErr.error.code).toBe(-32600);

    // Oversized MCP POST (> 16 KB) returns 413 with private, no-store
    const oversizedMcpRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 99,
          method: "ping",
          params: { padding: "p".repeat(20_000) },
        }),
      })
    );
    expect(oversizedMcpRes.status).toBe(413);
    expect(oversizedMcpRes.headers.get("cache-control")).toBe("private, no-store");
  });

  it("executes tools/call for search_jobs, get_company_details (with 90d trust metrics), and calculate_salary_2026", async () => {
    const searchRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "search-1",
          method: "tools/call",
          params: {
            name: "search_jobs",
            arguments: { q: TEST_RUN_ID, limit: 5 },
          },
        }),
      })
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: { total: number; jobs: Array<{ slug: string }> };
      };
    };
    expect(searchJson.result.isError).toBe(false);
    expect(searchJson.result.structuredContent.total).toBe(1);
    expect(searchJson.result.structuredContent.jobs[0]?.slug).toBe(FIXTURE.activeJobSlug);

    const companyRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "company-1",
          method: "tools/call",
          params: {
            name: "get_company_details",
            arguments: { slug: FIXTURE.orgSlug },
          },
        }),
      })
    );
    expect(companyRes.status).toBe(200);
    const companyJson = (await companyRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: {
          slug: string;
          trustMetrics90d: { totalApps90d: number; responseRate90d: number; sampleQualified: boolean };
          activeJobsCount: number;
        };
      };
    };
    expect(companyJson.result.isError).toBe(false);
    expect(companyJson.result.structuredContent.trustMetrics90d.totalApps90d).toBe(18);
    expect(companyJson.result.structuredContent.trustMetrics90d.responseRate90d).toBe(88.89);
    expect(companyJson.result.structuredContent.trustMetrics90d.sampleQualified).toBe(true);
    expect(companyJson.result.structuredContent.activeJobsCount).toBe(1);

    const salaryRes = await mcpPost(
      new Request("https://vnitjobs.me/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "salary-1",
          method: "tools/call",
          params: {
            name: "calculate_salary_2026",
            arguments: {
              amount: 50_000_000,
              direction: "gross_to_net",
              region: 1,
              dependents: 1,
              effectiveDate: "2026-07-01",
            },
          },
        }),
      })
    );
    expect(salaryRes.status).toBe(200);
    const salaryJson = (await salaryRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: {
          breakdown: { grossVnd: number; netVnd: number; policy: { siHiCap: number } };
        };
      };
    };
    expect(salaryJson.result.isError).toBe(false);
    expect(salaryJson.result.structuredContent.breakdown.grossVnd).toBe(50_000_000);
    expect(salaryJson.result.structuredContent.breakdown.policy.siHiCap).toBe(50_600_000);
    expect(salaryJson.result.structuredContent.breakdown.netVnd).toBeGreaterThan(35_000_000);
  });
});

describe("M5 Agent Readiness v2 — Sitemap, Public Assets & PWA Icons", () => {
  it("includes /about, /contact, /privacy, and /docs in buildStaticSitemapXml()", () => {
    const xml = buildStaticSitemapXml("https://vnitjobs.me");
    expect(xml).toContain("<loc>https://vnitjobs.me/about</loc>");
    expect(xml).toContain("<loc>https://vnitjobs.me/contact</loc>");
    expect(xml).toContain("<loc>https://vnitjobs.me/privacy</loc>");
    expect(xml).toContain("<loc>https://vnitjobs.me/docs</loc>");
  });

  it("keeps public/llms.txt, llms-full.txt, openapi.json, and agent-instructions.md free of vn-itjobs.com and MongoDB", () => {
    const root = process.cwd();
    const files = [
      "public/llms.txt",
      "public/llms-full.txt",
      "public/openapi.json",
      "public/.well-known/agent-instructions.md",
    ];

    for (const relPath of files) {
      const content = readFileSync(path.join(root, relPath), "utf8");
      expect(content.toLowerCase()).not.toContain("vn-itjobs.com");
      expect(content.toLowerCase()).not.toContain("mongodb");
      expect(content).toContain("vnitjobs.me");
    }

    const openapi = JSON.parse(
      readFileSync(path.join(root, "public/openapi.json"), "utf8")
    ) as {
      openapi: string;
      paths: Record<
        string,
        {
          post?: {
            requestBody?: {
              content?: Record<string, Record<string, unknown>>;
            };
          };
        }
      >;
    };
    expect(openapi.openapi).toBe("3.1.0");
    expect(Object.keys(openapi.paths)).toEqual(
      expect.arrayContaining([
        "/api/healthz",
        "/api/health",
        "/api/v1/jobs/search",
        "/api/v1/salary/gross-net",
        "/.well-known/search",
        "/mcp",
      ])
    );
    // OpenAPI 3.1 MediaTypeObject must NOT have a top-level "type" key
    const searchPostJsonMedia =
      openapi.paths["/.well-known/search"]?.post?.requestBody?.content?.["application/json"];
    expect(searchPostJsonMedia).toBeDefined();
    expect("type" in (searchPostJsonMedia ?? {})).toBe(false);
    expect(searchPostJsonMedia?.schema).toBeDefined();
  });

  it("verifies public/manifest.webmanifest uses v2.1 DESIGN colors and all icon files are valid PNGs", () => {
    const root = process.cwd();
    const manifest = JSON.parse(
      readFileSync(path.join(root, "public/manifest.webmanifest"), "utf8")
    ) as {
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string }>;
    };

    expect(manifest.theme_color).toBe("#0B101B");
    expect(manifest.background_color).toBe("#FAFAFA");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    const iconPaths = [
      ...manifest.icons.map((icon) => icon.src.replace(/^\//, "")),
      "icons/apple-touch-icon.png",
    ];

    for (const rel of iconPaths) {
      const buf = readFileSync(path.join(root, "public", rel));
      expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      expect(buf.length).toBeGreaterThan(100);
    }
  });
});
