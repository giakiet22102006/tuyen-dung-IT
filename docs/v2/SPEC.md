# Bản Thiết Kế Nghiệp Vụ Sâu & Kiến Trúc Toàn Diện — VN.ITJobs v2 *(Bản Chốt Chính Thức — Phase 1 Free Beta)*

Tài liệu đặc tả đã chốt cho đợt đại tu toàn diện **VN.ITJobs v2** — nâng cấp từ bản v1 (Express + Pug + MongoDB đang chạy live tại `https://vnitjobs.me` trên nhánh `main`) sang nền tảng tuyển dụng IT cộng đồng + **Mini-ATS thực chiến** trên nhánh `v2`.

> [!IMPORTANT]
> **Nguyên trạng nhánh `main`:** Không có file mã nguồn nào trên nhánh `main` bị sửa. Nhánh `main` giữ nguyên chạy live cho `vnitjobs.me`. Toàn bộ VN.ITJobs v2 được phát triển trên nhánh `v2` với tổng cộng **39 bảng vật lý PostgreSQL** (33 bảng nghiệp vụ + 6 bảng Better Auth, bao gồm `two_factors` bắt buộc cho plugin `twoFactor()`).

---

## 0. Mục Tiêu, Phạm Vi Đã Chốt & Trade-offs

### 0.1. Định hướng Phase 1: Deep Core — 100% Free Beta Cộng Đồng (Chưa Thương Mại Hóa)
- **Mục tiêu:** Vận hành **miễn phí 100%** cho cộng đồng dev & HR thật tại `vnitjobs.me`, tối ưu SEO Google Jobs để kéo traffic tự nhiên, đồng thời đạt chiều sâu nghiệp vụ & chất lượng kỹ thuật chuẩn Production. **Kiến trúc tách sạch biên** để khi có traction ở Phase 2 chỉ cần cắm thêm module Billing/PayOS mà không phải đập lại DB.
- **Chi phí hạ tầng Phase 1:** **\$0/tháng** (hợp lệ hoàn toàn với ToS phi thương mại của **Vercel Hobby**, **Supabase Free**, **Upstash Redis Free**, **GitHub Actions Cron Free**, **Resend Free**, **Gemini API Free Tier**).
- **4 Trụ cột cốt lõi (Deep Core):**
  1. **IT Job Discovery & Organic SEO:** Lọc sâu tech stack, lương Gross/Net chuẩn luật 2026, chỉ số phản hồi CV công khai 90 ngày, Programmatic SEO & Google Jobs JSON-LD.
  2. **Candidate Smart Profile, Multi-CV Vault & Privacy:** Tối đa 5 bản CV, so khớp JD–CV kèm 3 gợi ý sửa thực tế trước khi nộp, 1-Click Apply, timeline chống "hố đen", đổi CV tại chỗ / rút đơn + cooldown 30 ngày, ẩn chính xác khỏi công ty hiện tại (theo ID + domain), **Opt-in Talent Pool** (chỉ lộ SĐT/Email khi ứng viên bấm Đồng ý).
  3. **Mini-ATS 3 Cấp + Self-Scheduling + Blind Scorecard + Chat 1-1 + Timed Offer:** Phân quyền thực chiến (`Company Admin` / `HR Recruiter` / `Hiring Manager-Interviewer`), Screening Questions (có Knockout), pipeline tùy biến, đặt lịch nhiều vòng hỗ trợ Panel Interview chống double-booking, Scorecard chống hiệu ứng mỏ neo, Chat 1-1 Realtime, Offer có thời hạn tự đóng tin khi đủ Headcount.
  4. **Light Trust Verification, Anti-Spam Quota & AI Thực Chiến Khóa Domain:** Xác thực domain email công ty (`Verified Domain`) + Admin duyệt trước khi lên sóng + quota chống spam miễn phí + bộ 4 tính năng AI Gemini che PII & khóa chặt trong phạm vi tuyển dụng IT.
- **Ngoài phạm vi Phase 1 (để Phase 2):** Thanh toán PayOS/VietQR/Stripe, Ví Credit & Sổ cái tiền, Gói tin trả phí / Featured / Urgent, tích hợp API Casso IDKit KYC doanh nghiệp, ETL dữ liệu từ MongoDB v1 (vì DB v1 chỉ là dữ liệu seed/demo → dựng mới sạch hoàn toàn trên PostgreSQL), Blog biên tập nâng cao (giữ `/blog` làm trang landing gọn tránh 404), Company Reviews chuyên sâu, Salary Benchmark crowdsourced, đa ngôn ngữ `en` (kiến trúc đã i18n-ready), Google Calendar 2-way sync.

### 0.2. Các phương án kiến trúc đã cân nhắc
| Phương án | Điểm mạnh | Trade-off / Lý do chọn hoặc loại |
|---|---|---|
| **Chọn: Next.js 16 (App Router) + TS + PostgreSQL (Supabase/Neon) + Drizzle + Better Auth + Supabase Realtime** | 1 repo Modular Monolith gọn; SSR/SEO chuẩn Google Jobs; PostgreSQL ACID xử lý Anti-double-booking, Quota, Offer Headcount cực chắc; Realtime chạy mượt không cần giữ WebSocket trên serverless. | Thiết kế mới data layer sang SQL (rất đáng vì bản chất ATS là dữ liệu quan hệ chặt, cũng không cần viết ETL vì v1 chỉ là demo data). |
| *Loại:* Monorepo `apps/web` (Next.js) + `apps/api` (NestJS) + Postgres | Tách tầng theo kiểu doanh nghiệp lớn. | Phải duy trì 2 deployment; backend Free Tier (Render/Railway) bị cold-start ngủ đông làm UX chậm. |
| *Loại:* Next.js + giữ MongoDB Atlas | Quen tay từ v1. | RBAC 3 cấp, chống trùng lịch Panel Interview (`btree_gist`) và lọc Talent Pool `NOT EXISTS` phức tạp & kém chặt hơn Postgres nhiều. |

---

## 1. 10 Rủi Ro Thực Chiến & Lỗi V1 Đã Giải Quyết Từ Móng

> [!WARNING]
> Toàn bộ 10 điểm trọng yếu về pháp lý, bảo mật, concurrency và lỗi thật tồn tại ở v1 đều được khóa bằng thiết kế cứng trước khi viết dòng code đầu tiên.

