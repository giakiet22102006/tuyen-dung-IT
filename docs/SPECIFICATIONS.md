# Đặc Tả Kỹ Thuật Hệ Thống (SPECIFICATIONS.md)

Tài liệu này mô tả kiến trúc kỹ thuật, mô hình dữ liệu, phân hệ nghiệp vụ, hệ thống định tuyến và các tiêu chuẩn bảo mật — hiệu năng đang được triển khai trong **VN.ITJobs**.

---

## 1. Tổng Quan & Stack Công Nghệ

**VN.ITJobs** là nền tảng tuyển dụng IT full-stack kết hợp **Applicant Tracking System (ATS)**, **Admin CMS** và trợ lý **AI (Google Gemini)**, vận hành theo kiến trúc **Server-Side Rendering (SSR)**.

| Hạng mục | Lựa chọn triển khai thực tế |
|---|---|
| **Runtime / Framework** | Node.js ≥ 20.0.0, **Express 4.x**, render SSR bằng **Pug** |
| **CSS & Giao diện** | **Tailwind CSS v4 CLI** biên dịch ra `public/assets/css/tailwind.css` |
| **Database** | **MongoDB + Mongoose** (18 models, compound & TTL indexes) |
| **Xác thực & Phiên** | **JWT lưu trong cookie `HttpOnly`** (`SameSite=Lax`, `Secure` ở production) + **`tokenVersion`**, hash mật khẩu bằng **`bcryptjs`** (cost 12); hỗ trợ OTP & **Google OAuth 2.0** |
| **Validation** | **Zod** (`env.js` fail-fast khi khởi động + middleware `validate(schema)` cho form/API) |
| **Upload & Lưu trữ** | `multer` (memoryStorage) + `file-type` (kiểm tra magic bytes) + `sharp` (resize & nén WebP); 2 driver lưu trữ `local` và `cloudinary` |
| **Bảo mật** | `helmet` (CSP tùy chỉnh), `express-rate-limit` (gom nhóm IPv6 `/64` + IP+Email), `csrf-csrf` (Double Submit Cookie), custom `noSqlSanitizeMiddleware`, `hpp`, `sanitize-html` |
| **Hiệu năng & Cache** | `compression`, `node-cache` (TTL 300 giây cho menu/thống kê trang chủ), MongoDB Aggregation khử N+1 |
| **AI & Tiện ích** | `@google/genai` (Google Gemini với fallback nội bộ), `pdfkit` (xuất CV Unicode tiếng Việt), `pdf-parse`, `nodemailer` |
| **Kiểm thử & DevOps** | Jest + Supertest + `mongodb-memory-server` (chỉ dùng trong môi trường test), ESLint 9 + Prettier, Docker multi-stage + GitHub Actions CI |

> Hệ thống không sử dụng server-side session store. Flash message sử dụng signed cookie với vòng đời 1 request.

---

## 2. Cấu Trúc Thư Mục Dự Án

```text
vn-itjobs/
├── api/index.js               # Entrypoint triển khai Vercel Serverless
├── bin/cli.js                 # CLI client (VN_ITJOBS_API_URL)
├── docs/                      # SPECIFICATIONS.md, DECISIONS.md, PERFORMANCE.md
├── public/                    # Static assets (/assets/...), OpenAPI 3.1 (/openapi.json), llms.txt
├── src/
│   ├── app.js                 # Khởi tạo Express app, security pipeline, routes, error handler
│   ├── server.js              # Kết nối MongoDB, HTTP server & graceful shutdown (SIGTERM/SIGINT)
│   ├── config/                # env.js (Zod), db.js, constants.js
│   ├── controllers/           # client/, candidate/, employer/, admin/, ai/, mcp/
│   ├── middlewares/           # auth, locals, validate, upload, rateLimit, csrf, flash, error
│   ├── models/                # 18 Mongoose models + Compound/Multikey/TTL/Text indexes
│   ├── routes/                # client.route.js, candidate.route.js, employer.route.js, admin.route.js, ai.route.js
│   ├── services/              # auth, job, search, application, storage, mail, ai, blog, audit...
│   ├── utils/                 # securityHelpers (noSqlSanitizeMiddleware), slugify, normalizeVi, pagination...
│   ├── validators/            # Zod schemas cho từng phân hệ
│   └── scripts/               # seed.js, create-admin.js, benchmark.js, export-sql.js
├── storage/private/cv/        # Kho lưu trữ CV PDF riêng tư (không public)
├── tests/                     # Jest + Supertest test suites
└── views/                     # Pug SSR layouts, pages, admin, partials & mixins
```

