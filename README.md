<div align="center">

<img src="./public/assets/images/logo.svg" width="76" alt="VN.ITJobs Logo" />

# VN.ITJobs

**Full-stack IT Job Board, Employer ATS & Installable PWA with 1–5 ms Zero-COLLSCAN MongoDB queries, defense-in-depth security, and Gemini AI screening.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-vnitjobs.me-0088FF?style=for-the-badge&logo=vercel&logoColor=white)](https://vnitjobs.me)
[![CI](https://img.shields.io/github/actions/workflow/status/giakietdev/tuyen-dung-IT/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/giakietdev/tuyen-dung-IT/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/Tests-754_Jest_%2B_5_Playwright_E2E-16a34a?style=for-the-badge&logo=jest&logoColor=white)](./docs/PERFORMANCE.md)

![Node.js 22](https://img.shields.io/badge/Node.js-22.x-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)
![Pug SSR](https://img.shields.io/badge/Pug-SSR-A86454?style=flat-square&logo=pug&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47a248?style=flat-square&logo=mongodb&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google_Gemini-AI-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ed?style=flat-square&logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308?style=flat-square)](./LICENSE)

</div>

---

## Showcase

<table>
  <tr>
    <td width="50%"><img src="./docs/screenshots/01-homepage.png" alt="VN.ITJobs Homepage & AI Matching" /></td>
    <td width="50%"><img src="./docs/screenshots/02-job-search.png" alt="Multi-Filter IT Job Search" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Homepage &amp; AI Job Matching</b></sub></td>
    <td align="center"><sub><b>Multi-Dimensional IT Job Search</b></sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/screenshots/03-salary-benchmark.png" alt="IT Salary Benchmark Tool" /></td>
    <td width="50%"><img src="./docs/screenshots/04-companies.png" alt="IT Company Directory & Reviews" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>IT Salary Benchmark &amp; Insights</b></sub></td>
    <td align="center"><sub><b>Company Profiles &amp; Verified Reviews</b></sub></td>
  </tr>
</table>

---

## Key Highlights

- **1–5 ms Query Latency (0 COLLSCAN across 10k Jobs):** ESR compound, multikey (`skills.slug`), and TTL indexes verified via MongoDB `explain("executionStats")` plus `$group` aggregation to eliminate N+1 queries.
- **754 Jest (67 Suites) + 5 Playwright E2E & 0-Warning ESLint CI:** Covers RBAC, concurrency, PWA flows, red-team security suites, Docker non-root build, `/healthz` + `/health` probes, and `SIGTERM` exit-0 verification.
- **Defense-in-Depth Auth & Upload Hardening:** Separate HttpOnly JWTs + `tokenVersion` instant revocation, Admin Email 2FA/OTP, Double-Submit CSRF, IPv6 `/64` Upstash Redis rate limiting, and 4 MB **PDF Magic-Bytes** inspection (blocking hex-escaped embedded JS) with private `no-store` streaming.
- **Full Employer ATS & Installable PWA:** Kanban CV review, `.ics` interview scheduling, Team RBAC, Unicode PDF CV builder, plus Service Worker offline fallback, CSS View Transitions, and 0 ms-LCP standalone splash.
- **Gemini AI & Agent Readiness:** Tool-calling career chatbot, PII-redacted CV screening & mock interviews (with safe local fallback), OpenAPI 3.1, MCP endpoint, and `npx vn-itjobs` CLI.

---

## Architecture

```mermaid
flowchart LR
    Client["Browser / Installable PWA / AI Agent"] --> Sec["Express Security Layer<br/>Helmet CSP · CSRF · IPv6 /64 Redis Rate Limit · HPP"]
    Sec --> Auth["Auth & RBAC<br/>HttpOnly JWT · tokenVersion · Admin 2FA/OTP · OAuth"]
    Auth --> Portals["4 Portals<br/>Public · Candidate · Employer ATS · Admin CMS"]
    Auth --> AI["Gemini AI & Agent Layer<br/>CV Screening · Interview Coach · MCP · OpenAPI 3.1"]
    Portals --> DB[("MongoDB + Mongoose<br/>17 Models · Zero-COLLSCAN IXSCAN")]
    Portals --> Cache["Node-Cache TTL<br/>& 4 MB Magic-Bytes Storage"]
    AI --> Gemini["Google Gemini API"]
```

---

## Quick Start

```bash
git clone https://github.com/giakietdev/tuyen-dung-IT.git
cd tuyen-dung-IT && cp .env.example .env
docker compose up --build -d
docker compose exec app npm run seed
```

Open `http://localhost:3000` (Admin: `http://localhost:3000/admin` — run `npm run create-admin` to create a superadmin; seeded demo accounts are listed in [`docs/REVIEWER_GUIDE.md`](./docs/REVIEWER_GUIDE.md)).

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| [**Reviewer Guide**](./docs/REVIEWER_GUIDE.md) | 4-portal walkthrough, demo accounts, and 10-minute verification checklist |
| [**System Specifications**](./docs/SPECIFICATIONS.md) | Architecture, 17 Mongoose models, ATS workflows, and security matrix |
| [**Architectural Decisions (ADRs)**](./docs/DECISIONS.md) | Design trade-offs across search indexing, CSRF, uploads, and AI safety |
| [**Performance & Benchmarks**](./docs/PERFORMANCE.md) | 10k-job MongoDB `executionStats` report (1–5 ms, 0 COLLSCAN) and cache TTLs |
| [**OpenAPI 3.1**](./public/openapi.json) · [**Agent Context (`/llms.txt`)**](./public/llms.txt) | Machine-readable REST v1 + MCP docs and AI agent guide |
| [**Security Policy**](./SECURITY.md) · [**MIT License**](./LICENSE) | Hardening summary, responsible disclosure, and licensing |

---

<div align="center">
Built by <strong>Gia Kiet</strong> (<a href="https://github.com/giakietdev">@giakietdev</a>) · <a href="./LICENSE">MIT License</a>
</div>
