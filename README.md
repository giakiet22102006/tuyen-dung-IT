<div align="center">

<img src="./public/assets/images/logo.svg" width="84" alt="VN.ITJobs Logo" />

# VN.ITJobs

### Full-Stack IT Job Board, Employer ATS & AI Recruitment Assistant

Full-stack IT recruitment platform & Applicant Tracking System built with **Express.js**, **Pug SSR**, **Tailwind CSS v4**, **MongoDB/Mongoose**, and **Google Gemini AI** — engineered for **Zero-COLLSCAN (`IXSCAN`)** queries and **defense-in-depth security**.

[![Live Demo](https://img.shields.io/badge/Live_Demo-vnitjobs.me-0088FF?style=for-the-badge&logo=vercel&logoColor=white)](https://vnitjobs.me/)
[![CI](https://img.shields.io/github/actions/workflow/status/giakiet22102006/tuyen-dung-IT/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/giakiet22102006/tuyen-dung-IT/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/Tests-754_Jest_%2B_5_E2E-16a34a?style=for-the-badge&logo=jest&logoColor=white)](#7-automated-testing--performance)

![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4.3-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)
![Mongoose](https://img.shields.io/badge/Mongoose-9.13-47a248?style=flat-square&logo=mongodb&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google_Gemini-AI-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ed?style=flat-square&logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308?style=flat-square)](./LICENSE)

[**Live Demo**](https://vnitjobs.me/) &nbsp;|&nbsp; [**UI Showcase**](#1-ui-showcase) &nbsp;|&nbsp; [**Architecture**](#2-system-architecture) &nbsp;|&nbsp; [**Quick Start**](#5-installation--quick-start) &nbsp;|&nbsp; [**Terminal Show**](#terminal-splash-show) &nbsp;|&nbsp; [**Reviewer Guide**](./docs/REVIEWER_GUIDE.md)

<br />

<img src="./docs/screenshots/00-terminal-show.png" width="800" alt="VN.ITJobs terminal splash show: animated startup and IT skyline" />

<sub>72-frame APNG splash shown on every <code>npm run dev</code> · Launch the full-screen 8-effect interactive demo with <code>npm run vnitjobs</code></sub>

</div>

---

> [!IMPORTANT]
> **For Technical Reviewers:** Start at **[`docs/REVIEWER_GUIDE.md`](./docs/REVIEWER_GUIDE.md)** for the 4-portal user-flow map, 10-minute review walkthrough, and key security/architecture verification points (plus ADRs in [`docs/DECISIONS.md`](./docs/DECISIONS.md) and benchmarks in [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)). · **API Spec:** `/openapi.json` · **Agent Context:** `/llms.txt`

---

## 1. UI Showcase

<table>
  <tr>
    <td width="50%"><img src="./docs/screenshots/01-homepage.png" alt="VN.ITJobs homepage and AI matching" /></td>
    <td width="50%"><img src="./docs/screenshots/02-job-search.png" alt="Multi-dimensional IT job search" /></td>
  </tr>
  <tr>
    <td align="center"><b>Homepage &amp; AI Job Matching</b></td>
    <td align="center"><b>Multi-Dimensional IT Job Search</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/screenshots/03-salary-benchmark.png" alt="IT salary benchmark comparison" /></td>
    <td width="50%"><img src="./docs/screenshots/04-companies.png" alt="IT companies directory and reviews" /></td>
  </tr>
  <tr>
    <td align="center"><b>IT Salary Benchmark Explorer</b></td>
    <td align="center"><b>IT Companies &amp; Reviews</b></td>
  </tr>
</table>

---

## 2. System Architecture

```mermaid
flowchart TB
    Client["Browser / Mobile / AI Agent"] --> Edge["Vercel Serverless / Docker Container"]
    Edge --> Sec["Security Pipeline<br/>Helmet · Rate Limit (IPv6 /64 + Upstash Redis) · CSRF Double-Submit · HPP · NoSQL Sanitize"]
    Sec --> Auth["Auth & RBAC<br/>HttpOnly JWT · TokenVersion · 2FA/OTP · Google OAuth"]

    Auth --> M1["Public Portal<br/>Fuzzy Search · Salary Benchmark · Blog"]
    Auth --> M2["Candidate Portal<br/>IT Profile · Unicode PDF Builder · Job Alerts"]
    Auth --> M3["Employer ATS<br/>Job Ops · CV Pipeline · Rating · Talent Pool · Analytics"]
    Auth --> M4["Admin CMS<br/>Approval · Moderation · Audit Logs · Settings"]
    Auth --> M5["AI & Agent Layer<br/>Gemini Chatbot · CV Screening · Interview Prep · MCP"]

    M1 & M2 & M3 & M4 --> DB[("MongoDB / Mongoose<br/>17 Models · Compound, Multikey & TTL Indexes")]
    M1 --> Cache["Node-Cache (In-Memory TTL)<br/>Menu 1800s · Stats 600s · Search 30s · Setting 60s"]
    M2 & M3 --> Storage["Storage Service (4MB Cap)<br/>Magic-Bytes Check · Sharp WebP · Private CV Stream"]
    M5 --> Gemini["Google Gemini API<br/>(+ Built-in Safe Fallback)"]
    M2 & M3 & M4 --> Mail["Nodemailer SMTP<br/>(OTP · Interview Invite · Job Alerts)"]
```

---

## 3. Core Features by Portal

| Portal | Highlights |
| :--- | :--- |
| **Public** | Multi-dimensional job search (accent-insensitive Vietnamese/fuzzy matching, tech skills, IT perks), company profiles & reviews, **Salary Benchmark**, **IT Blog**, **Installable PWA** (offline shell, CSS View Transitions, GPU top nav progress bar & animated standalone brand splash), SEO (`sitemap.xml`, `robots.txt`, OpenGraph; *live demo `vnitjobs.me` intentionally sets `X-Robots-Tag: noindex, nofollow` to avoid indexing seed data*), and AI Agent Discovery (`/openapi.json`, `/llms.txt`, MCP). |
| **Candidate** | OTP signup / **Google OAuth 2.0**, structured IT profile, **Unicode Vietnamese PDF CV builder & export** (`pdfkit`), private PDF CV upload (**4MB** cap), application tracking & withdrawal (`pending`), saved jobs, followed companies, and **Job Alerts** (`instant`/`daily`/`weekly`). |
| **Employer ATS** | Account approval workflow before posting, JD management (draft/published), **inline CV review ATS** (`Cache-Control: private, no-store`, ratings, notes, status transitions), **interview scheduling with `.ics` calendar invites**, **Team RBAC**, **Talent Pool**, and **Analytics**. |
| **Admin CMS** | Isolated portal (`ADMIN_PATH`, separate `itj_admin_token` cookie & `ADMIN_JWT_SECRET`), **2FA/OTP** protection, employer approval/suspension, job & review moderation, Blog/Feedback CMS, dynamic settings (60s TTL), and **Audit Logs** (365-day TTL). |
| **AI Assistant (Gemini)** | Tool-calling recruitment chatbot, **AI CV screening & scoring** (`pdf-parse` + multimodal OCR fallback), and JD-tailored **interview prep** — with graceful local fallbacks when no API key is configured. |

---

## 4. Engineering & Security Highlights

- **Authentication & Instant Session Revocation:** Isolated `HttpOnly` cookies for Users (`itj_token`) and Admins (`itj_admin_token`), paired with **`tokenVersion`** to instantly revoke all active sessions on password change or account lock.
- **Defense-in-Depth Security:** `csrf-csrf` (Double Submit Cookie), multi-layer Rate Limiting (IPv6 `/64` + Upstash Redis atomic `PEXPIRE NX` with Vercel Marketplace `KV_REST_API_URL/TOKEN` fallback, composite `IP + Email` buckets), binary **Magic-Bytes upload validation** (blocking polyglot/malicious PDF JS, WebP compression via `sharp`, **4MB** cap), **AI Security** (CV PII redaction prior to Gemini calls, `<untrusted_data>` isolation, zero-width normalization against guardrail bypasses, output secret/PII scrubber), XSS (`sanitize-html`), NoSQL Sanitize, `hpp`, Pino URL secret redaction, and `helmet` CSP + SRI. *(See [`SECURITY.md`](./SECURITY.md))*
- **Database Optimization (Zero-COLLSCAN on Core Flows):** **ESR-compliant** Compound Indexes, Multikey Indexes for `skills.slug`, TTL Indexes for `AuditLog`/`Otp`, and Aggregation (`$group`) pipelines eliminating N+1 queries.
- **Installable PWA & Mobile UX:** Web App Manifest (`manifest.webmanifest`), Service Worker (`sw.js`) with offline shell (`offline.html`), CSS View Transitions + GPU-composited top navigation progress bar, animated standalone brand splash (`0ms` web LCP impact, CSP-safe without inline styles, `prefers-reduced-motion` + failsafe), iOS startup images, and `?v=` cache-busting for 1-year `immutable` CDN assets.
- **Production-Ready DevOps:** 3-stage multi-stage `Dockerfile` (non-root `node` user, `HEALTHCHECK`, graceful `SIGTERM` shutdown) and GitHub Actions CI running on **Node 22.x**.

<details>
<summary><strong>Deep-dive: Upload hardening &amp; Vietnamese search trade-offs</strong></summary>

- **Upload & Private CV Streaming:** Never trusts client `Content-Type` or file extensions; inspects binary signatures (JPEG/PNG/WebP/`%PDF-` + `%%EOF`), blocks hex-escaped PDF JS (`/#4A#53`), enforces a **4MB** cap matching Vercel Serverless's 4.5MB payload limit, and streams private CVs with `Cache-Control: private, no-store`.
- **Accent-Insensitive Vietnamese Search Trade-off:** Uses `$regex` against a normalized `searchText` field (pre-filtered via Compound Index before FETCH-stage matching) for flexible substring matching where MongoDB `$text` falls short; cleanly upgradable to **MongoDB Atlas Search** at higher scale (documented in [`docs/DECISIONS.md`](./docs/DECISIONS.md)).

</details>

---

## 5. Installation & Quick Start

### Option 1: Docker Compose (Recommended)

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), copy the example environment file, and launch — the app and authenticated MongoDB 7.0 build, connect, and pass healthchecks automatically:

```bash
cp .env.example .env && docker compose up --build -d
```

Open `http://localhost:3000` (Admin CMS: `http://localhost:3000/admin`).

> **Production Note:** `.env.example` defaults to `NODE_ENV=development` for smooth local evaluation. In production, set `NODE_ENV=production` and replace all secrets (`COOKIE_SECRET`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `MONGO_ROOT_PASSWORD`) with values generated via `openssl rand -hex 32` (`src/config/env.js` fails fast if weak defaults are detected in production).

### Option 2: Local Setup (Node.js 22.x)

```bash
# 1. Install dependencies & configure environment
npm install
cp .env.example .env

# 2. Build Tailwind CSS v4 & seed sample data (requires running MongoDB)
npm run build:css
npm run seed          # Standard Vietnamese dataset (or: npm run seed -- --big for 10,000 jobs)

# 3. Start the server
npm run dev           # 4s terminal splash -> neon banner -> nodemon
# or: npm start       # Production mode
```

*(Spin up local MongoDB quickly via `docker compose up -d mongodb`. `mongodb-memory-server` is used solely inside the Jest test suite `npm test`.)*

### Demo Accounts (After running `npm run seed`)

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Employer (Active)** | `employer1@lg-cns-viet-nam.vn` | `12345678aA` | Post jobs, inline CV ATS, interview scheduling, Analytics |
| **Employer (Pending)** | `employer2@fpt-software.vn` | `12345678aA` | Pending approval (blocked from posting jobs) |
| **Candidate** | `candidate1@gmail.com` .. `candidate15@gmail.com` | `12345678aA` | IT profile, PDF CV export, apply, saved jobs & Job Alerts |

> **Superadmin Account:** Never hardcoded in `seed.js`. Run `npm run create-admin` (interactive CLI or `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` env vars) to create one.

---

## 6. Available Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Runs the 4-second terminal splash then starts `nodemon` on port `3000` |
| `npm run vnitjobs` | Launches the interactive 8-effect terminal showcase (`m` menu, `←/→` switch scene, `q` quit) |
| `npm start` | Starts the server in production mode |
| `npm run build:css` | Compiles and minifies Tailwind CSS v4 to `public/assets/css/tailwind.css` |
| `npm run seed` | Seeds standard dataset (`-- --big` generates 10,000 jobs) |
| `npm run benchmark` | Runs MongoDB `explain("executionStats")` benchmarks on 10,000 records |
| `npm run create-admin` | Creates a Superadmin account via interactive CLI |
| `npm test` | Runs all **67 test suites / 754 test cases** (Jest + Supertest) |
| `npm run test:coverage` | Runs Jest with coverage thresholds |
| `npm run test:e2e` | Runs **4 Playwright E2E specs (5 runs)** (Desktop + Mobile Chrome) |
| `npm run lint` | Runs ESLint code quality checks (0 errors) |
| `npm run format` | Auto-formats code with Prettier |

### Terminal Splash Show

`npm run dev` plays a 4-second zero-dependency ANSI TrueColor animation (Windows Terminal ready) before keeping a crisp **VN.ITJOBS** neon header above server logs. Press any key to skip (auto-disabled in CI / non-TTY).

```bash
npm run vnitjobs               # full showcase: m menu, ←/→ switch effect, q quit
npm run vnitjobs -- lua        # jump directly to any effect
npm run vnitjobs -- --list     # list all available effects
```

Supported effects: `mang`, `matrix`, `radar`, `sao`, `lua`, `"cuc quang"`, `ham`, `"phao hoa"`, `auto`.

---

## 7. Automated Testing & Performance

- **Automated Testing:** **754 Jest test cases across 67 test suites** + **4 Playwright E2E specs (5 runs: Desktop + Mobile Chrome)** (`e2e/01-public-browse.spec.js` → `e2e/04-admin-moderation.spec.js`) — covering unit, integration, RBAC, concurrent sessions, PWA/navigation, red-team security (`tests/redteam_security.test.js`, `tests/security_audit.test.js`, `tests/security_infra_fixes.test.js`, `tests/ai_security_hardening.unit.test.js`), and 4-portal QA regressions.
- **Database Benchmarks (10,000 jobs):** Multi-dimensional filters, skill lookups, employer job lists, and candidate CV queries execute via **`IXSCAN` (zero `COLLSCAN`)** at **1–5 ms** core query latency (full report in [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)).
- **CI/CD Pipeline:** Runs `npm audit`, CSS build, ESLint warning ratchet gate, Jest coverage gate on **Node 22.x**, 4 Playwright E2E specs, Docker image build, `/healthz` + `/health` probes, `SIGTERM` clean exit code `0` verification, and post-deploy health checks ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

---

## 8. Directory Structure & Documentation

```text
vn-itjobs/
├── .github/workflows/ci.yml   # CI Pipeline (Node 22.x + E2E + Docker SIGTERM + Deploy health check)
├── docs/
│   ├── REVIEWER_GUIDE.md      # 4-portal review guide & 10-minute walkthrough
│   ├── SPECIFICATIONS.md      # Domain specs, 17 models & portal architecture
│   ├── DECISIONS.md           # Architectural Decision Records (ADRs) & trade-offs
│   ├── PERFORMANCE.md         # 10,000-job benchmark report, Cache TTLs & Index Matrix
│   └── screenshots/           # Terminal APNG & real UI screenshots
├── api/index.js               # Vercel Serverless entrypoint
├── bin/cli.js                 # Official CLI (vn-itjobs search / salary / companies / mcp)
├── e2e/                       # 4 Playwright E2E specs (5 runs: Desktop + Mobile Chrome)
├── public/                    # Static assets, PWA manifest/SW/offline shell, OpenAPI 3.1 spec, llms.txt
├── src/
│   ├── app.js & server.js     # Express app, middlewares, global error handler & graceful shutdown
│   ├── config/                # Zod env validation, DB connection, constants
│   ├── controllers/           # Portal controllers (client, candidate, employer, admin, ai, mcp, sitemap)
│   ├── middlewares/           # Auth, CSRF, Flash, Locals, RateLimit, RequestContext, Upload (4MB)
│   ├── models/                # 17 Mongoose models & Compound/Multikey/TTL/Text indexes
│   ├── routes/                # 5 portal route groups (client, candidate, employer, admin, ai)
│   ├── services/              # Core services (ai/, job/, mail/, storage/, ...)
│   ├── validators/            # Zod schemas & validate.middleware.js
│   └── scripts/               # Seed, Benchmark, Create-admin, Generate OG Image, Terminal Show
├── tests/                     # 67 Jest test suites (754 test cases)
├── views/                     # Pug SSR layouts, pages, admin, partials & mixins
├── SECURITY.md                # Security policy & vulnerability reporting
├── Dockerfile                 # Multi-stage production container (non-root)
└── docker-compose.yml         # App + MongoDB 7.0 orchestration (root auth + healthcheck)
```

---

## 9. Troubleshooting

- **Styles not updating after editing Pug/Tailwind:** Re-run `npm run build:css` (or `npm run watch:css` during development) to rebuild `public/assets/css/tailwind.css`.
- **Startup failure when `NODE_ENV=production`:** `src/config/env.js` blocks weak/default secrets in production — generate fresh secrets with `openssl rand -hex 32` and update `.env`.
- **Docker changes in `.env` or `docker-compose.yml` not applied:** Run `docker compose up --build -d` (use `docker compose down -v` to reset volumes cleanly).
- **Never commit `.env`:** `.env` is gitignored; update `.env.example` whenever adding new environment variables.

---

## 10. Author

<div align="center">

**Nguyễn Gia Kiệt** ([@giakiet22102006](https://github.com/giakiet22102006))

Architecture & Full-Stack Engineering (Backend, SSR Frontend, Database Indexing, Security, AI Integration & DevOps CI/CD).

Licensed under the [MIT License](./LICENSE)

</div>
