// src/controllers/agentDiscovery.controller.js
// Phục vụ các chuẩn Agent Readiness: RFC 9727 API Catalog, ARD AI Catalog,
// Agent Skills Discovery Index, và Search for Agents (/.well-known/search).
const env = require("../config/env");
const { AGENT_SKILLS, AGENT_SKILLS_BY_NAME } = require("../data/agentSkills.data");
const { searchJobs } = require("../services/job.service");
const formatSalary = require("../utils/formatSalary");
const { CITIES, getCityLabel, getPositionLabel, getWorkingFormLabel } = require("../utils/labels");

const ALLOWED_CITIES = new Set(CITIES.map((c) => c.value));
const DEFAULT_SEARCH_LIMIT = 10;
const MAX_SEARCH_LIMIT = 20;

function getBaseUrl() {
  return String(env.APP_URL || "https://tuyen-dung-it.vercel.app").replace(/\/+$/, "");
}

function getHostname(baseUrl) {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return "tuyen-dung-it.vercel.app";
  }
}

function setPublicDiscoveryHeaders(res, contentType, maxAgeSeconds = 3600) {
  res.setHeader("Content-Type", contentType);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", `public, max-age=${maxAgeSeconds}`);
}

/**
 * GET /.well-known/api-catalog (RFC 9727)
 */
const getApiCatalog = (req, res) => {
  const baseUrl = getBaseUrl();
  setPublicDiscoveryHeaders(res, "application/linkset+json; charset=utf-8");

  return res.json({
    linkset: [
      {
        anchor: `${baseUrl}/api/v1`,
        "service-desc": [
          {
            href: `${baseUrl}/openapi.json`,
            type: "application/openapi+json",
          },
        ],
        "service-doc": [
          {
            href: `${baseUrl}/docs`,
            type: "text/html",
          },
        ],
        status: [
          {
            href: `${baseUrl}/health`,
            type: "application/json",
          },
        ],
      },
      {
        anchor: `${baseUrl}/mcp`,
        "service-desc": [
          {
            href: `${baseUrl}/.well-known/mcp/server-card.json`,
            type: "application/json",
          },
        ],
        "service-doc": [
          {
            href: `${baseUrl}/llms.txt`,
            type: "text/plain",
          },
        ],
      },
    ],
  });
};

/**
 * GET /.well-known/ai-catalog.json và /.well-known/ard.json (Agentic Resource Discovery)
 */
const getAiCatalog = (req, res) => {
  const baseUrl = getBaseUrl();
  const domain = getHostname(baseUrl);
  setPublicDiscoveryHeaders(res, "application/json; charset=utf-8");

  return res.json({
    specVersion: "1.0",
    host: {
      domain,
      name: "VN.ITJobs",
      url: baseUrl,
    },
    entries: [
      {
        identifier: `urn:air:${domain}:mcp:vn-itjobs-mcp`,
        id: "mcp-server",
        displayName: "VN.ITJobs MCP Server",
        type: "application/mcp-server-card+json",
        url: `${baseUrl}/.well-known/mcp/server-card.json`,
        description:
          "Model Context Protocol server providing live Vietnam IT job search, employer lookup, and developer salary benchmarking tools.",
        representativeQueries: [
          "Find Senior Golang jobs in Hanoi",
          "Look up software engineer salary in Ho Chi Minh City",
          "List active jobs at FPT Software",
        ],
        trustManifest: {
          publisher: "VN.ITJobs Technology JSC",
          contact: "contact@vn-itjobs.com",
          documentation: `${baseUrl}/docs`,
          license: "MIT",
        },
      },
      {
        identifier: `urn:air:${domain}:api:public-rest`,
        id: "openapi-spec",
        displayName: "VN.ITJobs Public OpenAPI 3.1",
        type: "application/openapi+json",
        url: `${baseUrl}/openapi.json`,
        description:
          "OpenAPI 3.1 specification for VN.ITJobs public REST endpoints (search suggestions, salary benchmark, Gross/Net calculator, healthcheck).",
        representativeQueries: [
          "Calculate Vietnam IT developer Gross to Net salary",
          "Get IT job search autocomplete suggestions",
        ],
      },
      {
        identifier: `urn:air:${domain}:skills:index`,
        id: "agent-skills",
        displayName: "VN.ITJobs Agent Skills Index",
        type: "application/json",
        url: `${baseUrl}/.well-known/agent-skills/index.json`,
        description:
          "Agent Skills Discovery v0.2.0 manifest indexing executable SKILL.md workflows with SHA-256 digests.",
        representativeQueries: [
          "How should an AI agent search IT jobs on VN.ITJobs?",
          "How should an AI agent benchmark IT salaries in Vietnam?",
        ],
      },
      {
        identifier: `urn:air:${domain}:search:agent-search`,
        id: "agent-search",
        displayName: "VN.ITJobs Search for Agents",
        type: "text/markdown",
        url: `${baseUrl}/.well-known/search`,
        description:
          "Direct Markdown search endpoint returning active IT job listings in Vietnam for AI agents.",
        representativeQueries: [
          "Search ReactJS developer jobs in Vietnam",
          "Search Remote DevOps jobs",
        ],
      },
    ],
  });
};

/**
 * GET /.well-known/agent-skills/index.json (v0.2.0) & fallback /.well-known/skills/index.json
 */
const getAgentSkillsIndex = (req, res) => {
  const baseUrl = getBaseUrl();
  setPublicDiscoveryHeaders(res, "application/json; charset=utf-8");

  return res.json({
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: AGENT_SKILLS.map((skill) => ({
      name: skill.name,
      type: skill.type,
      description: skill.description,
      url: `${baseUrl}/.well-known/agent-skills/${skill.name}/SKILL.md`,
      digest: skill.digest,
    })),
  });
};