1. **Vận hành \$0 Hợp Lệ & Nhắc Lịch PV Cận Giờ Trên Vercel Hobby:**
   - Vì Phase 1 **phi thương mại 100%** (không thu phí/không gắn PayOS), chạy trên **Vercel Hobby (\$0)** hoàn toàn hợp lệ theo ToS.
   - Vercel Hobby chỉ cho 1 Vercel Cron/ngày → dùng **Vercel Cron (02:00 UTC hằng ngày)** cho các việc định kỳ ngày (Job Alerts, Auto-Close hết hạn, Trust Metrics 90 ngày, PDPL Auto-Purge) và **GitHub Actions scheduled workflow miễn phí (`*/30 * * * *`)** gọi `POST /api/cron/interview-reminders` kèm `Authorization: Bearer $CRON_SECRET` để nhắc lịch PV cận giờ (24h & 2h trước PV, có cột `reminder_*_sent_at` chống gửi trùng).
   - *Ngưỡng mở rộng Free Tier:* Theo dõi tại 70% của 500MB Supabase Free (`350MB` → chuyển Neon Free/nâng cấp) và chuyển CV sang Cloudflare R2 (10GB, \$0 egress) nếu lưu lượng tải CV vượt 5GB/tháng.
2. **Luật Bảo Vệ Dữ Liệu Cá Nhân 91/2025/QH15 (Điều 25) & Gemini Free Tier Privacy:**
   - Điều 25 Luật 91/2025/QH15 (hiệu lực 01/01/2026) yêu cầu sự đồng ý rõ ràng khi thu thập CV và **bắt buộc xóa/hủy CV của ứng viên không trúng tuyển** sau kỳ tuyển dụng trừ khi có thỏa thuận lưu trữ riêng.
   - Tài liệu Gemini API xác nhận **Free Tier có `Used to improve our products = Yes`** (chỉ Paid Tier là `No`).
   - *Thiết kế v2 (Phase 1 \$0 minh bạch tuyệt đối):*
     - Luôn chạy `redactCvPii()` **cắt sạch SĐT, Email, Địa chỉ, CCCD, Tên thật, link cá nhân nhạy cảm** trước khi gửi nội dung kỹ năng/kinh nghiệm sang Gemini.
     - Mọi tính năng AI đều là **tùy chọn (opt-in)** kèm checkbox `ai_cv_processing` và thông báo minh bạch trong UI (ứng viên có thể nộp đơn bình thường không cần dùng AI).
     - Ghi nhận sự đồng ý append-only trong `data_consent_logs`, checkbox `cv_retention_consent`, chạy **PDPL Auto-Purge** tự hủy CV snapshot của đơn rớt/rút sau 30 ngày nếu không consent (chỉ giữ metadata ẩn danh cho cooldown 30 ngày & Trust Metrics), kế thừa luồng `export-data` & `delete-account` từ v1.
     - *Sẵn sàng Phase 2:* Khi chuyển sang thương mại hóa, chỉ cần bật Gemini Paid Tier + đặt `store: false` ở 1 chỗ cấu hình duy nhất.
3. **Cầu Nối Better Auth ↔ Supabase Realtime (`HS256` legacy & lỗi crash `auth.uid()`):**
   - Better Auth mặc định sinh `user.id` là chuỗi text ngẫu nhiên, còn `auth.uid()` của Supabase ép kiểu `uuid` → crash runtime. Supabase 2026 dùng Asymmetric Signing Keys / Custom OIDC JWKS (`RS256`/`ES256`).
   - *Thiết kế v2:* Ép `advanced.database.generateId: "uuid"` trên Better Auth + bật plugin `jwt()` (`ES256`, phơi `/.well-known/jwks.json`) đăng ký làm **Custom OIDC Provider** trên Supabase. RLS `realtime.messages` chỉ mở **`SELECT`** (client read-only); mọi tin nhắn và thao tác lịch đi qua Server Action → Postgres → Server Broadcast bằng Service Role.
4. **Concurrency & Panel Interview Trong Self-Scheduling:**
   - Chia sẻ chung 1 pool lịch trống của Tech Lead cho 2 ứng viên A & B mà "nhả các slot còn lại của A về `open`" trên bảng slot gốc sẽ **vô tình hủy lịch đã đặt của B**. Tuyển IT còn thường có **Panel Interview** (≥ 2 interviewer cùng ngồi 1 vòng).
   - *Thiết kế v2:* Tách 3 bảng `interviewer_availability_slots` (`EXCLUDE USING gist`) → `interview_slot_options` → `interview_slot_option_locks`. Khi ứng viên chọn slot: khóa toàn bộ interviewer slots liên quan theo thứ tự tăng dần **`ORDER BY id ASC FOR UPDATE`** (chống deadlock), chỉ đổi `superseded` trên options cùng round và `taken_by_other` trên options của round khác dùng chung slot; hỗ trợ `min_notice_hours` và `invitation_expires_at`.
5. **Bẫy Multi-Tab `activeOrganizationId`:** Better Auth lưu `activeOrganizationId` trên bản ghi `session` dùng chung giữa các tab, dễ gây ghi đè ngữ cảnh khi mở song song 2 công ty hoặc vừa tìm việc vừa duyệt CV.
   - *Thiết kế v2:* Dùng **URL-Scoped Tenant Routing (`/workspace/[orgSlug]/...`)** làm nguồn chân lý duy nhất; mọi Server Component/Action đều xác thực `(userId, orgSlug)` trực tiếp với bảng `members` (và `job_collaborators` cho `hiring_manager`).
6. **Light Trust Verification & Chống Chiếm Đoạt Domain (`Verified Domain`):**
   - Công ty xác thực độ tin cậy theo 2 lớp:
     1. **Admin duyệt công ty & tin** (`verification_status = 'verified'`) trước khi tin lên sóng (MST nhập tùy chọn để Admin đối chiếu thủ công khi cần).
     2. **Xác thực Email Domain công ty (`Verified Domain`):** Gửi OTP tới email doanh nghiệp, chặn danh sách free webmail (`gmail.com`, `yahoo.com`, `outlook.com`, `icloud.com`, `hotmail.com`, `proton.me`, v.v.) và **ràng buộc 1 domain chỉ thuộc 1 organization** đang hoạt động (`deleted_at IS NULL`) bằng trigger `pg_advisory_xact_lock` (chống giả mạo công ty lớn như `fpt.com`, `vng.com.vn`).
