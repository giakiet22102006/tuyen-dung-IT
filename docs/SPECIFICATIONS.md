# Đặc Tả Kỹ Thuật Hệ Thống (SPECIFICATIONS.md)

Tài liệu này mô tả kiến trúc kỹ thuật, mô hình dữ liệu, phân hệ nghiệp vụ, hệ thống định tuyến và các tiêu chuẩn bảo mật — hiệu năng đang được triển khai trong **VN.ITJobs**.

---

## 1. Tổng Quan & Stack Công Nghệ

**VN.ITJobs** là nền tảng tuyển dụng IT full-stack kết hợp **Applicant Tracking System (ATS)**, **Admin CMS** và trợ lý **AI (Google Gemini)**, vận hành theo kiến trúc **Server-Side Rendering (SSR)**.

| Hạng mục | Lựa chọn triển khai thực tế |
|---|---|
| **Runtime / Framework** | **Node.js 22.x**, **Express 4.21**, render SSR bằng **Pug 3.x** |
| **CSS & Giao diện** | **Tailwind CSS v4 CLI** biên dịch ra `public/assets/css/tailwind.css` (~121.2 KB minified), **Installable PWA** (`manifest.webmanifest`, `sw.js`, `offline.html`, CSS View Transitions & Standalone Brand Splash) |
| **Database** | **MongoDB + Mongoose 9.13** (**17 models**, compound, multikey, text & TTL indexes) |
| **Xác thực & Phiên** | **JWT lưu trong cookie `HttpOnly`** (`SameSite=Lax`, `Secure` ở production) + **`tokenVersion`**, hash mật khẩu bằng **`bcryptjs`** (cost 12); hỗ trợ OTP, **2FA Admin** & **Google OAuth 2.0** |
| **Validation** | **Zod v4** (`src/config/env.js` fail-fast khi khởi động + `src/validators/validate.middleware.js` cho form/API) |
| **Upload & Lưu trữ** | `multer` (memoryStorage, giới hạn tối đa **4MB** an toàn cho Vercel Serverless) + `file-type` (magic bytes) + `sharp` (resize & nén WebP, logo 220x220); hỗ trợ `local` (kèm `StoredFile` MongoDB cho serverless) và `cloudinary` |
| **Bảo mật** | `helmet` (CSP chặt + SRI Chart.js), `express-rate-limit` (IPv6 `/64` + IP+Email + Upstash Redis single-pipeline atomic `PEXPIRE NX`), `csrf-csrf` (Double Submit Cookie), custom `noSqlSanitizeMiddleware`, `hpp`, `sanitize-html`, Pino URL secret redaction |
| **Hiệu năng & Cache** | `compression`, `node-cache` (`menuCache` 1800s, `statsCache` 600s, `searchCache` 30s, `Setting` 60s), MongoDB Aggregation khử N+1 |
| **AI & Tiện ích** | `@google/genai` (Google Gemini với fallback nội bộ), `pdfkit` (xuất CV Unicode tiếng Việt), `pdf-parse`, `nodemailer`, `@sentry/node`, `pino` |
| **Kiểm thử & DevOps** | Jest + Supertest + `mongodb-memory-server` (chỉ dùng trong môi trường test), Playwright E2E (4 specs), ESLint 9 + Prettier, Docker multi-stage + GitHub Actions CI |

> Hệ thống không sử dụng server-side session store. Flash message sử dụng signed cookie với vòng đời 1 request.

---

## 2. Cấu Trúc Thư Mục Dự Án