/**
 * GET /.well-known/agent-skills/:skillName/SKILL.md
 */
const getAgentSkillMarkdown = (req, res) => {
  const skillName = String(req.params.skillName || "").trim();
  const skill = AGENT_SKILLS_BY_NAME.get(skillName);
  if (!skill) {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.status(404).send("# 404 - Skill Not Found\n\nSee `/.well-known/agent-skills/index.json`.\n");
  }

  setPublicDiscoveryHeaders(res, "text/markdown; charset=utf-8");
  return res.send(skill.content);
};

function extractSearchQuery(req) {
  const fromQuery = req.query.q ?? req.query.query ?? req.query.keyword;
  if (typeof fromQuery === "string" && fromQuery.trim()) {
    return fromQuery.trim().slice(0, 100);
  }
  if (req.body && typeof req.body === "object") {
    const fromBody = req.body.q ?? req.body.query ?? req.body.keyword;
    if (typeof fromBody === "string" && fromBody.trim()) {
      return fromBody.trim().slice(0, 100);
    }
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return req.body.trim().slice(0, 100);
  }
  return "";
}

function parseSearchLimit(rawLimit) {
  const parsed = Number.parseInt(String(rawLimit || ""), 10);
  if (Number.isNaN(parsed) || parsed < 1) return DEFAULT_SEARCH_LIMIT;
  return Math.min(parsed, MAX_SEARCH_LIMIT);
}

function formatJobAsMarkdownItem(job, index, baseUrl) {
  const title = job.title || "IT Position";
  const company = (job.employerId && job.employerId.companyName) || "VN.ITJobs Employer";
  const cityLabel = getCityLabel(job.city);
  const positionLabel = getPositionLabel(job.position);
  const workingFormLabel = getWorkingFormLabel(job.workingForm);
  const salaryText = formatSalary(job.salaryMin, job.salaryMax);
  const skillsText = Array.isArray(job.skills)
    ? job.skills
        .map((s) => (s && s.name ? s.name : ""))
        .filter(Boolean)
        .slice(0, 6)
        .join(", ")
    : "";
  const url = `${baseUrl}/jobs/${job.slug}`;

  const metaParts = [company, cityLabel, positionLabel, workingFormLabel, salaryText].filter(Boolean);
  const lines = [
    `${index + 1}. **[${title}](${url})**`,
    `   - ${metaParts.join(" | ")}`,
  ];
  if (skillsText) {
    lines.push(`   - Skills: ${skillsText}`);
  }
  return lines.join("\n");
}

function buildSearchMarkdown({ query, jobs, total, baseUrl }) {
  const headingQuery = query || "all active IT jobs";
  const lines = [
    "---",
    `query: ${JSON.stringify(query)}`,
    `total_results: ${total}`,
    `returned_results: ${jobs.length}`,
    "source: VN.ITJobs",
    `endpoint: ${baseUrl}/.well-known/search`,
    "---",
    "",
    `# Search results for: ${headingQuery}`,
    "",
    `Found **${total}** active IT job(s) on VN.ITJobs${query ? ` matching \`${query}\`` : ""}.`,
    "",
  ];

  if (jobs.length === 0) {
    lines.push(
      "No matching active IT jobs were found. Try broader keywords (e.g., `reactjs`, `nodejs`, `golang`, `python`, `devops`) or browse all jobs at " +
        `[${baseUrl}/search](${baseUrl}/search).`
    );
  } else {
    jobs.forEach((job, idx) => {
      lines.push(formatJobAsMarkdownItem(job, idx, baseUrl));
    });
  }

  lines.push(
    "",
    "---",
    `- Full search UI: [${baseUrl}/search](${baseUrl}/search)`,
    `- MCP Server (structured tool calls): [${baseUrl}/mcp](${baseUrl}/mcp)`,
    `- Documentation: [${baseUrl}/llms.txt](${baseUrl}/llms.txt)`,
    ""
  );

  return lines.join("\n");
}

/**
 * GET / POST / QUERY /.well-known/search (Search for Agents)
 * Tái sử dụng searchJobs() (Single Source of Truth buildPublicActiveJobFilter).
 */
const handleAgentSearch = async (req, res) => {
  const baseUrl = getBaseUrl();
  const query = extractSearchQuery(req);
  const rawCity = typeof req.query.city === "string" ? req.query.city.trim() : "";
  const city = ALLOWED_CITIES.has(rawCity) ? rawCity : "";
  const limit = parseSearchLimit(req.query.limit);

  const searchResult = await searchJobs({
    keyword: query,
    city,
    page: 1,
  });

  const jobs = (searchResult.jobs || []).slice(0, limit);
  const total = (searchResult.pagination && searchResult.pagination.totalItems) || jobs.length;

  res.vary("Accept");
  res.setHeader("Accept-Query", "text/plain, application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=60");

  const accept = String(req.get("accept") || "").toLowerCase();
  const prefersJson = accept.includes("application/json") && !accept.includes("text/markdown");

  if (prefersJson) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.json({
      query,
      total,
      results: jobs.map((job) => ({
        title: job.title,
        slug: job.slug,
        url: `${baseUrl}/jobs/${job.slug}`,
        company: (job.employerId && job.employerId.companyName) || "",
        city: job.city,
        position: job.position,
        workingForm: job.workingForm,
        salary: formatSalary(job.salaryMin, job.salaryMax),
        skills: Array.isArray(job.skills) ? job.skills.map((s) => s.name).filter(Boolean) : [],
      })),
    });
  }

  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  return res.send(buildSearchMarkdown({ query, jobs, total, baseUrl }));
};

module.exports = {
  getApiCatalog,
  getAiCatalog,
  getAgentSkillsIndex,
  getAgentSkillMarkdown,
  handleAgentSearch,
};
