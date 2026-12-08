// src/data/agentSkills.data.js
// Single Source of Truth cho Agent Skills (https://schemas.agentskills.io/discovery/0.2.0/schema.json).
// Tính SHA-256 từ chính chuỗi UTF-8 LF được phục vụ qua HTTP để không bao giờ lệch digest giữa Windows và Linux/Vercel.
const crypto = require("crypto");

const RAW_SKILLS = [
  {
    name: "it-job-search",
    type: "skill-md",
    description:
      "Search active IT jobs, read full job descriptions, and inspect tech employers in Vietnam on VN.ITJobs via MCP or Agent Search.",
    content: [
      "---",
      "name: it-job-search",
      "description: Search active IT jobs, inspect job details, and look up tech companies in Vietnam on VN.ITJobs.",
      "---",
      "",
      "# VN.ITJobs IT Job Search Skill",
      "",
      "Use this skill when a user asks about open software engineering, DevOps, AI/ML, QA, or tech jobs and employers in Vietnam.",
      "",
      "## Recommended Interfaces",
      "",
      "1. **Agent Search Endpoint (Lightweight Markdown)**:",
      "   - `GET /.well-known/search?q={query}&city={city}&limit={1-20}`",
      "   - Send `Accept: text/markdown` to receive concise Markdown job results with salary, skills, company, and canonical job URLs.",
      "2. **Model Context Protocol (MCP) Server**:",
      "   - Streamable HTTP endpoint: `POST /mcp`",
      "   - Discovery card: `GET /.well-known/mcp/server-card.json`",
      "   - Tools: `search_jobs`, `get_job_details`, `get_company_details`, `list_companies`, `get_platform_info`.",
      "",
      "## City Slugs",
      "- `ha-noi` (Hà Nội)",
      "- `ho-chi-minh` (TP. Hồ Chí Minh)",
      "- `da-nang` (Đà Nẵng)",
      "- `khac` (Other / Remote)",
      "",
      "## Notes",
      "- All endpoints return only active, moderated, non-expired public jobs from approved employers.",
      "- No authentication is required for public job and company discovery.",
      "",
    ].join("\n"),
  },
  {
    name: "it-salary-benchmark",
    type: "skill-md",
    description:
      "Benchmark Vietnam IT developer salaries by seniority, tech stack, and city, and calculate Gross-to-Net compensation via VN.ITJobs.",
    content: [
      "---",
      "name: it-salary-benchmark",
      "description: Estimate Vietnam IT salaries by seniority/skill/city and convert Gross <-> Net compensation.",
      "---",
      "",
      "# VN.ITJobs IT Salary Benchmark Skill",
      "",
      "Use this skill when a user asks about Vietnam developer salary ranges or Gross/Net salary conversion.",
      "",
      "## Recommended Interfaces",
      "",
      "1. **MCP Tool (`POST /mcp`)**:",
      "   - Call `tools/call` with `name: \"calculate_salary\"` and arguments `{ position, skill, city }`.",
      "2. **Versioned REST API**:",
      "   - Market benchmark: `GET /api/v1/salary/calculate?position={intern|fresher|junior|middle|senior|manager}&skill={slug}&city={ha-noi|ho-chi-minh|da-nang}`",
      "   - Gross/Net converter: `GET /api/v1/salary/gross-net?amount={vnd}&mode={gross_to_net|net_to_gross}&dependents={0}&region={1}`",
      "   - OpenAPI 3.1 schema: `GET /openapi.json`",
      "",
      "## Notes",
      "- Salary benchmarks combine live active postings on VN.ITJobs with market reference ranges.",
      "- No API key or OAuth token is required for public read queries (rate-limited with standard `RateLimit-*` headers).",
      "",
    ].join("\n"),
  },
];

const AGENT_SKILLS = RAW_SKILLS.map((skill) => {
  const buffer = Buffer.from(skill.content, "utf8");
  const digest = `sha256:${crypto.createHash("sha256").update(buffer).digest("hex")}`;
  return {
    name: skill.name,
    type: skill.type,
    description: skill.description,
    content: skill.content,
    digest,
  };
});

const AGENT_SKILLS_BY_NAME = new Map(AGENT_SKILLS.map((s) => [s.name, s]));

module.exports = {
  AGENT_SKILLS,
  AGENT_SKILLS_BY_NAME,
};