```text
vn-itjobs/
├── api/index.js               # Entrypoint triển khai Vercel Serverless
├── bin/cli.js                 # CLI client (VN_ITJOBS_API_URL)
├── docs/                      # REVIEWER_GUIDE.md, SPECIFICATIONS.md, DECISIONS.md, PERFORMANCE.md
├── e2e/                       # 4 Playwright E2E specs (Public, Candidate, Employer ATS, Admin)
├── public/                    # Static assets (/assets/...), PWA (manifest, sw.js, offline.html), OpenAPI 3.1 (/openapi.json), llms.txt
├── src/
│   ├── app.js                 # Khởi tạo Express app, security pipeline, routes, global error handler
│   ├── server.js              # Kết nối MongoDB, HTTP server & graceful shutdown (SIGTERM/SIGINT)
│   ├── config/                # env.js (Zod), db.js, constants.js
│   ├── controllers/           # 41 files: client/, candidate/, employer/, admin/, ai/, mcp.controller.js, sitemap.controller.js
│   ├── middlewares/           # auth, csrf, flash, locals, rateLimit, requestContext, upload (4MB cap)
│   ├── models/                # 17 Mongoose models + Compound/Multikey/TTL/Text indexes
│   ├── routes/                # client.route.js, candidate.route.js, employer.route.js, admin.route.js, ai.route.js
│   ├── services/              # 22 top-level services (40 modules gồm ai/, job/, mail/, storage/)
│   ├── utils/                 # securityHelpers (noSqlSanitizeMiddleware), upstashRateLimitStore, logger, slugify, normalizeVi...
│   ├── validators/            # Zod schemas & validate.middleware.js cho từng phân hệ
│   └── scripts/               # seed.js, create-admin.js, benchmark.js, export-sql.js
├── storage/private/cv/        # Kho lưu trữ CV PDF riêng tư (không public)
├── tests/                     # 54+ Jest + Supertest test suites (632+ test cases)
└── views/                     # Pug SSR layouts, pages, admin, partials & mixins
```

---

## 3. Mô Hình Dữ Liệu (17 Mongoose Models)

`src/config/constants.js` là nguồn dữ liệu chuẩn duy nhất (Single Source of Truth) cho các enum và nhãn hiển thị tiếng Việt:
- **Thành phố (`city`):** `ha-noi` (Hà Nội), `da-nang` (Đà Nẵng), `ho-chi-minh` (TP. Hồ Chí Minh), `khac` (Khác).
- **Cấp bậc (`position`):** `intern`, `fresher`, `junior`, `middle`, `senior`, `manager`.
- **Hình thức làm việc (`workingForm`):** `office` (Tại văn phòng), `remote` (Từ xa), `flexible` (Linh hoạt).

Danh sách đầy đủ **17 Mongoose models** trong `src/models/`:
1. **`Candidate`** (`candidate.model.js`): `fullName`, `email` (unique), `password` (`select: false`), `phone`, `avatar {url,key}`, `itProfile` (nhúng trực tiếp dữ liệu IT Profile / CV Builder), `status` (`active|banned`), `banReason`, `tokenVersion`, `deletedAt`, `searchText`.
2. **`Employer`** (`employer.model.js`): `companyName`, `slug` (unique), `email` (unique), `password`, `phone`, `logo {url,key}`, `city`, `address`, `companyModel`, `companySize`, `workingTime`, `overtime`, `description` (HTML đã sanitize), `status` (`pending|active|banned`), `approvedAt`, `approvedBy`, `tokenVersion`, `deletedAt`, `searchText`.
3. **`Admin`** (`admin.model.js`): `fullName`, `email` (unique), `password`, `role` (`superadmin|admin`), `status`, `tokenVersion`, `lastLoginAt`.
4. **`Job`** (`job.model.js`): `employerId`, `title`, `slug` (unique), `salaryMin`, `salaryMax`, `position`, `workingForm`, `skills [{name, slug}]`, `images [{url,key}]` (tối đa 5), `description` (HTML đã sanitize), `city` & `address` (đồng bộ qua `updateMany` khi employer cập nhật), `employerActive`, `moderation` (`visible|hidden`), `deletedAt`, `searchText`.
5. **`Skill`** (`skill.model.js`): `name`, `slug` (unique).
6. **`Application`** (`application.model.js`): `jobId`, `employerId`, `candidateId`, `fullName`, `email`, `phone`, `cv {key, originalName, size}`, `viewed`, `status`, `rating`, `notes`, `interviewSchedule`, `hiddenByEmployer`, `hiddenByCandidate`.
7. **`AuditLog`** (`auditLog.model.js`): `adminId`, `action`, `targetType`, `targetId`, `meta`, `ip`, `createdAt` (TTL Index 365 ngày).
8. **`Otp`** (`otp.model.js`): Lưu mã OTP đăng ký, quên mật khẩu và Admin 2FA kèm TTL tự động hết hạn.
9. **`Article`** (`article.model.js`): Bài viết Blog / Cẩm nang IT.
10. **`Review`** (`review.model.js`): Đánh giá công ty IT.
11. **`SavedJob`** (`savedJob.model.js`): Việc làm đã lưu của ứng viên.
12. **`CompanyFollow`** (`companyFollow.model.js`): Theo dõi công ty IT.
13. **`JobAlert`** (`jobAlert.model.js`): Đăng ký nhận thông báo việc làm theo từ khóa/kỹ năng.
14. **`Notification`** (`notification.model.js`): Thông báo in-app theo vai trò.
15. **`Feedback`** (`feedback.model.js`): Báo cáo sự cố và góp ý từ người dùng.
16. **`StoredFile`** (`storedFile.model.js`): Bản sao lưu nhị phân bền vững cho ảnh/CV trên môi trường serverless.
17. **`Setting`** (`setting.model.js`): Cấu hình hệ thống động (nội dung `/about`, thông tin liên hệ, cache TTL 60 giây).

