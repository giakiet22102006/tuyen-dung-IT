# VN.ITJobs v2 — Trạng Thái Hiện Tại (`STATUS.md`)

- **Nhánh đang phát triển:** `v2` *(nhánh `main` giữ nguyên v1 đang chạy live tại `https://vnitjobs.me`)*
- **Milestone hiện tại:** **M1 — Foundation, Auth, 39-Table DB & Design System** (`in_progress`)
- **Môi trường DB mặc định M1:** Local Docker PostgreSQL 16 (`vn_itjobs_v2`) + tương thích sẵn Supabase Pooler (`6543`) / Direct (`5432`)

## Tiến Độ Milestone 1

| Giai đoạn | Task | Trạng thái | Ghi chú |
|---|---|---|---|
| Pre-Wave | Task 1 — Branch `v2`, `docs/v2/*` & Next.js 16 Scaffold | `in_progress` | Đang khởi tạo Git SSOT, scaffold Next.js 16 + core lib |
| Wave 1 · Track A | Task 2 — 39-Table Drizzle Schema, SQL Migrations & RLS | `pending` | Chờ Task 1 hoàn tất |
| Wave 1 · Track B | Task 3 — Upstash Redis, Resend Mail, Healthchecks, Docker & CI | `pending` | Chờ Task 1 hoàn tất |
| Wave 1 · Track C | Task 4 — `DESIGN.md` Tokens, Fonts, shadcn/ui & App Shells | `pending` | Chờ Task 1 hoàn tất |
| Wave 2 · Track D | Task 5 — Better Auth (`uuid`, 2FA, Org 3-Role, `ES256` JWKS), `proxy.ts` & RBAC Guards | `pending` | Chờ merge Wave 1 |
| Wave 2 · Track E | Task 6 — Idempotent Vietnamese IT Seed Data | `pending` | Chờ merge Wave 1 |
| Wave 3 | Task 7 — Auth UI, 2FA Setup, Workspace Switcher & Team Invite UI | `pending` | Chờ merge Wave 2 |
| Wave 3 Final Gate | Task 8 — Playwright E2E, Full Verification & M1 Acceptance | `pending` | Chờ Task 7 hoàn tất |
