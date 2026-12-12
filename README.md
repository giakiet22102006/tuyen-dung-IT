# VN.ITJobs — Nền Tảng Tuyển Dụng IT, ATS & Cổng Quản Trị Chuyên Biệt

[![Live Demo](https://img.shields.io/badge/Live%20Demo-vnitjobs.me-0f172a?style=flat&logo=vercel)](https://vnitjobs.me/)
[![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![TailwindCSS v4](https://img.shields.io/badge/TailwindCSS-v4.1-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![MongoDB & Mongoose](https://img.shields.io/badge/Mongoose-9.13-47a248?logo=mongodb&logoColor=white)](https://mongoosejs.com/)
[![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ed?logo=docker&logoColor=white)](./Dockerfile)
[![Tests](https://img.shields.io/badge/Tests-733%20Jest%20(64%20Suites)%20%2B%205%20E2E-16a34a)](#7-kiểm-thử-tự-động--hiệu-năng)
[![Code Style](https://img.shields.io/badge/Code%20Style-ESLint%20%7C%20Prettier-6366f1)](#6-các-lệnh-thực-thi-hệ-thống)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308)](LICENSE)

> **Live Demo:** [https://vnitjobs.me/](https://vnitjobs.me/) · **API Spec:** `/openapi.json` · **Agent Context:** `/llms.txt`

> [!IMPORTANT]
> **Dành cho Technical Reviewer:** Bắt đầu tại **[`docs/REVIEWER_GUIDE.md`](./docs/REVIEWER_GUIDE.md)** để xem sơ đồ 4 phân luồng người dùng, kịch bản review nhanh trong 10 phút và các điểm kiểm chứng bảo mật/kiến trúc trọng tâm (kèm ADRs tại [`docs/DECISIONS.md`](./docs/DECISIONS.md) và benchmark tại [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)).

**VN.ITJobs** là nền tảng tuyển dụng công nghệ thông tin full-stack kết hợp hệ thống quản trị ứng viên (**ATS**) và trợ lý **AI (Google Gemini)**, xây dựng theo kiến trúc **Server-Side Rendering (SSR)** với **Express.js**, **Pug**, **Tailwind CSS v4** và **MongoDB/Mongoose**. Hệ thống bao phủ trọn vẹn 4 phân hệ (**Public**, **Candidate**, **Employer ATS**, **Admin CMS**) — tập trung thực chiến vào **Bảo mật đa tầng**, **Hiệu năng truy vấn có kiểm chứng (`IXSCAN`)** và **Khả năng vận hành Production (Docker + CI/CD)**.

<div align="center">
  <br>
  <img src="./docs/screenshots/00-terminal-show.png" width="800" alt="Màn chào trong terminal VN.ITJobs: logo neon và đường chân trời IT">
  <br>
  <sub>Màn chào hiện mỗi lần chạy <code>npm run dev</code> · Chạy full-screen với <code>npm run vnitjobs</code></sub>
</div>

---

## 1. Giao Diện Thực Tế (UI Showcase)

| Trang chủ & AI Matching | Tìm kiếm & Lọc việc làm IT đa chiều |
| :---: | :---: |
| ![Trang chủ VN.ITJobs](./docs/screenshots/01-homepage.png) | ![Tìm kiếm việc làm IT](./docs/screenshots/02-job-search.png) |

| Tra cứu & So sánh Lương IT (Salary Benchmark) | Danh sách Công ty IT & Đánh giá |
| :---: | :---: |
| ![Salary Benchmarking](./docs/screenshots/03-salary-benchmark.png) | ![Danh sách Công ty IT](./docs/screenshots/04-companies.png) |

---

## 2. Kiến Trúc Hệ Thống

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

## 3. Tính Năng Cốt Lõi Theo Phân Hệ

| Phân hệ | Tính năng nổi bật |
| :--- | :--- |
| **Công khai (Public)** | Tìm kiếm việc làm đa chiều (tiếng Việt không dấu/fuzzy, kỹ năng, đãi ngộ IT), trang công ty & review, **Salary Benchmark**, **Blog IT**, SEO (`sitemap.xml`, `robots.txt`, OpenGraph) và AI Agent Discovery (`/openapi.json`, `/llms.txt`, MCP). |
| **Ứng viên (Candidate)** | Đăng ký OTP / **Google OAuth 2.0**, quản lý hồ sơ IT, **tạo & xuất CV PDF Unicode tiếng Việt** (`pdfkit`), nộp CV PDF riêng tư (giới hạn **4MB**), theo dõi & rút đơn (`pending`), lưu việc, theo dõi công ty và **Job Alert** (`instant`/`daily`/`weekly`). |
| **Nhà tuyển dụng (Employer ATS)** | Quy trình duyệt tài khoản trước khi đăng tin, quản lý JD (nháp/công khai), **ATS duyệt CV inline** (`Cache-Control: private, no-store`, rating, ghi chú, chuyển trạng thái), **đặt lịch phỏng vấn kèm file `.ics`**, **Team RBAC**, **Talent Pool** và **Analytics**. |
| **Quản trị (Admin CMS)** | Cổng tách biệt (`ADMIN_PATH`, cookie `itj_admin_token` & `ADMIN_JWT_SECRET` riêng), bảo vệ **2FA/OTP**, duyệt/khóa NTD, kiểm duyệt tin & đánh giá, quản lý Blog/Feedback, cấu hình động (TTL 60s) và **Audit Logs** (TTL 365 ngày). |
| **AI Assistant (Gemini)** | Chatbot có tool-calling, **sàng lọc & chấm điểm CV** (`pdf-parse` + fallback OCR đa phương thức), gợi ý **luyện phỏng vấn** theo JD — có cơ chế fallback an toàn khi thiếu API key. |

---

## 4. Điểm Nhấn Kỹ Thuật & Bảo Mật

- **Xác thực & Thu hồi phiên tức thời:** Cookie `HttpOnly` tách riêng User (`itj_token`) và Admin (`itj_admin_token`), kết hợp **`tokenVersion`** để vô hiệu hóa mọi phiên ngay lập tức khi đổi mật khẩu hoặc khóa tài khoản.
- **Phòng thủ đa tầng (Defense-in-Depth):** `csrf-csrf` (Double Submit Cookie), Rate Limiting đa lớp (IPv6 `/64` + Upstash Redis atomic `PEXPIRE NX`, giới hạn theo cặp `IP + Email`), kiểm tra **Magic Bytes nhị phân** khi upload (chặn PDF polyglot/JS độc hại, nén ảnh sang WebP qua `sharp`, trần **4MB**), XSS (`sanitize-html`), NoSQL Sanitize, `hpp`, Pino URL secret redaction và `helmet` CSP + SRI.
- **Tối ưu Database (Zero-COLLSCAN cho luồng cốt lõi):** Compound Index theo quy tắc **ESR**, Multikey Index cho `skills.slug`, TTL Index cho `AuditLog`/`Otp` và Aggregation (`$group`) khử N+1 query.
- **Production-Ready DevOps:** `Dockerfile` multi-stage 3 tầng (non-root `node`, `HEALTHCHECK`, `SIGTERM` graceful shutdown) và GitHub Actions CI chạy trên **Node 22.x**.

<details>
<summary><strong>Xem chi tiết thiết kế bảo mật & trade-off tìm kiếm tiếng Việt</strong></summary>

- **Upload & Private CV Stream:** Không tin tưởng `Content-Type` hay phần mở rộng; xác thực chữ ký nhị phân (JPEG/PNG/WebP/`%PDF-` + `%%EOF`), chặn cả hex-escaped PDF JS (`/#4A#53`), áp trần **4MB** tương thích giới hạn 4.5MB của Vercel Serverless, và stream CV riêng tư với header `Cache-Control: private, no-store`.
- **Trade-off tìm kiếm tiếng Việt không dấu:** Dùng `$regex` trên trường chuẩn hóa `searchText` (pre-filter qua Compound Index trước khi lọc ở tầng FETCH) để khớp chuỗi con linh hoạt tốt hơn MongoDB `$text`; sẵn sàng nâng cấp lên **MongoDB Atlas Search** khi quy mô vượt ngưỡng lớn (xem đầy đủ trong [`docs/DECISIONS.md`](./docs/DECISIONS.md)).

</details>

---

## 5. Hướng Dẫn Cài Đặt & Khởi Chạy

### Cách 1: Chạy nhanh bằng Docker Compose (Khuyến nghị)
Chỉ cần cài [Docker Desktop](https://www.docker.com/products/docker-desktop/), copy file cấu hình mẫu rồi khởi chạy — ứng dụng và MongoDB 7.0 (có root authentication) sẽ tự động build, kết nối và chạy healthcheck:

```bash
cp .env.example .env && docker compose up --build -d
```

Truy cập ứng dụng tại `http://localhost:3000` (cổng quản trị: `http://localhost:3000/admin`).

> **Lưu ý Production:** File `.env.example` đặt mặc định `NODE_ENV=development` để chạy thử local mượt out-of-the-box. Khi triển khai thật, bắt buộc đặt `NODE_ENV=production` và thay toàn bộ secret (`COOKIE_SECRET`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `MONGO_ROOT_PASSWORD`) bằng chuỗi sinh từ `openssl rand -hex 32` (`src/config/env.js` sẽ fail-fast nếu phát hiện chuỗi mẫu yếu ở production).

### Cách 2: Chạy Local (Node.js 22.x)

```bash
# 1. Cài đặt thư viện & cấu hình môi trường
npm install
cp .env.example .env

# 2. Biên dịch Tailwind CSS v4 & nạp dữ liệu mẫu (yêu cầu MongoDB đang chạy)
npm run build:css
npm run seed          # Dữ liệu chuẩn tiếng Việt (hoặc: npm run seed -- --big cho 10.000 việc làm)

# 3. Khởi động server
npm run dev           # Môi trường phát triển (nodemon)
# hoặc: npm start     # Môi trường production
```

*(Có thể bật nhanh MongoDB cục bộ bằng `docker compose up -d mongodb`. Thư viện `mongodb-memory-server` chỉ dùng trong bộ test Jest `npm test`.)*

### Tài Khoản Dùng Thử Mẫu (Sau khi chạy `npm run seed`)

| Vai trò | Email đăng nhập | Mật khẩu | Mô tả |
| :--- | :--- | :--- | :--- |
| **Nhà tuyển dụng (Active)** | `employer1@lg-cns-viet-nam.vn` | `12345678aA` | Đăng tin, ATS duyệt CV, đặt lịch phỏng vấn, Analytics |
| **Nhà tuyển dụng (Pending)** | `employer2@fpt-software.vn` | `12345678aA` | Tài khoản chờ duyệt (bị chặn đăng tin mới) |
| **Ứng viên** | `candidate1@gmail.com` .. `candidate15@gmail.com` | `12345678aA` | Hồ sơ IT, xuất CV PDF, nộp đơn, lưu việc & Job Alert |

> **Tài khoản Superadmin:** Không lưu mật khẩu cứng trong `seed.js`. Chạy `npm run create-admin` (CLI tương tác hoặc biến môi trường `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`) để khởi tạo.

---

## 6. Các Lệnh Thực Thi Hệ Thống

| Câu lệnh | Mô tả tác vụ |
| :--- | :--- |
| `npm run dev` | Chạy màn chào terminal 4 giây rồi khởi động server `nodemon` tại cổng `3000` |
| `npm run vnitjobs` | Mở màn trình diễn terminal tương tác 8 hiệu ứng (`m` mở menu, `←/→` đổi cảnh, `q` thoát) |
| `npm start` | Khởi động server chế độ production |
| `npm run build:css` | Biên dịch & nén Tailwind CSS v4 ra `public/assets/css/tailwind.css` |
| `npm run seed` | Nạp dữ liệu mẫu tiêu chuẩn tiếng Việt (`-- --big` nạp 10.000 việc làm) |
| `npm run benchmark` | Đo hiệu năng truy vấn với `explain("executionStats")` trên 10.000 bản ghi |
| `npm run create-admin` | Tạo tài khoản Superadmin qua CLI tương tác |
| `npm test` | Chạy toàn bộ **64 test suites / 733 test cases** (Jest + Supertest) |
| `npm run test:coverage` | Chạy Jest kèm coverage gate |
| `npm run test:e2e` | Chạy **4 Playwright E2E specs (5 runs)** (Desktop + Mobile Chrome) |
| `npm run lint` | Kiểm tra chất lượng mã nguồn với ESLint (0 errors) |
| `npm run format` | Định dạng mã nguồn tự động với Prettier |

### Màn Chào Trong Terminal

`npm run dev` chạy hoạt cảnh 4 giây (0 dependency, thuần ANSI TrueColor) rồi giữ lại banner neon **VN.ITJOBS** phía trên log server. Bấm phím bất kỳ để bỏ qua (tự ẩn khi chạy CI / non-TTY).

```bash
npm run vnitjobs               # bản đầy đủ: m mở menu hiệu ứng, ←/→ đổi cảnh, q thoát
npm run vnitjobs -- lua        # mở thẳng một hiệu ứng bất kỳ
npm run vnitjobs -- --list     # xem toàn bộ danh sách hiệu ứng
```

Tên hiệu ứng hỗ trợ: `mang`, `matrix`, `radar`, `sao`, `lua`, `"cuc quang"`, `ham`, `"phao hoa"`, `auto`.

---

## 7. Kiểm Thử Tự Động & Hiệu Năng

- **Automated Testing:** **733 Jest test cases trên 64 test suites** + **4 Playwright E2E specs (5 runs: Desktop + Mobile Chrome)** (`e2e/01-public-browse.spec.js` → `e2e/04-admin-moderation.spec.js`) — bao phủ unit, integration, RBAC, phiên đăng nhập đồng thời, bảo mật red-team (`tests/redteam_security.test.js`, `tests/security_audit.test.js`, `tests/security_infra_fixes.test.js`) và hồi quy QA 4 phân hệ.
- **Database Benchmark (10.000 việc làm):** Các truy vấn lọc đa chiều, lọc kỹ năng, quản lý tin NTD và quản lý CV ứng viên đều dùng **`IXSCAN` (không `COLLSCAN`)** với độ trễ **1–5 ms** cho các truy vấn lọc cốt lõi (chi tiết tại [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)).
- **CI/CD Pipeline:** Tự động chạy `npm audit`, build CSS, ESLint warning ratchet gate, Jest coverage gate trên **Node 22.x**, 4 Playwright E2E specs, build Docker image, kiểm tra `/healthz` + `/health`, xác minh container thoát sạch mã `0` khi nhận `SIGTERM`, và post-deploy health check ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

---

## 8. Cấu Trúc Thư Mục & Tài Liệu Kỹ Thuật

```text
vn-itjobs/
├── .github/workflows/ci.yml   # CI Pipeline (Node 22.x + E2E + Docker SIGTERM + Deploy health check)
├── docs/
│   ├── REVIEWER_GUIDE.md      # Hướng dẫn review 4 phân luồng & kịch bản 10 phút
│   ├── SPECIFICATIONS.md      # Đặc tả nghiệp vụ, 17 models & phân hệ
│   ├── DECISIONS.md           # Architectural Decision Records (ADR) & trade-offs
│   ├── PERFORMANCE.md         # Báo cáo benchmark 10.000 bản ghi, Cache TTLs & Index Matrix
│   └── screenshots/           # Ảnh giao diện thực tế (Homepage, Search, Salary, Companies)
├── api/index.js               # Entrypoint triển khai Vercel Serverless
├── e2e/                       # 4 Playwright E2E specs (5 runs: Desktop + Mobile Chrome)
├── public/                    # Static assets, OpenAPI 3.1 spec, llms.txt
├── src/
│   ├── app.js & server.js     # Express app, middlewares, global error handler & graceful shutdown
│   ├── config/                # ENV validation (Zod), DB connection, Constants
│   ├── controllers/           # Controllers phân hệ (client, candidate, employer, admin, ai, mcp, sitemap)
│   ├── middlewares/           # Auth, CSRF, Flash, Locals, RateLimit, RequestContext, Upload (4MB)
│   ├── models/                # 17 Mongoose models & Compound/Multikey/TTL/Text indexes
│   ├── routes/                # 5 bộ router phân hệ (client, candidate, employer, admin, ai)
│   ├── services/              # Nghiệp vụ lõi (ai/, job/, mail/, storage/, ...)
│   ├── validators/            # Zod schemas & validate.middleware.js
│   └── scripts/               # Seed, Benchmark, Create-admin, Generate OG Image, Terminal Show
├── tests/                     # 64 Jest test suites (733 test cases)
├── views/                     # Pug SSR layouts, pages, admin, partials & mixins
├── Dockerfile                 # Multi-stage production container (non-root)
└── docker-compose.yml         # Orchestration App + MongoDB 7.0 (root auth + healthcheck)
```

---

## 9. Khắc Phục Sự Cố Thường Gặp (Troubleshooting)

- **Giao diện không ăn CSS sau khi sửa Pug/Tailwind:** Chạy lại `npm run build:css` (hoặc `npm run watch:css` khi dev) để biên dịch `public/assets/css/tailwind.css`.
- **Lỗi khởi động khi đặt `NODE_ENV=production`:** `src/config/env.js` chặn secret yếu/mặc định ở môi trường production — tạo secret mới bằng `openssl rand -hex 32` và cập nhật vào `.env`.
- **Docker thay đổi `.env` hoặc `docker-compose.yml` nhưng chưa áp dụng:** Chạy `docker compose up --build -d` (dừng sạch dữ liệu cũ dùng `docker compose down -v`).
- **Không push file `.env`:** File `.env` đã nằm trong `.gitignore`; chỉ chỉnh sửa `.env.example` khi thêm biến môi trường mới.

---

## 10. Tác Giả (Author)

**Gia Kiệt** ([@giakiet22102006](https://github.com/giakiet22102006))
- Thiết kế kiến trúc, phát triển Full-stack (Backend, SSR Frontend, Database Indexing, Security, AI Integration & DevOps CI/CD).
- Giấy phép mã nguồn: [MIT License](./LICENSE).
