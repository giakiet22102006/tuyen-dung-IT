# VN.ITJobs v2 — Trạng Thái Hiện Tại (`STATUS.md`)

- **Nhánh đang phát triển:** `v2` *(nhánh `main` giữ nguyên v1 đang chạy live tại `https://vnitjobs.me`)*
- **Milestone hiện tại:** **M1 — Foundation, Auth, 39-Table DB & Design System** (`done`) → Sẵn sàng chuyển sang **M2 — Job Discovery, SEO, Light Trust & Moderation**
- **Môi trường DB mặc định M1:** Local Docker PostgreSQL 16 (`vn_itjobs_v2`) + tương thích sẵn Supabase Pooler (`6543`) / Direct (`5432`)

## Tiến Độ Milestone 1

| Giai đoạn | Task | Trạng thái | Ghi chú |
|---|---|---|---|
| Pre-Wave | Task 1 — Branch `v2`, `docs/v2/*` & Next.js 16 Scaffold | `done` | Git SSOT, Next.js 16.5.2, TypeScript strict, Tailwind v4, core lib & constants |
| Wave 1 · Track A | Task 2 — 39-Table Drizzle Schema, SQL Migrations & RLS | `done` | 39 bảng PostgreSQL 16, `f_unaccent_vn`, `btree_gist`, verified-domain trigger & RLS bật 39/39 bảng |
| Wave 1 · Track B | Task 3 — Upstash Redis, Resend Mail, Healthchecks, Docker & CI | `done` | `/api/healthz`, `/api/health`, multi-stage `Dockerfile`, graceful `SIGTERM` (`src/instrumentation.ts`), GitHub Actions CI |
| Wave 1 · Track C | Task 4 — `DESIGN.md` Tokens, Fonts, shadcn/ui & App Shells | `done` | Warm canvas `#FAFAF8`, Cobalt `#1D4ED8`, Emerald `#059669`, `Be Vietnam Pro` + `JetBrains Mono`, Copilot drawer `Ctrl+K` |
| Wave 2 · Track D | Task 5 — Better Auth (`uuid`, 2FA, Org 3-Role, `ES256` JWKS), `proxy.ts` & RBAC Guards | `done` | URL-scoped `requireOrgMember`, `requirePlatformAdmin` (2FA enforced), private `X-Robots-Tag: noindex, nofollow` |
| Wave 2 · Track E | Task 6 — Idempotent Vietnamese IT Seed Data | `done` | 44 skills, 6 users, 6 accounts, 1 2FA admin, 3 orgs, 4 members, 10 jobs, 70 pipeline stages, 5 collaborators |
| Wave 3 | Task 7 — Auth UI, 2FA Setup, Workspace Switcher & Team Invite UI | `done` | `/auth/sign-in`, `/auth/sign-up`, `/auth/2fa`, `/candidate/settings/security`, `/workspace/[orgSlug]/team` & invite accept |
| Wave 3 Final Gate | Task 8 — Playwright E2E, Full Verification & M1 Acceptance | `done` | Tất cả gate M1 & Docker smoke test đạt exit `0` |

## Bằng Chứng Nghiệm Thu Milestone 1 (Verified Gate)

- `pnpm lint:ci` (`eslint . --max-warnings=0`): **PASS** (exit `0`, 0 errors, 0 warnings)
- `pnpm typecheck` (`tsc --noEmit`): **PASS** (exit `0`)
- `pnpm db:migrate` (`drizzle-kit migrate`): **PASS** (exit `0`)
- `pnpm db:seed` (chạy 2 lần liên tiếp): **PASS** (exit `0`, idempotent tuyệt đối: `skills: 44, users: 6, accounts: 6, twoFactors: 1, organizations: 3, members: 4, companyTrustMetrics: 2, candidateProfiles: 2, jobs: 10, jobSkills: 41, jobScreeningQuestions: 5, jobPipelineStages: 70, jobCollaborators: 5`)
- `pnpm test:ci` (`vitest run`): **PASS** (exit `0`, **7/7 test files**, **33/33 tests** unit + PostgreSQL 16 integration)
- `pnpm build` (`next build`): **PASS** (exit `0`, 13/13 static pages, standalone output, 0 warnings)
- `pnpm test:e2e` (`playwright test`): **PASS** (exit `0`, **5/5 flows**: Landing/SEO/Copilot/Redirects, Auth Sign-Up/Reload/Sign-Out/Sign-In, 2FA TOTP Setup & Challenge, Admin 2FA Guard & `noindex`, Employer Team Invite & Multi-Tenant URL Isolation)
- Docker Production Smoke (`docker build -t vn-itjobs-v2:m1 .` on network `tuyen-dung-it_default`, port `3001:3000`):
  - `GET /api/healthz`: `200` `{"status":"ok","version":"2.0.0-m1"}`
  - `GET /api/health`: `200` `{"status":"ok","database":"connected","redis":"memory-fallback"}`
  - `docker stop -t 10`: graceful `SIGTERM` exit code **`0`**