7. **Anti-Abuse Phi Thương Mại (Free Job Quota + Opt-In Talent Pool):**
   - *Chống spam đăng tin & trò pause-swap:* Mỗi công ty `verified` có quota miễn phí mặc định **`5` active jobs** cùng lúc **VÀ** tối đa **`10` lượt publish trong 30 ngày** (Admin có thể nới riêng theo từng công ty). Tin đã publish > `48h` hoặc đã có ứng viên bị khóa đổi sang vai trò khác.
   - *Chống cào data & spam dev trong Talent Pool:* Áp dụng **Opt-in Invite (`talent_invites`)**: HR chỉ thấy hồ sơ ẩn danh/ẩn liên hệ của ứng viên bật `open_to_work` và không chặn công ty; được gửi tối đa **`10` lời mời/ngày/công ty** kèm tin tuyển dụng cụ thể; **cooldown `30` ngày** nếu ứng viên từ chối/hết hạn (`14` ngày). Chỉ khi **Ứng viên bấm Đồng ý** mới lộ Email/SĐT và mở luồng ứng tuyển + Chat 1-1.
8. **Luật Lương, Thuế TNCN & Bảo Hiểm Việt Nam 2026:** Phiên bản hóa theo `effective_from`:
   - Giảm trừ gia cảnh **15,5 triệu / 6,2 triệu**, biểu thuế **5 bậc** (`≤10M: 5%`, `10–30M: 10%`, `30–60M: 20%`, `60–100M: 30%`, `>100M: 35%`) theo Luật 109/2025/QH15 & NQ 110/2025/UBTVQH15.
   - Lương tối thiểu vùng mới (NĐ 293/2025/NĐ-CP từ 01/01/2026): **5,31tr / 4,73tr / 4,14tr / 3,70tr**.
   - Lương cơ sở mới (NĐ 161/2026/NĐ-CP từ 01/07/2026): **2,53 triệu** → trần BHXH/BHYT **50,6 triệu**.
9. **5 Lỗi Thật Ở Codebase v1 Đã Loại Bỏ Triệt Để:**
   - Gỡ `X-Robots-Tag: noindex, nofollow` toàn site ở `vercel.json`.
   - Sửa RBAC cho phép `recruiter` tạo/sửa tin & dùng AI JD.
   - Tách `lifecycle_state = 'offer_declined'` khỏi `rejected`.
   - Bỏ đặt mật khẩu team thô & cho phép 1 `User` tham gia nhiều `organizations`.
   - Thống nhất domain duy nhất `vnitjobs.me` (xóa hoàn toàn `vn-itjobs.com`).
10. **Chi Tiết SDK Gemini & Di Sản v1 Cần Bảo Toàn:**
    - Trên `gemini-3.8-flash`, **`thinking_level: "minimal"` gây lỗi** (chỉ dùng `low | medium | high`); structured output truyền qua `response_format`; cô lập `Uint8Array` chống lỗi slab-pool `pdf-parse` và tái sử dụng `ai_analysis_cache`.
    - Bảo toàn: Saved Jobs, Job Alerts (guest + user), Followed Companies, CSV Export chống Excel Formula Injection, PDFKit Unicode tiếng Việt, Agent Readiness suite (`RFC 9727`, `ARD`, `Agent Skills`, `/.well-known/search`, `MCP`, `Link` header, `Content-Signal`), PWA.

---

## 2. Kiến Trúc Tổng Thể & Sơ Đồ Hệ Thống

```mermaid
flowchart TD
  Client["Trình duyệt (Candidate / HR / Hiring Manager / Admin)"]
  Proxy["Next.js 16 proxy.ts (Auth Gate, CSP, Tenant Guard)"]
  App["Next.js 16 App Router (RSC + Server Actions + Route Handlers)"]
  Auth["Better Auth (UUID, 2FA, Org 3-Role, JWT JWKS ES256)"]
  DB[("PostgreSQL 16+ / Drizzle ORM (Supavisor Pooler 6543, unaccent, pg_trgm, btree_gist)")]
  Redis[("Upstash Redis (Rate Limit, Anti-Spam, Stats Cache)")]
  Storage["Supabase Storage (Private CV Bucket + Signed URLs)"]
  RT["Supabase Realtime (Private Broadcast, Custom OIDC JWKS, Client SELECT-only)"]
  AI["Google Gemini Interactions API (3.5-flash-lite & 3.8-flash, redactCvPii)"]
  Cron["GitHub Actions Cron (30m PV Reminder) + Vercel Daily Cron (Alerts/PDPL/Trust)"]
  Mail["Resend / Brevo (OTP, .ics Calendar, Alerts, Invites, Offer)"]

  Client --> Proxy --> App
  Client -. "Subscribe Private Channel (15m ES256 JWT)" .-> RT
  App --> Auth --> DB
  App --> DB
  App --> Redis
  App --> Storage
  App -- "Server Broadcast (Service Role)" --> RT
  App --> AI
  App --> Mail
  Cron -- "Bearer CRON_SECRET" --> App
```

| Tầng | Công nghệ lựa chọn | Ghi chú vận hành & bảo mật |
|---|---|---|
| **Web App / SSR / SEO** | Next.js 16 (App Router, React 19, TS strict, `proxy.ts`) | Tailwind CSS v4 + shadcn/ui + Zod v4 + `lucide-react`; chạy hợp lệ trên Vercel Hobby (\$0). |
| **Database & ORM** | PostgreSQL 16+ (Supabase / Neon / Docker local) + Drizzle ORM | Runtime nối Supavisor Transaction Pooler `6543` (`prepare: false`); Migration nối Direct `5432`. |
| **Identity & Multi-Org** | Better Auth (`organization`, `createAccessControl`, `twoFactor`, `emailOTP`, `jwt`) | `generateId: "uuid"`, URL-scoped `/workspace/[orgSlug]`, Admin cô lập `/admin/*` bắt buộc 2FA. |
| **Storage & Realtime** | Supabase Storage (Private Bucket CV) + Supabase Realtime | Signed URL ngắn hạn (60–180s, `Cache-Control: private, no-store`); Realtime Private Broadcast client chỉ đọc. |
| **Cron, Rate Limit & Mail** | GitHub Actions (`*/30`) + Vercel Daily Cron + Upstash Redis + Resend | Sliding-window rate limit + SPF/DKIM/DMARC cho `vnitjobs.me`. |
| **AI Suite** | `@google/genai` **Interactions API** | `gemini-3.5-flash-lite` & `gemini-3.8-flash` + `redactCvPii()` + `ai_analysis_cache` + 3-layer Domain Guardrail. |

---

## 3. Ma Trận Phân Quyền RBAC (Unified Identity + 3-Tier Workspace)

Một tài khoản `User` duy nhất có thể đồng thời quản lý **Candidate Vault (`/candidate/*`)** và làm thành viên ở 1 hoặc nhiều công ty (**`/workspace/[orgSlug]/*`**). Khi nghỉ việc ở công ty, chỉ thu hồi bản ghi `members` — tài khoản cá nhân giữ nguyên.

