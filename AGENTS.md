# VN.ITJobs — Workspace Engineering & Anti-Regression Rules

Project-specific guardrails for `Tuyen-dung-IT` (Express + Pug + Mongoose + Vercel Serverless + GitHub Actions CI). Apply these on every bugfix, refactor, and new feature in this repo.

## 1. Single Source of Truth Invariants
- **Active Job Visibility Filter:** Every public/candidate/analytics/talent-pool query that displays or counts active jobs MUST share a single helper filter (e.g., `status: "active"`, `isDraft: { $ne: true }`, `employerActive: { $ne: false }`, and non-expired `deadline`). Never hand-roll partial filters in individual controllers (`saved-jobs`, `followed-companies`, `analytics`, `salary`, `talent-pool`).
- **Upload Limits Sync:** File size limits (e.g., CV max `4MB` for Vercel serverless body limits) must come from one shared config constant used by both Multer middleware and `res.locals` passed to Pug/client JS. Never hardcode conflicting limits in `public/assets/js/*`.
- **HTML Sanitize vs Escape Contract:** Never double-escape content between services and templates. Decide explicitly per field:
  - Plain-text fields (rejection notes, interview notes rendered in emails): store plain text or decode to plain text once, and let `emailTemplates.js` run `escapeHtml()` once.
  - Rich HTML fields: sanitize once with `sanitizeHtml()` and do NOT pass through `escapeHtml()` again.
- **Employer Reactivation Safety:** Admin actions (`approve`, `unban`, `restore`) must NOT blindly reactivate jobs that the employer manually paused or whose `deadline` has already passed.

## 2. Security, RBAC & Serverless Guardrails
- **Cross-Router RBAC Check:** Whenever adding or modifying an Employer/Admin endpoint—even under shared routers like `src/routes/ai.route.js` or `src/routes/api.route.js`—verify `requireEmployerAdmin` (not just `requireEmployerAuth`), CSRF protection, and rate limiting.
- **No Unawaited Side Effects on Vercel Serverless:** Never fire-and-forget async I/O (`deleteFile`, `deleteOldJobImages`, `viewsCount`, Sentry flush) in serverless request handlers; always `await` (or `Promise.allSettled`) before responding so Vercel does not freeze/kill the lambda mid-flight.
- **Storage Cleanup Parity:** Any file deletion helper must clean up both local/MongoDB `StoredFile` and Cloudinary assets when `STORAGE_DRIVER=cloudinary`.

## 3. Schema & UI Contract Guardrails
- **Round-Trip Payload Verification:** Because this codebase is plain JS + Pug (no TypeScript), any change to a form or client JS payload (`candidate-it-profile.js`, `create-jobs.pug`, `edit-jobs.pug`, `feedback-widget.js`) MUST be checked end-to-end across:
  1. Client JS / Pug field names & submit button `name/value` (watch `data-disable-on-submit` dropping `saveMode`),
  2. Controller mapping & Zod validation,
  3. Mongoose schema & downstream consumers (PDFKit, `searchText` index rebuild on skill rename, Gemini `chatHistory` turn structure).

## 4. Verification & Release Freeze Gate
- **Fix-the-Class Before Committing:** After fixing any defect, grep the entire repo for the same pattern (`deleteFile(`, `/jobs?`, `requireEmployerAuth`, `escapeHtml`, `deadline`, etc.) and close sibling occurrences in the same PR.
- **Minimum Core E2E Flows (`npm run test:e2e`):** Keep real browser Playwright coverage on the 5 critical user journeys:
  1. Guest job search by skill → job detail → job alert subscribe.
  2. Candidate IT Profile save (with work experience dates) → reload persistence → PDF download.
  3. Employer create job (`draft` & `publish` `saveMode`) → review CV & schedule interview.
  4. Admin rename skill (verify link & search) + ban/unban employer (verify paused/expired jobs stay inactive).
  5. AI Chatbot multi-turn conversation (verify no duplicate `role: "user"` payload).
- **Release Gate:** Before declaring a wave done, run `npm run lint:ci`, `npm test`, and relevant E2E tests. Once `P0 = 0`, `P1 = 0`, and CI (`lint`, `coverage`, `e2e`, `docker`) is green, freeze the release and stop broad re-audits until new features or real user/Sentry issues arrive.
