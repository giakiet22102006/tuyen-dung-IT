# VN.ITJobs — Nền Tảng Tuyển Dụng IT, ATS & Cổng Quản Trị Chuyên Biệt

[![Live Demo](https://img.shields.io/badge/Live%20Demo-tuyen--dung--it.vercel.app-0f172a?style=flat&logo=vercel)](https://tuyen-dung-it.vercel.app/)
[![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![TailwindCSS v4](https://img.shields.io/badge/TailwindCSS-v4.1-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![MongoDB & Mongoose](https://img.shields.io/badge/Mongoose-8.13-47a248?logo=mongodb&logoColor=white)](https://mongoosejs.com/)
[![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ed?logo=docker&logoColor=white)](./Dockerfile)
[![Tests](https://img.shields.io/badge/Tests-632%2B%20Jest%20(54%2B%20Suites)%20%2B%204%20E2E-16a34a)](#6-kiểm-thử-tự-động--hiệu-năng)
[![Code Style](https://img.shields.io/badge/Code%20Style-ESLint%20%7C%20Prettier-6366f1)](#5-các-lệnh-thực-thi-hệ-thống)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308)](LICENSE)

> **Live Demo:** [https://tuyen-dung-it.vercel.app/](https://tuyen-dung-it.vercel.app/) · **API Spec:** `/openapi.json` · **Agent Context:** `/llms.txt`

> [!IMPORTANT]
> **For Technical Reviewers:** Bắt đầu tại **[`docs/REVIEWER_GUIDE.md`](./docs/REVIEWER_GUIDE.md)** để xem sơ đồ 4 phân luồng người dùng, kịch bản review nhanh trong 10 phút, và các điểm kiểm chứng bảo mật/kiến trúc trọng tâm (kèm ADRs tại [`docs/DECISIONS.md`](./docs/DECISIONS.md) và benchmark tại [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)).

**VN.ITJobs** là nền tảng tuyển dụng công nghệ thông tin full-stack kết hợp hệ thống quản trị ứng viên (**ATS**) và trợ lý **AI (Google Gemini)**, được thiết kế theo kiến trúc **Server-Side Rendering (SSR)** với **Express.js**, **Pug**, **Tailwind CSS v4** và **MongoDB/Mongoose**. Hệ thống bao phủ trọn vẹn 4 phân hệ: **Cổng công khai (Public)**, **Ứng viên (Candidate)**, **Nhà tuyển dụng (Employer ATS)** và **Quản trị viên (Admin CMS)** — chú trọng thực chiến vào **Bảo mật đa tầng**, **Hiệu năng truy vấn có kiểm chứng (`IXSCAN`)** và **Khả năng vận hành Production (Docker + CI/CD)**.

---

## 1. Kiến Trúc Hệ Thống

```mermaid
flowchart TB
    Client["Trình duyệt / Mobile / AI Agent"] --> Edge["Vercel Serverless / Docker Container"]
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
    M5 --> Gemini["Google Gemini API<br/>(+ Fallback nội bộ)"]
    M2 & M3 & M4 --> Mail["Nodemailer SMTP<br/>(OTP · Interview Invite · Job Alerts)"]
```

---

## 2. Tính Năng Nổi Bật Theo Phân Hệ

| Phân hệ | Tính năng cốt lõi |
| :--- | :--- |
| **Công khai (Public)** | Tìm kiếm việc làm đa chiều (thành phố, cấp bậc, hình thức, kỹ năng, tìm kiếm tiếng Việt không dấu/fuzzy), trang chi tiết công ty & đánh giá, **Salary Benchmark** (thống kê dải lương IT), **Blog công nghệ**, SEO chuẩn (`sitemap.xml`, `robots.txt`, OpenGraph), và giao diện tương thích AI Agent (`/openapi.json`, `/llms.txt`, MCP endpoint). |
| **Ứng viên (Candidate)** | Đăng ký xác thực OTP / **Google OAuth 2.0**, quản lý hồ sơ IT, **tạo & xuất CV PDF hỗ trợ Unicode tiếng Việt** (`pdfkit`), nộp CV PDF riêng tư (tối đa **4MB** an toàn cho Vercel Serverless), theo dõi trạng thái & rút hồ sơ (`pending`), lưu việc làm, theo dõi công ty, đăng ký **Job Alert** theo tần suất (`instant`/`daily`/`weekly`). |
| **Nhà tuyển dụng (Employer ATS)** | Quy trình duyệt tài khoản trước khi đăng tin, quản lý tin tuyển dụng, **ATS xem xét CV** (xem PDF inline an toàn với `Cache-Control: private, no-store`, chấm điểm/rating, ghi chú, chuyển trạng thái pipeline), **đặt lịch & gửi thư mời phỏng vấn (`.ics`)**, phân quyền đội ngũ (**Team RBAC**), **Talent Pool** và thống kê hiệu quả tuyển dụng (**Analytics**). |
| **Quản trị (Admin CMS)** | Cổng tách biệt hoàn toàn (`ADMIN_PATH`, cookie `itj_admin_token` và `ADMIN_JWT_SECRET` riêng), bảo vệ **2FA/OTP**, phê duyệt/khóa NTD, kiểm duyệt tin & đánh giá, quản lý bài viết Blog, phản hồi người dùng, cấu hình hệ thống động (cache TTL 60s) và **Audit Logs** tự động hết hạn sau 365 ngày (TTL Index). |
| **AI Assistant (Gemini)** | Trợ lý chat hỗ trợ có tool-calling, **sàng lọc & chấm điểm CV** (trích xuất văn bản bằng `pdf-parse` + fallback OCR đa phương thức), gợi ý **luyện phỏng vấn** theo JD — có cơ chế fallback an toàn khi thiếu API key hoặc mất kết nối. |

---

## 3. Điểm Nhấn Kỹ Thuật & Bảo Mật (Engineering Highlights)

- **Xác thực & Thu hồi phiên tức thời:** JWT lưu trong cookie `HttpOnly`, tách độc lập cookie User (`itj_token`) và Admin (`itj_admin_token`). Cơ chế **`tokenVersion`** vô hiệu hóa toàn bộ phiên đăng nhập ngay lập tức khi đổi mật khẩu hoặc bị khóa tài khoản mà không cần hạ tầng session store phức tạp.
- **Phòng thủ đa tầng (Defense-in-Depth):**
  - Chống CSRF chuẩn hiện đại bằng **`csrf-csrf` (Double Submit Cookie)** tương thích cả form thường lẫn `multipart/form-data`.
  - **Rate Limiting đa lớp** (`express-rate-limit` + **Upstash Redis REST single-pipeline atomic `PEXPIRE NX`** khi cấu hình): gom nhóm IPv6 `/64` chống xoay IP, kết hợp giới hạn theo cặp `IP + Email` chống Credential Stuffing & OTP Bombing.
  - **Kiểm tra Magic Bytes nhị phân & giới hạn 4MB khi Upload:** Không tin tưởng `Content-Type` hay đuôi file; kiểm tra chữ ký nhị phân (JPEG/PNG/WebP/`%PDF-` + `%%EOF`), chặn PDF polyglot/JS độc hại (kể cả hex-escaped `/#4A#53`), nén lại ảnh qua `sharp` sang **WebP**, áp trần **4MB** tương thích giới hạn payload 4.5MB của Vercel Serverless, và stream CV riêng tư với `Cache-Control: private, no-store`.
  - Chống XSS (`sanitize-html`), NoSQL Injection (custom `noSqlSanitizeMiddleware`), HTTP Parameter Pollution (`hpp`), lọc secret khỏi URL/Location trong log Pino (`redactUrlSecrets`), và cấu hình HTTP security headers (`helmet` với CSP chặt + SRI cho Chart.js, `X-Robots-Tag: noindex, nofollow` cho Admin).
- **Tối ưu Database & Trade-off Minh Bạch:**
  - Thiết kế Compound Index theo quy tắc **ESR (Equality -> Sort -> Range)**, Multikey Index cho `skills.slug`, TTL Index cho `AuditLog`/`Otp`, và dùng MongoDB Aggregation (`$group`) khử N+1 query ở các trang danh sách — đảm bảo `IXSCAN` (không `COLLSCAN`) cho toàn bộ truy vấn lọc danh sách và ATS cốt lõi.
  - Riêng tìm kiếm từ khóa tiếng Việt không dấu dùng `$regex` trên trường chuẩn hóa `searchText` (pre-filter bằng Compound Index rồi lọc regex ở tầng FETCH) để hỗ trợ khớp chuỗi con linh hoạt tốt hơn MongoDB `$text`; khi quy mô dữ liệu vượt ngưỡng lớn, kiến trúc sẵn sàng chuyển sang **MongoDB Atlas Search** (xem [`docs/DECISIONS.md`](./docs/DECISIONS.md)).
- **Production-Ready DevOps:** `Dockerfile` multi-stage 3 tầng (non-root user `node`, `HEALTHCHECK` dùng `fetch` nội bộ, exec-form PID 1 nhận `SIGTERM` graceful shutdown) kèm GitHub Actions CI chạy trên **Node 22.x** (ESLint ratchet gate, Jest coverage gate, 4 Playwright E2E specs, Docker container + SIGTERM smoke test, và post-deploy `/healthz` + `/health` check).

---

## 4. Hướng Dẫn Cài Đặt & Khởi Chạy

### Cách 1: Chạy nhanh bằng Docker Compose (Khuyến nghị)
Chỉ cần cài [Docker Desktop](https://www.docker.com/products/docker-desktop/), copy file cấu hình mẫu rồi khởi chạy — toàn bộ ứng dụng và MongoDB 7.0 (có root authentication) sẽ tự động build, kết nối và chạy healthcheck:

```bash
cp .env.example .env && docker compose up --build -d
```

Truy cập ứng dụng tại `http://localhost:3000` (cổng quản trị: `http://localhost:3000/admin`).

> **Lưu ý Bảo mật Production:** File `.env.example` đặt mặc định `NODE_ENV=development` để chạy thử local mượt out-of-the-box. Khi triển khai thật, bắt buộc đặt `NODE_ENV=production` và thay toàn bộ secret (`COOKIE_SECRET`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `MONGO_ROOT_PASSWORD`) bằng chuỗi ngẫu nhiên sinh từ `openssl rand -hex 32` (`src/config/env.js` sẽ tự fail-fast nếu phát hiện chuỗi mẫu yếu ở production).

### Cách 2: Chạy Local (Node.js 22.x)

1. **Cài đặt thư viện & cấu hình môi trường:**
   ```bash
   npm install
   cp .env.example .env
   ```
   *(Yêu cầu dịch vụ MongoDB đang chạy cục bộ theo `MONGODB_URI`, hoặc khởi động nhanh MongoDB bằng `docker compose up -d mongodb`. Thư viện `mongodb-memory-server` chỉ được dùng trong bộ kiểm thử Jest `npm test`).*

2. **Biên dịch CSS (Tailwind CSS v4) & nạp dữ liệu mẫu:**
   ```bash
   npm run build:css
   npm run seed          # Dữ liệu chuẩn tiếng Việt
   # Hoặc: npm run seed -- --big   (10.000 việc làm, 500 công ty, 2.000 ứng viên)
   ```

3. **Khởi động server:**
   ```bash
   npm run dev           # Môi trường phát triển (nodemon)
   # Hoặc: npm start     # Môi trường production
   ```

### Tài Khoản Dùng Thử Mẫu (Sau khi chạy `npm run seed`)

| Vai trò | Email đăng nhập | Mật khẩu | Mô tả |
| :--- | :--- | :--- | :--- |
| **Nhà tuyển dụng (Active)** | `employer1@lg-cns-viet-nam.vn` | `12345678aA` | Đăng tin, ATS duyệt CV, đặt lịch phỏng vấn, Analytics |
| **Nhà tuyển dụng (Pending)** | `employer2@fpt-software.vn` | `12345678aA` | Tài khoản chờ duyệt (bị chặn đăng tin mới) |
| **Ứng viên** | `candidate1@gmail.com` .. `candidate15@gmail.com` | `12345678aA` | Hồ sơ IT, xuất CV PDF, nộp đơn, lưu việc & Job Alert |

> **Tài khoản Superadmin:** Không tạo mật khẩu cứng trong `seed.js`. Chạy `npm run create-admin` (hỗ trợ nhập tương tác qua CLI hoặc qua biến môi trường `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`) để khởi tạo tài khoản Superadmin.

---

## 5. Các Lệnh Thực Thi Hệ Thống

| Câu lệnh | Mô tả tác vụ |
| :--- | :--- |
| `npm run dev` | Chạy server phát triển với `nodemon` tại cổng `3000` |
| `npm start` | Khởi động server chế độ production |
| `npm run build:css` | Biên dịch & nén Tailwind CSS v4 ra `public/assets/css/tailwind.css` (~108.5 KB) |
| `npm run seed` | Nạp dữ liệu mẫu tiêu chuẩn tiếng Việt |
| `npm run seed -- --big` | Nạp bộ dữ liệu thử tải lớn (10.000 việc làm) |
| `npm run benchmark` | Đo hiệu năng truy vấn với `explain("executionStats")` trên 10.000 bản ghi |
| `npm run create-admin` | Tạo tài khoản Superadmin qua CLI tương tác |
| `npm test` | Chạy toàn bộ **54+ test suites / 632+ test cases** (Jest + Supertest) |
| `npm run test:coverage` | Chạy Jest kèm coverage gate |
| `npm run test:e2e` | Chạy **4 Playwright E2E specs** (Public, Candidate, Employer ATS, Admin) |
| `npm run lint` | Kiểm tra chất lượng mã nguồn với ESLint (0 errors) |
| `npm run format` | Định dạng mã nguồn tự động với Prettier |

---

## 6. Kiểm Thử Tự Động & Hiệu Năng

- **Automated Testing:** **632+ Jest test cases trên 54+ test suites** + **4 Playwright E2E specs** (`e2e/01-public-browse.spec.js` → `e2e/04-admin-moderation.spec.js`) — bao phủ unit, integration, phân quyền RBAC, phiên đăng nhập đồng thời, bảo mật red-team (`tests/redteam_security.test.js`, `tests/security_audit.test.js`, `tests/security_infra_fixes.test.js`), và hồi quy QA 4 phân hệ. *(Số lượng kiểm thử chính xác được chốt sau bước verify trên CI).*
- **Database Benchmark (10.000 việc làm):** Các truy vấn lọc đa chiều, lọc kỹ năng, quản lý tin NTD và quản lý CV ứng viên đều dùng **`IXSCAN` (không `COLLSCAN`)** với độ trễ **1–5 ms** cho các truy vấn lọc cốt lõi; riêng tìm kiếm từ khóa tiếng Việt không dấu dùng `$regex` trên `searchText` đã pre-filter theo Compound Index (chi tiết trong [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)).
- **CI/CD Pipeline:** Tự động chạy `npm audit`, build CSS, ESLint warning ratchet gate, Jest coverage gate trên **Node 22.x**, 4 Playwright E2E specs, build Docker image, kiểm tra `/healthz` + `/health`, xác minh container thoát sạch mã `0` khi nhận tín hiệu `SIGTERM`, và post-deploy health check ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

---

## 7. Cấu Trúc Thư Mục & Tài Liệu Kỹ Thuật

```text
vn-itjobs/
├── .github/workflows/ci.yml   # CI Pipeline (Node 22.x + E2E + Docker SIGTERM + Deploy health check)
├── docs/
│   ├── REVIEWER_GUIDE.md      # Hướng dẫn review 4 phân luồng & kịch bản 10 phút
│   ├── SPECIFICATIONS.md      # Đặc tả nghiệp vụ, 17 models & phân hệ
│   ├── DECISIONS.md           # Architectural Decision Records (ADR) & trade-offs
│   └── PERFORMANCE.md         # Báo cáo benchmark 10.000 bản ghi, Cache TTLs & Index Matrix
├── api/index.js               # Entrypoint triển khai Vercel Serverless
├── e2e/                       # 4 Playwright E2E specs (Public, Candidate, Employer, Admin)
├── public/                    # Static assets, OpenAPI 3.1 spec, llms.txt
├── src/
│   ├── app.js & server.js     # Express app, middlewares, global error handler & graceful shutdown
│   ├── config/                # ENV validation (Zod), DB connection, Constants
│   ├── controllers/           # 41 controller/helper files (client, candidate, employer, admin, ai, mcp, sitemap)
│   ├── middlewares/           # Auth, CSRF, Flash, Locals, RateLimit, RequestContext, Upload (4MB)
│   ├── models/                # 17 Mongoose models & Compound/Multikey/TTL/Text indexes
│   ├── routes/                # 5 bộ router phân hệ (client, candidate, employer, admin, ai)
│   ├── services/              # 22 top-level services (40 modules gồm ai/, job/, mail/, storage/)
│   ├── validators/            # Zod schemas & validate.middleware.js
│   └── scripts/               # Seed, Benchmark, Create-admin, Export SQL
├── tests/                     # 54+ Jest test suites (632+ test cases)
├── views/                     # Pug SSR layouts, pages, admin, partials & mixins
├── Dockerfile                 # Multi-stage production container (non-root)
└── docker-compose.yml         # Orchestration App + MongoDB 7.0 (root auth + healthcheck)
```