| Chức năng | Guest | Candidate | `hiring_manager` *(Job-scoped)* | `recruiter` (HR) | `company_admin` / `owner` | Platform `admin` / `superadmin` |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Tìm việc, xem công ty, Public Trust Metrics, máy tính Gross↔Net 2026 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Multi-CV Vault (≤5 CV), Pre-Apply Fit, 1-Click Apply, Saved/Alerts/Follow | ❌ | ✅ | ✅ *(hồ sơ cá nhân)* | ✅ *(cá nhân)* | ✅ *(cá nhân)* | ❌ |
| Đổi CV (`stage = applied`), Rút đơn, Chọn slot PV, Chat 1-1, Phản hồi Offer & Lời mời Talent Pool | ❌ | ✅ *(của mình)* | ❌ | ❌ | ❌ | ❌ |
| Hồ sơ công ty, Xác thực `Verified Domain`, Quản lý thành viên | ❌ | ❌ | ❌ | ❌ | ✅ | 👁️ *(Duyệt/khóa công ty)* |
| Tạo/sửa/tạm dừng Job *(trong Free Quota)*, AI JD Assistant, Screening Questions, Pipeline | ❌ | ❌ | ❌ | ✅ | ✅ | 👁️ *(Duyệt/ẩn tin)* |
| Xem đơn ứng tuyển, CV PDF, AI Screening & 5-Question Interview Kit | ❌ | ❌ | ✅ *(chỉ job trong `job_collaborators`)* | ✅ *(toàn org)* | ✅ *(toàn org)* | 👁️ *(Audit/Report)* |
| Chuyển vòng ATS, gửi lời mời chọn slot PV, chat 1-1, gửi/rút Offer | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |
| Mở lịch trống của bản thân & chấm **Scorecard độc lập** | ❌ | ❌ | ✅ *(job được gán)* | ✅ *(nếu chấm)* | ✅ *(nếu chấm)* | ❌ |
| Talent Pool ẩn danh → gửi **Opt-in Invite** *(10 lượt/ngày/org)* | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |
| Xuất CSV ATS (chống Excel Formula Injection) | ❌ | ❌ | ❌ | ❌ *(tùy bật)* | ✅ | ❌ |
| Duyệt Công ty/Job, Quản lý Skills, Nới Quota org, Audit Logs, PDPL Ops | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ *(Superadmin quản trị Admin)* |

---

## 4. Thiết Kế Cơ Sở Dữ Liệu PostgreSQL + Drizzle ORM (39 Bảng Vật Lý: 33 Nghiệp Vụ + 6 Better Auth)

Toàn bộ khóa chính là `uuid` (`gen_random_uuid()`), thời gian `timestamptz`, enum lưu chuỗi tiếng Anh bất biến. Toàn bộ 39 bảng bật `ENABLE ROW LEVEL SECURITY` (default-deny cho PostgREST `anon`/`authenticated` trên Supabase). *(Loại bỏ hoàn toàn 5 bảng billing/KYC chưa dùng ở Phase 1: `credit_wallets`, `credit_ledger_entries`, `payment_orders`, `pricing_configs`, `tax_lookup_cache`.)*

### 4.1. Identity — Chuẩn Better Auth (6 bảng)
1. **`users`**: `id`, `email UNIQUE`, `email_verified`, `name`, `avatar_url`, `phone`, `platform_role ('user'|'admin'|'superadmin')`, `two_factor_enabled`, `banned_at`, `ban_reason`, `deleted_at`, `created_at`, `updated_at`.
2. **`sessions`**: chuẩn Better Auth (kèm `active_organization_id` nullable tương thích plugin `organization()`, ứng dụng không dùng làm nguồn phân quyền).
3. **`accounts`**: chuẩn Better Auth (Email/Password + Google OAuth).
4. **`verifications`**: chuẩn Better Auth (OTP xác thực email, `Verified Domain` OTP, reset password).
5. **`jwks`**: chuẩn Better Auth plugin `jwt()` (`ES256` cho Supabase Realtime Custom OIDC).
6. **`two_factors`**: chuẩn Better Auth plugin `twoFactor()` (`id`, `secret`, `backup_codes`, `user_id FK -> users.id ON DELETE CASCADE`) — bắt buộc cho TOTP 2FA của Platform Admin & Candidate.

### 4.2. Workspace & Light Trust (4 bảng)
7. **`organizations`**: `id`, `name`, `slug UNIQUE`, `previous_names text[]`, `logo_url`, `metadata`, `website_url`, `city_slug`, `address`, `google_maps_url`, `company_model ('product'|'outsourcing'|'startup'|'enterprise')`, `company_size ('1_49'|'50_149'|'150_499'|'500_999'|'1000_plus')`, `working_time`, `overtime_policy`, `description_html`, `verification_status ('unverified'|'pending'|'verified'|'rejected'|'suspended')`, `tax_code` *(tùy chọn)*, `verified_email_domains text[] DEFAULT '{}'`, `verified_at`, `verified_by_user_id`, `free_active_job_limit int DEFAULT 5`, `free_monthly_publish_cap int DEFAULT 10`, `daily_talent_invite_cap int DEFAULT 10`, `banned_at`, `ban_reason`, `deleted_at`, `created_at`.
   - *Domain uniqueness guard:* Trigger `trg_organizations_unique_verified_domains` dùng `pg_advisory_xact_lock(hashtext(d))` (lock theo thứ tự `ORDER BY d ASC` chống deadlock) đảm bảo 1 domain trong `verified_email_domains` không trùng chéo giữa 2 `organizations` đang hoạt động (`deleted_at IS NULL`).
8. **`members`**: `id`, `organization_id FK`, `user_id FK`, `role ('owner'|'company_admin'|'recruiter'|'hiring_manager')`, `work_email`, `work_email_domain`, `work_email_verified_at`, `created_at`. `UNIQUE (organization_id, user_id)`.
9. **`invitations`**: `id`, `organization_id FK`, `email`, `role`, `token_hash`, `status ('pending'|'accepted'|'expired'|'revoked')`, `invited_by`, `expires_at`.
10. **`company_trust_metrics`**: `organization_id PK FK`, `total_apps_90d`, `responded_apps_14d_90d`, `response_rate_90d numeric(5,2)`, `median_response_hours_90d numeric(6,1)`, `sample_qualified bool` (`>= 5` đơn trong 90 ngày), `computed_at`.