---

## 3. Mô Hình Dữ Liệu (Mongoose Models)

`src/config/constants.js` là nguồn dữ liệu chuẩn duy nhất (Single Source of Truth) cho các enum và nhãn hiển thị tiếng Việt:
- **Thành phố (`city`):** `ha-noi` (Hà Nội), `da-nang` (Đà Nẵng), `ho-chi-minh` (TP. Hồ Chí Minh), `khac` (Khác).
- **Cấp bậc (`position`):** `intern`, `fresher`, `junior`, `middle`, `senior`, `manager`.
- **Hình thức làm việc (`workingForm`):** `office` (Tại văn phòng), `remote` (Từ xa), `flexible` (Linh hoạt).

Các collection chính:
- **`Candidate`**: `fullName`, `email` (unique), `password` (`select: false`), `phone`, `avatar {url,key}`, `status` (`active|banned`), `banReason`, `tokenVersion`, `deletedAt`, `searchText` (text index).
- **`Employer`**: `companyName`, `slug` (unique), `email` (unique), `password`, `phone`, `logo {url,key}`, `city`, `address`, `companyModel`, `companySize`, `workingTime`, `overtime`, `description` (HTML đã sanitize), `status` (`pending|active|banned`), `approvedAt`, `approvedBy`, `tokenVersion`, `deletedAt`, `searchText` (text index).
- **`Admin`**: `fullName`, `email` (unique), `password`, `role` (`superadmin|admin`), `status`, `tokenVersion`, `lastLoginAt`.
- **`Job`**: `employerId`, `title`, `slug` (unique), `salaryMin`, `salaryMax`, `position`, `workingForm`, `skills [{name, slug}]`, `images [{url,key}]` (tối đa 5), `description` (HTML đã sanitize), `city` & `address` (đồng bộ qua `updateMany` khi employer cập nhật), `employerActive`, `moderation` (`visible|hidden`), `deletedAt`, `searchText` (text index).
- **`Skill`**: `name`, `slug` (unique).
- **`Application`**: `jobId`, `employerId`, `candidateId`, `fullName`, `email`, `phone`, `cv {key, originalName, size}`, `viewed`, `status`, `rating`, `notes`, `interviewSchedule`, `hiddenByEmployer`, `hiddenByCandidate`.
- **`AuditLog`**: `adminId`, `action`, `targetType`, `targetId`, `meta`, `ip`, `createdAt` (TTL Index 365 ngày).
- **Các model mở rộng**: `Article` (Blog), `Review` (Đánh giá công ty), `SavedJob`, `CompanyFollow`, `JobAlert`, `Notification`, `Feedback`, `StoredFile`, `SystemSetting`, `OtpToken`, `UserCv` (CV Builder).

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
| `GET/POST /candidate/profile`, `/change-password` | Quản lý hồ sơ IT, đổi mật khẩu (tăng `tokenVersion`) |
| `POST /jobs/:slug/apply` | Nộp CV PDF (multipart + CSRF + magic-bytes check) |
| `GET /candidate/applied-jobs`, `GET /candidate/applied-jobs/:id/pdf` | Theo dõi trạng thái ứng tuyển, stream lại CV của chính mình |
| `POST /candidate/applied-jobs/:id/delete` | Rút hồ sơ (đặt `hiddenByCandidate = true`) |