---

## 4. Hệ Thống Route Chính Theo Phân Hệ

### 4.1. Cổng Công Khai (Public)
| Route | Chức năng |
|---|---|
| `GET /` | Trang chủ, đếm job công khai (cache), top nhà tuyển dụng |
| `GET /search` | Tìm kiếm đa chiều (`city`, `keyword`, `skill`, `position`, `workingForm`, `company`, `page`) |
| `GET /companies`, `GET /companies/:slug` | Danh sách & chi tiết công ty, đánh giá |
| `GET /jobs/:slug` | Chi tiết việc làm, form ứng tuyển |
| `GET /healthz`, `GET /health` | Liveness & Readiness probe (kiểm tra trạng thái DB & shutdown) |

### 4.2. Phân Hệ Ứng Viên (`/candidate`)
| Route | Chức năng |
|---|---|
| `GET/POST /candidate/signup`, `/login`, `POST /logout` | Đăng ký (OTP), đăng nhập, đăng xuất |
| `GET/POST /candidate/profile`, `/it-profile`, `/change-password` | Quản lý hồ sơ IT, xuất CV PDF Unicode, đổi mật khẩu (tăng `tokenVersion`) |
| `POST /jobs/:slug/apply` | Nộp CV PDF (tối đa **4MB**, multipart + CSRF + magic-bytes check) |
| `GET /candidate/applied-jobs`, `GET /candidate/applied-jobs/:id/pdf` | Theo dõi trạng thái ứng tuyển, stream lại CV của chính mình (`Cache-Control: private, no-store`) |
| `POST /candidate/applied-jobs/:id/delete` | Rút hồ sơ (xóa nguyên tử `findOneAndDelete` + xóa CV khi `status === 'pending'`; chặn rút nếu HR đã xem xét) |

### 4.3. Phân Hệ Nhà Tuyển Dụng (`/employer`)
| Route | Chức năng |
|---|---|
| `GET/POST /employer/signup`, `/login`, `POST /logout` | Đăng ký (trạng thái `pending` nếu bật duyệt), đăng nhập, đăng xuất |
| `GET/POST /employer/company-profile`, `/change-password` | Cập nhật thông tin công ty (đồng bộ `city`/`address` sang `Job`) |
| `GET /employer/jobs`, `GET/POST /employer/jobs/create`, `/:id/edit`, `POST /:id/delete` | Quản lý tin tuyển dụng (chỉ employer `active`), soft delete |
| `GET /employer/cvs`, `GET /employer/cvs/:id` | ATS danh sách & chi tiết CV (tự đánh dấu `viewed = true`) |
| `GET /employer/cvs/:id/pdf` | Stream file CV PDF inline an toàn (`Cache-Control: private, no-store`, kiểm tra quyền sở hữu công ty) |
| `POST /employer/cvs/:id/status`, `/invite`, `/schedule`, `/notes`, `/rating`, `/delete` | Duyệt/từ chối pipeline, gửi thư mời phỏng vấn, ghi chú, chấm điểm, soft-delete (`hiddenByEmployer = true`) |
| `POST /employer/cvs/:id/ai-draft-invite`, `/ai-draft-rejection` | Trợ lý AI soạn thảo email mời phỏng vấn / từ chối |