### 4.3. Skill Taxonomy, Jobs & SEO (6 bảng)
11. **`skills`**: `id`, `name`, `canonical_slug UNIQUE`, `category ('language'|'framework'|'database'|'cloud_devops'|'ai_data'|'mobile'|'qa'|'architecture'|'other')`, `aliases text[]`, `is_featured_seo bool`, `jobs_count_cached int`.
12. **`jobs`**: `id`, `organization_id FK`, `created_by_user_id FK`, `title`, `slug UNIQUE`, `level ('intern'|'fresher'|'junior'|'middle'|'senior'|'lead'|'manager')`, `working_form ('onsite'|'hybrid'|'remote')`, `city_slug`, `address`, `salary_currency ('VND'|'USD')`, `salary_type ('gross'|'net')`, `salary_min bigint`, `salary_max bigint`, `is_negotiable bool`, `salary_min_vnd_gross_equiv bigint`, `salary_max_vnd_gross_equiv bigint`, `benefits text[]`, `description_html`, `headcount int DEFAULT 1 CHECK >= 1`, `hired_count int DEFAULT 0 CHECK >= 0`, `status ('draft'|'pending_moderation'|'published'|'paused'|'closed_filled'|'closed_expired'|'closed_manual'|'rejected_moderation')`, `paused_by_employer bool DEFAULT false`, `moderation_reason`, `published_at`, `first_published_at`, `deadline_at`, `views_count int DEFAULT 0`, `content_hash text`, `search_vector tsvector GENERATED ALWAYS AS (...) STORED`, `search_text_norm text GENERATED ALWAYS AS (f_unaccent_vn(...)) STORED`, `deleted_at`, `created_at`, `updated_at`.
    - **Hàm chuẩn hóa tiếng Việt IMMUTABLE cho FTS + Trigram:**
      ```sql
      CREATE OR REPLACE FUNCTION public.f_unaccent_vn(text)
      RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
        SELECT translate(lower(public.unaccent('public.unaccent', $1)), 'đ', 'd');
      $$;
      ```
    - **Indexes:** `GIN(search_vector)`, `GIN(search_text_norm gin_trgm_ops)`, B-Tree `(status, working_form, city_slug, level, published_at DESC) WHERE deleted_at IS NULL`, B-Tree `(salary_max_vnd_gross_equiv DESC) WHERE status = 'published'`, B-Tree `(organization_id, first_published_at DESC)`.
13. **`job_skills`**: `job_id FK`, `skill_id FK`, `requirement_type ('must_have'|'nice_to_have')`, `PRIMARY KEY (job_id, skill_id)`. Index ngược `(skill_id, requirement_type, job_id)`.
14. **`job_screening_questions`**: `id`, `job_id FK`, `sort_order`, `question_text`, `answer_type ('yes_no'|'single_choice'|'short_text'|'number')`, `options_json`, `is_required`, `is_knockout`, `knockout_expected_answer`.
15. **`job_pipeline_stages`**: `id`, `job_id FK`, `name`, `stage_type ('applied'|'screening'|'interview'|'offer'|'hired'|'rejected'|'withdrawn')`, `sort_order`, `is_system_locked bool`.
16. **`job_collaborators`**: `job_id FK`, `user_id FK`, `role ('hiring_manager'|'interviewer'|'lead_recruiter')`, `PRIMARY KEY (job_id, user_id)`.

### 4.4. Candidate Multi-CV Vault, Privacy, Alerts & PDPL Consent (8 bảng)
17. **`candidate_profiles`**: `user_id PK FK`, `headline`, `level`, `years_of_experience`, `bio`, `github_url`, `linkedin_url`, `portfolio_url`, `open_to_work bool DEFAULT false`, `expected_salary_vnd_gross bigint`, `preferred_city_slug`, `preferred_working_form`, `notice_period`, `skills_json`, `work_experience_json`, `projects_json`, `education_json`, `certificates_json`, `languages_json`, `profile_completeness_score int`, `updated_at`.
18. **`candidate_cvs`**: `id`, `candidate_user_id FK`, `label`, `source ('uploaded_pdf'|'generated_profile')`, `storage_key`, `original_filename`, `file_size_bytes`, `sha256_hash`, `extracted_text` (≤30KB), `is_default bool`, `created_at`.
    - Giới hạn tối đa 5 CV/ứng viên (khóa `candidate_profiles FOR UPDATE` khi thêm); Partial Unique Index `UNIQUE (candidate_user_id) WHERE is_default = true`.
19. **`candidate_blocked_companies`**: `candidate_user_id FK`, `organization_id FK`, `created_at`, `PRIMARY KEY (candidate_user_id, organization_id)`.
20. **`candidate_blocked_domains`**: `candidate_user_id FK`, `email_domain text`, `created_at`, `PRIMARY KEY (candidate_user_id, email_domain)`.
21. **`saved_jobs`**: `candidate_user_id FK`, `job_id FK`, `created_at`, `PRIMARY KEY`.
22. **`company_follows`**: `candidate_user_id FK`, `organization_id FK`, `created_at`, `PRIMARY KEY`.
23. **`job_alerts`**: `id`, `user_id FK NULL`, `email`, `filters_json`, `frequency ('daily'|'weekly')`, `unsubscribe_token_hash UNIQUE`, `is_active`, `last_sent_at`, `created_at`.
24. **`data_consent_logs`** *(Append-only — Luật 91/2025/QH15)*: `id`, `user_id FK`, `consent_type ('account_tos'|'application_cv_processing'|'talent_pool_visibility'|'talent_invite_accept'|'rejected_cv_retention'|'ai_cv_processing')`, `target_entity_id`, `policy_version`, `granted bool`, `ip_hash`, `user_agent`, `created_at`.

### 4.5. Talent Pool Opt-In & Mini-ATS Core (11 bảng)
25. **`talent_invites`** *(Opt-in Invite)*: `id`, `organization_id FK`, `job_id FK`, `candidate_user_id FK`, `invited_by_user_id FK`, `message_plain (CHECK length <= 1000)`, `status ('pending'|'accepted'|'declined'|'expired'|'cancelled_by_employer'|'cancelled_by_block')`, `resulting_application_id FK NULL`, `expires_at NOT NULL` *(mặc định +14 ngày)*, `responded_at`, `created_at`.
    ```sql
    CREATE UNIQUE INDEX uq_talent_invites_one_pending_per_org_candidate
    ON talent_invites (organization_id, candidate_user_id)
    WHERE status = 'pending';
    ```
26. **`applications`**: `id`, `job_id FK`, `organization_id FK`, `candidate_user_id FK`, `source ('direct_apply'|'talent_invite') DEFAULT 'direct_apply'`, `current_stage_id FK`, `lifecycle_state ('active'|'hired'|'rejected'|'withdrawn'|'offer_declined')`, `cv_source_id`, `cv_version_no int DEFAULT 1`, `cv_snapshot_storage_key`, `cv_snapshot_filename`, `cv_snapshot_sha256`, `cv_extracted_text_snapshot`, `cover_letter`, `screening_answers_json`, `knockout_failed bool`, `cv_retention_consent bool DEFAULT false`, `first_viewed_at`, `first_responded_at`, `rejection_reason_code`, `rejection_note_plain`, `closed_at`, `cv_purged_at`, `created_at`, `updated_at`.
    ```sql
    CREATE UNIQUE INDEX uq_applications_one_active_per_job
    ON applications (job_id, candidate_user_id)
    WHERE lifecycle_state = 'active';
    ```
