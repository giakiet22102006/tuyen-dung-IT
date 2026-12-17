# VN.ITJobs v2 — Autonomous Agent Instructions

Canonical domain: `https://vnitjobs.me`
Contact: `contact@vnitjobs.me`
Protocol: MCP Streamable HTTP (`2025-03-26`) & OpenAPI 3.1.0 REST (`/api/v1/*`)

## 1. Preferred Integration Order

1. **MCP Streamable HTTP (`POST https://vnitjobs.me/mcp`):**
   - Call `initialize` -> send `notifications/initialized` -> discover tools via `tools/list` -> invoke `tools/call`.
   - Available read-only tools:
     - `search_jobs`
     - `get_job_details`
     - `list_companies`
     - `get_company_details`
     - `calculate_salary_2026`
     - `get_platform_info`
   - Maximum batch size: `10` JSON-RPC objects per HTTP request.
2. **Agent Search (`GET` / `POST https://vnitjobs.me/.well-known/search`):**
   - Defaults to `text/markdown; charset=utf-8` for compact LLM context.
   - Pass `Accept: application/json` when structured JSON is required.
3. **Public REST API (`/api/v1/jobs/search`, `/api/v1/salary/gross-net`):**
   - Documented in `https://vnitjobs.me/openapi.json` and indexed in `https://vnitjobs.me/.well-known/api-catalog`.

## 2. Guardrails & Rate Limits

- **Read-Only Surface:** Public agent endpoints never mutate state and never return candidate PII (resumes, emails, phone numbers, private chats).
- **Rate Limit:** `60` requests per `60` seconds per IP (`public_agent` bucket). Respect `Retry-After` on HTTP `429`.
- **Canonical URLs:** Always link users to `https://vnitjobs.me/jobs/[slug]`, `https://vnitjobs.me/companies/[slug]`, or `https://vnitjobs.me/salary`.
- **Data Freshness:** Every job returned by `search_jobs`, `/.well-known/search`, and `/api/v1/jobs/search` is live-filtered by `activeJobWhere(now)` on PostgreSQL 16 (published, non-expired, unfilled headcount, verified active company).
- **Salary Accuracy:** When calling `calculate_salary_2026` or `/api/v1/salary/gross-net`, pass `effectiveDate` (`YYYY-MM-DD`) whenever a user asks specifically about pre-July 2026 (`46,800,000 VND` SI/HI cap) vs from `2026-07-01` (`50,600,000 VND` SI/HI cap under Decree 161/2026/ND-CP).