### 4.4. Khu Vực Quản Trị (`/${ADMIN_PATH}`, mặc định `/admin`)
- Tách biệt hoàn toàn bằng cookie `itj_admin_token`, khóa ký `ADMIN_JWT_SECRET`, bắt buộc **2FA/OTP**, header `X-Robots-Tag: noindex, nofollow` và rate limit chặt.
- Bao gồm: Dashboard thống kê, quản lý Nhà tuyển dụng (duyệt/khóa/mở khóa/đặt lại mật khẩu/xóa mềm/xóa vĩnh viễn + thao tác hàng loạt), quản lý Ứng viên, kiểm duyệt Job & Review, quản lý Blog & Feedback, Cấu hình hệ thống (`Setting`), và Nhật ký kiểm toán (`AuditLog`).
- Khởi tạo Superadmin qua CLI `npm run create-admin` (hỗ trợ biến môi trường `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`), không lưu mật khẩu mặc định trong mã nguồn hay `seed.js`.

---

## 5. Tiêu Chuẩn Bảo Mật & Hiệu Năng

### 5.1. Bảo mật đa tầng
1. **Cách ly phiên & thu hồi tức thời:** Kiểm tra `status`, `deletedAt`, và `user.tokenVersion === payload.tv` trên mỗi request. Đổi mật khẩu hoặc khóa tài khoản vô hiệu hóa toàn bộ phiên cũ ngay lập tức.
2. **Làm sạch dữ liệu & Chống ô nhiễm tham số:**
   - Custom **`noSqlSanitizeMiddleware`** (`src/utils/securityHelpers.js`) loại bỏ key chứa `$` hoặc `.` chống NoSQL Injection.
   - **`hpp`** chống HTTP Parameter Pollution (whitelist các tham số mảng hợp lệ).
   - **`sanitize-html`** làm sạch nội dung rich-text trước khi lưu và render.
   - **`csrf-csrf`** (Double Submit Cookie) bảo vệ mọi thao tác thay đổi trạng thái (`POST`).
   - **Global Error Handler (`src/app.js`):** Ẩn chi tiết `err.message`/stacktrace nội bộ ở môi trường `production` và che secret trong URL/Location log qua `redactUrlSecrets`.
3. **Bảo vệ Upload (4MB Cap) & CV riêng tư:**
   - Áp trần **4MB** cho file upload để an toàn với giới hạn 4.5MB của Vercel Serverless.
   - Kiểm tra chữ ký nhị phân (magic bytes) qua `file-type`, kiểm tra cấu trúc `%PDF-` / `%%EOF` và chặn active actions / hex-escaped `/#4A#53`.
   - Ảnh được giải mã và tái tạo qua `sharp` sang WebP (logo tối đa **220x220 px**) để loại bỏ payload ẩn.
   - CV lưu tại `storage/private/cv/` (kèm `StoredFile` cho serverless), chỉ stream qua route xác thực quyền với header `Content-Type: application/pdf`, `Content-Disposition: inline`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy` (`frame-ancestors 'self'`), `X-Content-Type-Options: nosniff`, và `Cache-Control: private, no-store`.
4. **Fail-fast môi trường:** `src/config/env.js` validate toàn bộ biến môi trường bằng Zod khi khởi động, thoát ngay nếu thiếu secret bắt buộc và từ chối chuỗi mẫu yếu (`change_me`, `docker_local_dev_`, v.v.) khi `NODE_ENV=production`.

### 5.2. Hiệu năng & Vận hành Production
- **Index Coverage & Zero N+1:** Các truy vấn lọc danh sách, kỹ năng và ATS dùng Compound/Multikey Index (`IXSCAN`, không `COLLSCAN`) theo quy tắc ESR; riêng tìm kiếm từ khóa tiếng Việt không dấu dùng `$regex` trên `searchText` đã pre-filter bằng Compound Index (lộ trình nâng cấp sang Atlas Search khi >100k tin). Các màn hình danh sách dùng `aggregate` `$group` khử N+1.
- **Caching & Distributed Rate Limiting:** `compression()` cho HTTP response, `node-cache` theo 4 mức TTL (`menuCache` 1800s, `statsCache` 600s, `Setting` 60s, `searchCache` 30s), và Upstash Redis REST single-pipeline atomic `PEXPIRE NX` cho rate limiting phân tán.
- **Graceful Shutdown & Container:** `Dockerfile` multi-stage chạy dưới user `node` (non-root), hỗ trợ `/healthz` + `/health` và xử lý tín hiệu `SIGTERM` đóng HTTP server + kết nối MongoDB sạch sẽ.