27. **`application_events`** *(Append-only)*: `id`, `application_id FK`, `event_type`, `visibility ('candidate_visible'|'internal_only')`, `actor_user_id`, `payload_json`, `created_at`.
28. **`interviewer_availability_slots`**: `id`, `organization_id FK`, `interviewer_user_id FK`, `start_at`, `end_at`, `status ('open'|'booked'|'cancelled')`, `booked_by_round_id`, `created_at`.
    ```sql
    ALTER TABLE interviewer_availability_slots
    ADD CONSTRAINT excl_no_overlapping_interviewer_slots
    EXCLUDE USING gist (
      interviewer_user_id WITH =,
      tstzrange(start_at, end_at, '[)') WITH &&
    ) WHERE (status IN ('open', 'booked'));
    ```
29. **`interview_rounds`**: `id`, `application_id FK`, `stage_id FK`, `round_number`, `title`, `location_type ('online'|'offline')`, `meeting_link`, `location_address`, `notes_plain`, `status ('awaiting_slot_pick'|'scheduled'|'reschedule_requested'|'completed'|'cancelled'|'expired')`, `scheduled_start_at`, `scheduled_end_at`, `ics_uid UNIQUE`, `ics_sequence int DEFAULT 0`, `min_notice_hours int DEFAULT 4`, `invitation_expires_at`, `reminder_24h_sent_at`, `reminder_2h_sent_at`, `created_by_user_id`, `created_at`.
30. **`interview_round_interviewers`**: `interview_round_id FK`, `interviewer_user_id FK`, `PRIMARY KEY`.
31. **`interview_slot_options`**: `id`, `interview_round_id FK`, `start_at`, `end_at`, `status ('available'|'selected'|'taken_by_other'|'superseded'|'expired')`.
32. **`interview_slot_option_locks`**: `slot_option_id FK`, `availability_slot_id FK`, `PRIMARY KEY`.
33. **`interview_scorecards`**: `id`, `interview_round_id FK`, `application_id FK`, `evaluator_user_id FK`, `technical_score (1..5)`, `problem_solving_score (1..5)`, `communication_score (1..5)`, `culture_fit_score (1..5)`, `recommendation ('strong_hire'|'hire'|'lean_no_hire'|'no_hire')`, `strengths_plain`, `concerns_plain`, `submitted_at NOT NULL`. `UNIQUE (interview_round_id, evaluator_user_id)`.
34. **`application_messages`**: `id`, `application_id FK`, `sender_user_id FK`, `sender_side ('candidate'|'employer')`, `body_plain (CHECK length <= 2000)`, `read_at`, `created_at`. *(Chỉ đọc sau `closed_at + 14 ngày`.)*
35. **`offers`**: `id`, `application_id FK`, `created_by_user_id FK`, `salary_amount`, `salary_currency`, `salary_type`, `start_date`, `benefits_summary_plain`, `notes_plain`, `status ('pending'|'accepted'|'declined'|'expired'|'withdrawn')`, `expires_at NOT NULL`, `responded_at`, `candidate_response_note`, `created_at`. Partial Unique Index `UNIQUE (application_id) WHERE status = 'pending'`.

### 4.6. AI Cache & Platform Ops (4 bảng)
36. **`ai_analysis_cache`**: cache phân tích JD–CV Fit theo `(cv_sha256, job_id, job_content_hash)` và Screening/Interview Kit theo `(application_id, cv_version_no)`.
37. **`notifications`**: thông báo in-app cho Candidate, HR, Hiring Manager, Admin.
38. **`audit_logs`** *(Append-only)*: ghi vết toàn bộ thao tác nhạy cảm của Admin & Company Admin.
39. **`reports_feedbacks`**: báo cáo tin lừa đảo/vi phạm và góp ý hệ thống.

---

## 5. Máy Trạng Thái & Invariant Chống Race-Condition

```mermaid
stateDiagram-v2
  [*] --> Applied : "1-Click Apply hoặc Accept Talent Invite (Check Cooldown 30d + Anti-Spam)"
  Applied --> Applied : "Đổi CV mới (khi chưa chuyển vòng)"
  Applied --> Screening : "HR mở xem & chuyển vòng"
  Applied --> Withdrawn : "Ứng viên rút đơn"
  Screening --> Interview : "Mời chọn slot PV (nhiều vòng)"
  Screening --> Rejected : "HR từ chối (kèm lý do)"
  Screening --> Withdrawn : "Ứng viên rút đơn"
  Interview --> Interview : "Vòng tiếp theo + Blind Scorecard"
  Interview --> OfferPending : "Gửi Timed Offer (hạn 7 ngày)"
  Interview --> Rejected : "HR từ chối (kèm lý do)"
  Interview --> Withdrawn : "Ứng viên rút đơn (tự nhả slot PV)"
  OfferPending --> Hired : "Ứng viên Accept (Lock jobs -> apps -> offers, +hired_count)"
  OfferPending --> OfferDeclined : "Ứng viên Decline (tách khỏi Rejected)"
  OfferPending --> Interview : "Offer hết hạn hoặc HR rút Offer"
  Hired --> [*]
  Rejected --> [*] : "Cooldown 30d + PDPL Auto-Purge nếu không consent"
  Withdrawn --> [*] : "Cooldown 30d + PDPL Auto-Purge nếu không consent"
  OfferDeclined --> [*] : "Cooldown 30d"
```

### 5.1. Active Job Filter (Single Source of Truth) & An Toàn Mở Khóa Công Ty
- Mọi truy vấn công khai (Search, SEO, Sitemap, Company page, Alerts, AI Tools, Analytics) dùng chung 1 helper `activeJobWhere(now)`:
  `jobs.status = 'published' AND jobs.deleted_at IS NULL AND (jobs.deadline_at IS NULL OR jobs.deadline_at > now) AND jobs.hired_count < jobs.headcount AND organizations.verification_status = 'verified' AND organizations.banned_at IS NULL AND organizations.deleted_at IS NULL`.
- Khi Admin `unban` công ty, tuyệt đối không tự mở lại tin có `paused_by_employer = true`, `hired_count >= headcount`, hoặc `deadline_at <= now`.