### 4.3. Phân Hệ Nhà Tuyển Dụng (`/employer`)
| Route | Chức năng |
|---|---|
| `GET/POST /employer/signup`, `/login`, `POST /logout` | Đăng ký (trạng thái `pending` nếu bật duyệt), đăng nhập, đăng xuất |
| `GET/POST /employer/company-profile`, `/change-password` | Cập nhật thông tin công ty (đồng bộ `city`/`address` sang `Job`) |
| `GET /employer/jobs`, `GET/POST /employer/jobs/create`, `/:id/edit`, `POST /:id/delete` | Quản lý tin tuyển dụng (chỉ employer `active`), soft delete |
| `GET /employer/cvs`, `GET /employer/cvs/:id` | ATS danh sách & chi tiết CV (tự đánh dấu `viewed = true`) |
| `GET /employer/cvs/:id/pdf` | Stream file CV PDF inline an toàn (kiểm tra quyền sở hữu công ty) |
| `POST /employer/cvs/:id/status`, `/invite`, `/schedule`, `/notes`, `/rating`, `/delete` | Duyệt/từ chối pipeline, gửi thư mời phỏng vấn, ghi chú, chấm điểm |
| `POST /employer/cvs/:id/ai-draft-invite`, `/ai-draft-rejection` | Trợ lý AI soạn thảo email mời phỏng vấn / từ chối |

### 4.4. Khu Vực Quản Trị (`/${ADMIN_PATH}`, mặc định `/admin`)
- Tách biệt hoàn toàn bằng cookie `itj_admin_token`, khóa ký `ADMIN_JWT_SECRET`, hỗ trợ **2FA/OTP**, header `X-Robots-Tag: noindex, nofollow` và rate limit chặt.
- Bao gồm: Dashboard thống kê, quản lý Nhà tuyển dụng (duyệt/khóa/mở khóa/đặt lại mật khẩu/xóa mềm/xóa vĩnh viễn + thao tác hàng loạt), quản lý Ứng viên, kiểm duyệt Job & Review, quản lý Blog & Feedback, Cấu hình hệ thống, và Nhật ký kiểm toán (`AuditLog`).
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
3. **Bảo vệ Upload & CV riêng tư:**
   - Kiểm tra chữ ký nhị phân (magic bytes) qua `file-type` và kiểm tra cấu trúc `%PDF-` / `%%EOF`.
   - Ảnh được giải mã và tái tạo qua `sharp` sang WebP để loại bỏ payload ẩn.
   - CV lưu tại `storage/private/cv/` (ngoài public root), chỉ stream qua route xác thực quyền với header `Content-Type: application/pdf`, `Content-Disposition: inline`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy` (`frame-ancestors 'self'`), và `Cache-Control: private, max-age=300`.
4. **Fail-fast môi trường:** `src/config/env.js` validate toàn bộ biến môi trường bằng Zod khi khởi động và thoát ngay nếu thiếu `MONGODB_URI`, `COOKIE_SECRET`, `JWT_SECRET`, hoặc `ADMIN_JWT_SECRET`.

### 5.2. Hiệu năng & Vận hành Production
- **Zero COLLSCAN & Zero N+1:** Toàn bộ truy vấn lọc chính dùng Compound Index theo quy tắc ESR (`Equality -> Sort -> Range`), Multikey Index trên `skills.slug`, và `{ searchText: "text" }`. Các màn hình danh sách dùng `aggregate` `$group` thay cho truy vấn lặp.
- **Caching & Nén:** `compression()` cho HTTP response và `node-cache` (TTL 300s) cho menu danh mục & thống kê trang chủ, tự động xóa cache khi dữ liệu thay đổi.
- **Graceful Shutdown & Container:** `Dockerfile` multi-stage chạy dưới user `node` (non-root), hỗ trợ `/healthz` + `/health` và xử lý tín hiệu `SIGTERM` đóng HTTP server + kết nối MongoDB sạch sẽ.