### 5.2. 1-Click Apply, Opt-In Talent Invite, Đổi CV, Rút Đơn & Cooldown 30 Ngày
- **Anti-Spam Apply** (Upstash Redis Sliding Window): Profile ≥ 60% tối đa `10 đơn/24h` & `30 đơn/7 ngày`; tài khoản mới/chưa hoàn thiện tối đa `3 đơn/24h`.
- **Cooldown 30 ngày:** Trước khi insert `applications`, kiểm tra `(job_id, candidate_user_id)` có đơn `lifecycle_state IN ('rejected', 'withdrawn', 'offer_declined') AND closed_at > NOW() - INTERVAL '30 days'`.
- **Opt-In Talent Pool Invite (`talent_invites`):**
  - Khi HR gửi lời mời: khóa `organizations FOR UPDATE`, kiểm tra `verification_status = 'verified'`, đếm số invite trong ngày (theo múi giờ `Asia/Ho_Chi_Minh`) `< daily_talent_invite_cap (10)`, kiểm tra ứng viên vẫn `open_to_work = true` và `NOT EXISTS` trong `candidate_blocked_companies` / `candidate_blocked_domains`, không có cooldown 30 ngày với org đó → insert `talent_invites('pending')`.
  - Khi ứng viên bấm **Chặn công ty/domain**: tự động đổi mọi `talent_invites` đang `pending` của công ty đó sang `cancelled_by_block`.
  - Khi ứng viên bấm **Đồng ý (Accept)**: chọn 1 CV từ Vault → trong cùng 1 ACID transaction cập nhật `talent_invites.status = 'accepted'`, tạo `applications (source = 'talent_invite')`, mở sẵn kênh Chat 1-1 và ghi `data_consent_logs('talent_invite_accept')`.
- **Privacy Guard khi chủ động nộp:** Nếu công ty thuộc `candidate_blocked_companies`/`candidate_blocked_domains`, yêu cầu `confirmApplyToBlockedCompany: true` sau modal cảnh báo rõ ràng.
- **Đổi CV tại chỗ:** Chỉ cho phép khi `lifecycle_state = 'active'` VÀ `current_stage.stage_type = 'applied'`; tăng `cv_version_no`, ghi event `cv_updated`, vô hiệu hóa cache AI Screening cũ.
- **Rút đơn:** Không xóa cứng! Đặt `lifecycle_state = 'withdrawn'`, `closed_at = NOW()`; tự động nhả slot PV đang đặt / chuyển Offer chờ thành `withdrawn` và thông báo HR.

### 5.3. Panel-Safe Self-Scheduling Transaction (Anti-Double-Booking, Zero Deadlock)
1. Khóa `interview_rounds WHERE id = $roundId FOR UPDATE` (xác minh đúng ứng viên, `status = 'awaiting_slot_pick'`, `invitation_expires_at > NOW()`).
2. Lấy toàn bộ `availability_slot_id` thuộc `$optionId` và khóa theo thứ tự tất định: `SELECT id, status, start_at FROM interviewer_availability_slots WHERE id = ANY($slotIds) ORDER BY id ASC FOR UPDATE`.
3. Kiểm tra tất cả đều `status = 'open'` và `start_at >= NOW() + min_notice_hours`. Nếu không → `ROLLBACK` trả `409 Conflict`.
4. Cập nhật các interviewer slots thành `status = 'booked', booked_by_round_id = $roundId`; option được chọn thành `'selected'`; các option còn lại cùng round thành `'superseded'`; các option của **round khác** dùng chung `$slotIds` thành `'taken_by_other'`.
5. Cập nhật `interview_rounds` (`status = 'scheduled'`, `ics_sequence += 1`), ghi `application_events('interview_booked')`, cập nhật `first_responded_at` nếu null → `COMMIT`.
6. Await sau commit: phát Realtime Broadcast tới các round bị ảnh hưởng + gửi email đính kèm `.ics` chuẩn RFC 5545.

### 5.4. Scorecard Độc Lập (Anti-Anchoring Bias)
- Mỗi interviewer chấm 4 tiêu chí `1..5` (`technical`, `problem_solving`, `communication`, `culture_fit`) + `recommendation` + `strengths`/`concerns`.
- API chỉ mở kết quả scorecard của đồng nghiệp cùng vòng sau khi interviewer hiện tại đã nộp scorecard của chính mình (`EXISTS` check trong DB).

### 5.5. Timed Offer & Auto-Close Headcount (Strict Lock Order)
- Mọi thao tác đọc/phản hồi áp dụng **Lazy Expiry** (`expires_at <= NOW() → status = 'expired'`).
- Khi ứng viên **Accept Offer**, khóa theo thứ tự bất biến **`jobs` → `applications` → `offers`** để tránh deadlock tuyệt đối: xác minh `offer.status = 'pending'`, `expires_at > NOW()`, `hired_count < headcount` → set `offer.status = 'accepted'`, `application.lifecycle_state = 'hired'`, `jobs.hired_count += 1`, và nếu `hired_count + 1 >= headcount` tự đóng `jobs.status = 'closed_filled'`.
- Khi ứng viên **Decline Offer**: set `offers.status = 'declined'` và `applications.lifecycle_state = 'offer_declined'`.

---

## 6. Kiến Trúc Tầng AI Thực Chiến (`@google/genai` Interactions API + Guardrails)

| Tính năng | Model & `thinking_level` | Privacy & Caching | Đầu vào/ra & Guardrails |
|---|---|---|---|
| **JD – CV Fit Analyzer (Ứng viên — Opt-in)** | `gemini-3.5-flash-lite` (`low`) | `redactCvPii()` bắt buộc + `ai_cv_processing` consent; Cache `(cv_sha256, job_id, job_content_hash)` | Bọc `<untrusted_data>`. Điểm lai tất định (**Must-have 70% + Nice-to-have 30%**) + trần điểm chống CV trái ngành/injection. JSON Schema trả `overallScore`, `mustHaveMatched/Missing`, `niceToHaveMatched/Missing`, **`top3ActionableFixes[]`**. |
| **AI Screening Summary & 5-Question Interview Kit (HR/Tech Lead)** | Summary: `gemini-3.5-flash-lite` (`low`); Interview Kit: `gemini-3.8-flash` (`medium`) | `redactCvPii()` + Cache `(application_id, cv_version_no)` | Đọc `cv_extracted_text_snapshot` (đã che PII) + `screening_answers_json` + `job_skills`. Trả tóm tắt 30s (`executiveSummary`, `estimatedYears`, `redFlags[]`, `verdict`) + **đúng 5 câu hỏi kỹ thuật** (`question`, `targetCvProjectOrGap`, `whatGoodLooksLike`, `followUpProbe`). |
| **AI JD Assistant & Linter (HR)** | `gemini-3.5-flash-lite` (`low`) | Không chứa PII | Từ 3–5 gạch đầu dòng tạo JD chuẩn IT + tự bóc tách `suggestedMustHaveSkills[]`, `suggestedNiceToHaveSkills[]` khớp bảng `skills` + **Quality Linter** cảnh báo thiếu lương/mập mờ Gross-Net/yêu cầu vô lý. |
| **AI Career Copilot (Domain-Locked)** | `gemini-3.8-flash` (`low`/`medium`) | `previous_interaction_id` cho hội thoại public phi-PII + log Postgres | **3 lớp khóa phạm vi:** (1) Pre-router từ chối tức thì mọi câu hỏi ngoài lề kèm 2 nút gợi ý tính năng VN.ITJobs; (2) System instruction + Server-scoped tools; (3) `aiSecurity.ts` (NFKC/zero-width, chặn prompt injection/PII harvest, `scrubAiOutput()`). |
| **AI Scam Moderation (Admin)** | `gemini-3.5-flash-lite` (`low`) | Không chứa PII | Bộ quét từ khóa lừa đảo tất định luôn override LLM nếu phát hiện từ khóa thu phí/đặt cọc/cờ bạc. |

- **PDF Upload Security & Extraction Pipeline:** Upload ≤ 4MB → quét O(N) bằng `pdfScanner.ts` (chặn polyglot, `/JavaScript`, `/OpenAction`, `/Launch`, `/Encrypt`, `/ObjStm` > 2MB) → trích text 1 lần (`pdf-parse` có cô lập `Uint8Array` → fallback Gemini Vision OCR nếu scan ảnh) → lưu Supabase Private Bucket + lưu `extracted_text` (≤30KB) & `sha256_hash`.

---

## 7. Bảo Mật Realtime, SEO Cộng Đồng & Tương Thích URL v1 → v2

### 7.1. Realtime Private Broadcast (Zero Data Leak)
1. Better Auth plugin `jwt()` (`ES256`, `kid` header) phơi `/.well-known/jwks.json`, đăng ký làm **Custom OIDC Provider** trên Supabase.
2. Client lấy short-lived JWT (15 phút, `sub = user.id (uuid)`, `role = 'authenticated'`) qua `GET /api/realtime/token`, gắn vào Supabase client `accessToken` callback, subscribe kênh `app:${applicationId}` / `round:${roundId}` với `{ config: { private: true } }`.
3. RLS trên `realtime.messages` chỉ mở **`SELECT`**; cấm tuyệt đối `INSERT` trực tiếp từ browser. Server Action ghi Postgres rồi gọi Broadcast bằng Service Role.

### 7.2. SEO Google Jobs & Bản Đồ Chuyển Hướng v1 → v2
- Gỡ `X-Robots-Tag: noindex, nofollow` toàn site của v1; chỉ gắn `noindex, nofollow` trên `/admin/*`, `/workspace/*`, `/candidate/*`, `/auth/*` và `/search?...` nhiều tham số hoặc 0 kết quả.
- **Programmatic SEO:** `/viec-lam-it/[skill]`, `/viec-lam-it/[skill]/[city]`, `/viec-lam-it/remote`, `/viec-lam-it/tai-[city]` (chỉ `index` khi có `>= 3` active jobs).
- **Sitemap Index động:** `/sitemap.xml` → `/sitemaps/static.xml`, `/sitemaps/jobs-[page].xml`, `/sitemaps/companies.xml`, `/sitemaps/seo-landings.xml`.
- **JSON-LD chuẩn Google Jobs:** `baseSalary.currency` động (`VND`/`USD`), bổ sung `applicantLocationRequirements: { "@type": "Country", "name": "VN" }` cho job Remote.
- **Tương thích URL v1 → v2:**
  - *Giữ nguyên URL:* `/`, `/search`, `/jobs/[slug]`, `/companies`, `/companies/[slug]`, `/about`, `/contact`, `/privacy`, `/docs`, `/salary`, `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/openapi.json`, `/.well-known/*`, `/mcp`, `/manifest.webmanifest`.
  - *Redirect 301:* `/candidate/login` & `/employer/login` → `/auth/sign-in`; `/candidate/signup` & `/employer/signup` → `/auth/sign-up`; `/candidate/applied-jobs` → `/candidate/applications`; `/candidate/it-profile` → `/candidate/profile`; `/candidate/saved-jobs` → `/candidate/saved`; `/candidate/job-alerts` → `/candidate/alerts`; `/candidate/followed-companies` → `/candidate/following`.
  - *Redirect 302:* `/employer/:path*` → `/workspace`.
  - `/blog` & `/blog/[slug]`: trang landing gọn Phase 1 / redirect mềm tránh 404.

---

## 8. Hệ Thống Giao Diện & i18n

Xem đặc tả đầy đủ trong [DESIGN.md](./DESIGN.md). Mọi chuỗi giao diện đi qua `src/messages/vi.json` (`t()`), enum DB tiếng Anh, định dạng ngày/tiền bằng `Intl` (`Asia/Ho_Chi_Minh`).

---

## 9. Bản Chốt 5 Quyết Định Phase 1

1. **Mục tiêu vận hành:** Free Beta cộng đồng thật trên `vnitjobs.me` (tối ưu SEO Google Jobs, chạy **\$0** trên Vercel Hobby, kiến trúc sẵn sàng cắm thanh toán ở Phase 2).
2. **Talent Pool:** **Opt-in Invite** (`10` lời mời/ngày/công ty, cooldown `30` ngày, hết hạn `14` ngày; chỉ lộ Email/SĐT & mở Chat 1-1 khi ứng viên bấm Đồng ý).
3. **Xác thực công ty:** **Light Trust Verification** (OTP xác thực `Verified Domain` chặn free webmail & chống trùng domain + Admin duyệt công ty/tin trước khi lên sóng; MST tùy chọn).
4. **Dữ liệu v1 MongoDB:** Chỉ là dữ liệu demo → dựng mới sạch hoàn toàn PostgreSQL trên nhánh `v2` kèm bộ Seed Data IT thực chiến, không viết ETL.
5. **Nhắc lịch PV cận giờ trên Vercel Hobby:** **GitHub Actions scheduled workflow miễn phí** (`*/30 * * * *` kèm `CRON_SECRET` + chống gửi trùng `reminder_*_sent_at`), kết hợp Vercel Daily Cron (`0 2 * * *`) cho Job Alerts / Auto-Close / Trust Metrics / PDPL Auto-Purge.
