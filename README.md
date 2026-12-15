<div align="center">

<img src="./public/assets/images/logo.svg" width="84" alt="Logo VN.ITJobs" />

# VN.ITJobs

### Nền tảng Tuyển dụng IT Full-Stack, Employer ATS & Trợ lý Tuyển dụng AI

Nền tảng tuyển dụng IT & hệ thống quản lý hồ sơ ứng viên (ATS) full-stack xây dựng với **Express.js**, **Pug SSR**, **Tailwind CSS v4**, **MongoDB/Mongoose** và **Google Gemini AI** — tối ưu truy vấn **Zero-COLLSCAN (`IXSCAN`)** và kiến trúc **bảo mật đa tầng (defense-in-depth)**.

[![Demo Trực Tiếp](https://img.shields.io/badge/Demo_Trực_Tiếp-vnitjobs.me-0088FF?style=for-the-badge&logo=vercel&logoColor=white)](https://vnitjobs.me/)
[![CI](https://img.shields.io/github/actions/workflow/status/giakiet22102006/tuyen-dung-IT/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/giakiet22102006/tuyen-dung-IT/actions/workflows/ci.yml)
[![Kiểm Thử](https://img.shields.io/badge/Kiểm_Thử-754_Jest_%2B_5_E2E-16a34a?style=for-the-badge&logo=jest&logoColor=white)](#7-kiểm-thử-tự-động-và-hiệu-năng)

![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4.3-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)
![Mongoose](https://img.shields.io/badge/Mongoose-9.13-47a248?style=flat-square&logo=mongodb&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google_Gemini-AI-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ed?style=flat-square&logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/Giấy_Phép-MIT-eab308?style=flat-square)](./LICENSE)

[**Demo trực tiếp**](https://vnitjobs.me/) &nbsp;|&nbsp; [**Giao diện**](#1-giao-diện-hệ-thống) &nbsp;|&nbsp; [**Kiến trúc**](#2-kiến-trúc-hệ-thống) &nbsp;|&nbsp; [**Cài đặt nhanh**](#5-cài-đặt-và-khởi-chạy-nhanh) &nbsp;|&nbsp; [**Terminal Show**](#terminal-splash-show) &nbsp;|&nbsp; [**Hướng dẫn Review**](./docs/REVIEWER_GUIDE.md)

<br />

<img src="./docs/screenshots/00-terminal-show.png" width="800" alt="Trình diễn Terminal Splash VN.ITJobs: hoạt ảnh khởi động và skyline IT" />

<sub>Hoạt ảnh APNG 72 khung hình hiển thị mỗi lần chạy <code>npm run dev</code> · Mở màn trình diễn tương tác 8 hiệu ứng toàn màn hình bằng <code>npm run vnitjobs</code></sub>

</div>

---

> [!IMPORTANT]
> **Dành cho Reviewer / Nhà tuyển dụng kỹ thuật:** Bắt đầu từ **[`docs/REVIEWER_GUIDE.md`](./docs/REVIEWER_GUIDE.md)** để xem sơ đồ 4 phân luồng người dùng, kịch bản review nhanh trong 10 phút và các điểm kiểm chứng kiến trúc/bảo mật (kèm các ADR tại [`docs/DECISIONS.md`](./docs/DECISIONS.md) và báo cáo benchmark tại [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)). · **Tài liệu API:** `/openapi.json` · **Ngữ cảnh AI Agent:** `/llms.txt`

---

## 1. Giao diện Hệ thống

<table>
  <tr>
    <td width="50%"><img src="./docs/screenshots/01-homepage.png" alt="Trang chủ VN.ITJobs và AI Matching" /></td>
    <td width="50%"><img src="./docs/screenshots/02-job-search.png" alt="Tìm kiếm việc làm IT đa chiều" /></td>
  </tr>
  <tr>
    <td align="center"><b>Trang chủ &amp; So khớp việc làm bằng AI</b></td>
    <td align="center"><b>Tìm kiếm việc làm IT đa chiều</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="./docs/screenshots/03-salary-benchmark.png" alt="Tra cứu và so sánh mức lương IT" /></td>
    <td width="50%"><img src="./docs/screenshots/04-companies.png" alt="Danh sách công ty IT và đánh giá" /></td>
  </tr>
  <tr>
    <td align="center"><b>Tra cứu &amp; So sánh Lương IT</b></td>
    <td align="center"><b>Danh sách Công ty IT &amp; Đánh giá</b></td>
  </tr>
</table>

---

## 2. Kiến trúc Hệ thống

```mermaid
flowchart TB
    Client["Trình duyệt / Di động (PWA) / AI Agent"] --> Edge["Vercel Serverless / Docker Container"]
    Edge --> Sec["Tầng Bảo mật<br/>Helmet · Rate Limit (IPv6 /64 + Upstash Redis) · CSRF Double-Submit · HPP · NoSQL Sanitize"]
    Sec --> Auth["Xác thực & Phân quyền RBAC<br/>HttpOnly JWT · TokenVersion · 2FA/OTP · Google OAuth"]

    Auth --> M1["Cổng Công khai (Public)<br/>Tìm kiếm không dấu · Tra cứu lương · Cẩm nang IT"]
    Auth --> M2["Cổng Ứng viên (Candidate)<br/>IT Profile · Xuất CV PDF Unicode · Job Alerts"]
    Auth --> M3["Cổng Nhà tuyển dụng (Employer ATS)<br/>Quản lý tin · Kanban CV · Chấm điểm · Talent Pool · Analytics"]
    Auth --> M4["Cổng Quản trị (Admin CMS)<br/>Duyệt công ty · Kiểm duyệt · Audit Logs · Cấu hình"]
    Auth --> M5["Tầng AI & Agent<br/>Gemini Chatbot · Sàng lọc CV · Luyện phỏng vấn · MCP"]

    M1 & M2 & M3 & M4 --> DB[("MongoDB / Mongoose<br/>17 Models · Compound, Multikey & TTL Indexes")]
    M1 --> Cache["Node-Cache (In-Memory TTL)<br/>Menu 1800s · Stats 600s · Search 30s · Setting 60s"]
    M2 & M3 --> Storage["Storage Service (Trần 4MB)<br/>Kiểm tra Magic-Bytes · Nén Sharp WebP · Stream CV riêng tư"]
    M5 --> Gemini["Google Gemini API<br/>(+ Fallback nội bộ an toàn)"]
    M2 & M3 & M4 --> Mail["Nodemailer SMTP<br/>(OTP · Thư mời phỏng vấn · Job Alerts)"]
```

---

## 3. Tính năng cốt lõi theo phân hệ

| Phân hệ | Tính năng nổi bật |
| :--- | :--- |
| **Khách vãng lai (Public)** | Tìm kiếm việc làm đa chiều (tiếng Việt không dấu / gợi ý gần đúng, kỹ năng công nghệ, đãi ngộ IT), hồ sơ & đánh giá công ty, **Tra cứu Lương IT (Salary Benchmark)**, **Cẩm nang IT (Blog)**, **Installable PWA** (trang offline dự phòng, CSS View Transitions, thanh tiến trình chuyển trang GPU & màn hình chờ thương hiệu động), SEO (`sitemap.xml`, `robots.txt`, OpenGraph; *bản demo `vnitjobs.me` cố ý gắn `X-Robots-Tag: noindex, nofollow` để tránh index dữ liệu mẫu*), và AI Agent Discovery (`/openapi.json`, `/llms.txt`, MCP). |
| **Ứng viên (Candidate)** | Đăng ký xác thực OTP / **Google OAuth 2.0**, xây dựng **IT Profile** có cấu trúc, **tạo & xuất CV PDF hỗ trợ tiếng Việt Unicode** (`pdfkit`), nộp CV PDF riêng tư (tối đa **4MB**), theo dõi trạng thái & rút hồ sơ (`pending`), lưu việc làm, theo dõi công ty và đăng ký **Job Alerts** (`instant`/`daily`/`weekly`). |
| **Nhà tuyển dụng (Employer ATS)** | Quy trình Admin duyệt tài khoản trước khi đăng tin, quản lý JD (nháp/xuất bản), **hệ thống xem & xử lý CV nội tuyến** (`Cache-Control: private, no-store`, chấm sao, ghi chú, chuyển trạng thái Kanban), **đặt lịch phỏng vấn kèm file lịch `.ics`**, **phân quyền Đội ngũ (Team RBAC)**, **Kho ứng viên (Talent Pool)** và **Báo cáo Analytics**. |
| **Quản trị viên (Admin CMS)** | Phân vùng tách biệt (`ADMIN_PATH`, cookie `itj_admin_token` & `ADMIN_JWT_SECRET` riêng), bảo vệ **2FA/OTP qua Email**, duyệt/khóa nhà tuyển dụng, kiểm duyệt tin đăng & đánh giá, quản trị Cẩm nang IT / Phản hồi, cấu hình động (TTL 60s) và **Nhật ký hệ thống Audit Logs** (TTL tự dọn sau 365 ngày). |
| **Trợ lý AI (Google Gemini)** | Chatbot tuyển dụng hỗ trợ tool-calling, **AI chấm điểm & sàng lọc CV** (`pdf-parse` + dự phòng OCR đa phương thức), và **AI luyện phỏng vấn** bám sát JD — tự động chuyển sang fallback nội bộ mượt mà khi chưa cấu hình API key. |

---

## 4. Điểm nhấn Kỹ thuật và Bảo mật

- **Xác thực & Thu hồi phiên tức thì:** Tách biệt cookie `HttpOnly` giữa Người dùng (`itj_token`) và Quản trị viên (`itj_admin_token`), kết hợp trường **`tokenVersion`** để đá toàn bộ phiên đăng nhập cũ ngay lập tức khi đổi mật khẩu hoặc bị khóa tài khoản.
- **Bảo mật Đa tầng (Defense-in-Depth):** `csrf-csrf` (Double Submit Cookie), giới hạn tần suất đa tầng (IPv6 `/64` + Upstash Redis nguyên tử `PEXPIRE NX` có fallback biến môi trường Vercel Marketplace `KV_REST_API_URL/TOKEN`, bucket kết hợp `IP + Email`), kiểm tra **Magic-Bytes nhị phân khi upload** (chặn file giả mạo/PDF nhúng JS độc hại, nén WebP bằng `sharp`, trần **4MB**), **Bảo mật AI** (ẩn PII trong CV trước khi gửi Gemini, cách ly `<untrusted_data>`, chuẩn hóa ký tự ẩn zero-width chống vượt rào prompt injection, lọc secret/PII ở đầu ra), chống XSS (`sanitize-html`), NoSQL Sanitize, `hpp`, ẩn secret URL trên log Pino và `helmet` CSP + SRI. *(Xem chi tiết tại [`SECURITY.md`](./SECURITY.md))*
- **Tối ưu Cơ sở dữ liệu (Zero-COLLSCAN trên luồng chính):** Compound Index tuân thủ quy tắc **ESR**, Multikey Index cho `skills.slug`, TTL Index cho `AuditLog`/`Otp`, và pipeline Aggregation (`$group`) khử triệt để N+1 query.
- **Installable PWA & Trải nghiệm Di động:** Web App Manifest (`manifest.webmanifest`), Service Worker (`sw.js`) kèm trang dự phòng mất mạng (`offline.html`), CSS View Transitions + thanh tiến trình chuyển trang chạy trên GPU, màn hình chờ thương hiệu động cho chế độ standalone (**`0ms` ảnh hưởng LCP** trên trình duyệt web thường, chuẩn CSP không inline style, hỗ trợ `prefers-reduced-motion` + failsafe), bộ ảnh khởi động iOS và hậu tố `?v=` đồng bộ cache-busting với header `immutable` 1 năm trên CDN.
- **DevOps sẵn sàng Production:** `Dockerfile` đa tầng 3-stage (user non-root `node`, `HEALTHCHECK`, đóng kết nối êm đẹp khi nhận `SIGTERM`) và pipeline GitHub Actions CI chạy trên **Node 22.x**.

<details>
<summary><strong>Đi sâu kỹ thuật: Bảo mật upload &amp; đánh đổi tìm kiếm tiếng Việt</strong></summary>

- **Kiểm soát Upload & Stream CV riêng tư:** Không bao giờ tin tưởng `Content-Type` hay phần mở rộng file từ client; kiểm tra trực tiếp chữ ký nhị phân (JPEG/PNG/WebP/`%PDF-` + `%%EOF`), chặn các hành động JS trong PDF kể cả dạng mã hóa hex (`/#4A#53`), áp trần **4MB** khớp với giới hạn payload 4.5MB của Vercel Serverless và stream file CV riêng tư với header `Cache-Control: private, no-store`.
- **Đánh đổi Tìm kiếm tiếng Việt không dấu:** Dùng `$regex` trên trường chuẩn hóa `searchText` (lọc trước qua Compound Index trước khi vào bước `FETCH`) để khớp chuỗi con tự nhiên nơi MongoDB `$text` còn hạn chế; có thể nâng cấp mượt lên **MongoDB Atlas Search** khi quy mô vượt >100.000 tin (chi tiết tại [`docs/DECISIONS.md`](./docs/DECISIONS.md)).

</details>

---

## 5. Cài đặt và Khởi chạy nhanh

### Cách 1: Docker Compose (Khuyên dùng)

Cài đặt [Docker Desktop](https://www.docker.com/products/docker-desktop/), sao chép file cấu hình mẫu và khởi chạy — ứng dụng cùng MongoDB 7.0 (bật xác thực) sẽ tự động build, kết nối và kiểm tra healthcheck:

```bash
cp .env.example .env && docker compose up --build -d
```

Truy cập `http://localhost:3000` (Trang Quản trị Admin: `http://localhost:3000/admin`).

> **Lưu ý Production:** `.env.example` mặc định `NODE_ENV=development` để reviewer khởi chạy local nhanh gọn. Khi chạy production, bắt buộc đặt `NODE_ENV=production` và thay toàn bộ khóa bí mật (`COOKIE_SECRET`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `MONGO_ROOT_PASSWORD`) bằng chuỗi sinh từ `openssl rand -hex 32` (`src/config/env.js` sẽ chặn khởi động ngay nếu phát hiện khóa yếu/mặc định).

### Cách 2: Chạy trực tiếp trên máy (Node.js 22.x)

```bash
# 1. Cài đặt thư viện & cấu hình biến môi trường
npm install
cp .env.example .env

# 2. Biên dịch Tailwind CSS v4 & nạp dữ liệu mẫu (cần MongoDB đang chạy)
npm run build:css
npm run seed          # Bộ dữ liệu mẫu tiếng Việt (hoặc: npm run seed -- --big cho 10.000 việc làm)

# 3. Khởi động máy chủ
npm run dev           # Hoạt ảnh terminal 4 giây -> banner neon -> nodemon
# hoặc: npm start     # Chế độ production
```

*(Có thể bật nhanh MongoDB cục bộ bằng `docker compose up -d mongodb`. Thư viện `mongodb-memory-server` chỉ được dùng bên trong bộ test tự động `npm test`.)*

### Tài khoản Demo (Sau khi chạy `npm run seed`)

| Vai trò | Email | Mật khẩu | Quyền hạn chính |
| :--- | :--- | :--- | :--- |
| **Nhà tuyển dụng (Đã duyệt)** | `employer1@lg-cns-viet-nam.vn` | `12345678aA` | Đăng tin, ATS duyệt CV nội tuyến, hẹn phỏng vấn, xem Analytics |
| **Nhà tuyển dụng (Chờ duyệt)** | `employer2@fpt-software.vn` | `12345678aA` | Trạng thái chờ duyệt (bị chặn đăng tin cho tới khi Admin duyệt) |
| **Ứng viên** | `candidate1@gmail.com` .. `candidate15@gmail.com` | `12345678aA` | IT Profile, xuất CV PDF, ứng tuyển, lưu việc & đăng ký Job Alerts |

> **Tài khoản Superadmin:** Không bao giờ hardcode trong `seed.js`. Chạy `npm run create-admin` (CLI tương tác hoặc truyền biến môi trường `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`) để khởi tạo.

---

## 6. Các lệnh thường dùng

| Lệnh | Mô tả |
| :--- | :--- |
| `npm run dev` | Chạy hoạt ảnh terminal 4 giây rồi khởi động `nodemon` ở cổng `3000` |
| `npm run vnitjobs` | Mở trình diễn tương tác 8 hiệu ứng terminal (`m` mở menu, `←/→` đổi cảnh, `q` thoát) |
| `npm start` | Khởi động máy chủ ở chế độ production |
| `npm run build:css` | Biên dịch & nén Tailwind CSS v4 ra `public/assets/css/tailwind.css` |
| `npm run seed` | Nạp dữ liệu mẫu (`-- --big` sinh 10.000 tin tuyển dụng để benchmark) |
| `npm run benchmark` | Chạy kiểm chuẩn MongoDB `explain("executionStats")` trên 10.000 bản ghi |
| `npm run create-admin` | Tạo tài khoản Superadmin qua CLI tương tác |
| `npm test` | Chạy toàn bộ **67 test suites / 754 test cases** (Jest + Supertest) |
| `npm run test:coverage` | Chạy Jest kèm ngưỡng kiểm soát độ phủ code (coverage) |
| `npm run test:e2e` | Chạy **4 Playwright E2E specs (5 lượt chạy)** trên Desktop + Mobile Chrome |
| `npm run lint` | Kiểm tra chất lượng mã nguồn với ESLint (0 lỗi) |
| `npm run format` | Tự động định dạng mã nguồn bằng Prettier |

### Terminal Splash Show

`npm run dev` trình chiếu hoạt ảnh ANSI TrueColor 4 giây không phụ thuộc thư viện ngoài (tương thích tốt Windows Terminal) rồi giữ lại banner neon **VN.ITJOBS** gọn gàng phía trên log server. Nhấn phím bất kỳ để bỏ qua (tự tắt trong CI / môi trường non-TTY).

```bash
npm run vnitjobs               # trình diễn đầy đủ: m mở menu, ←/→ đổi hiệu ứng, q thoát
npm run vnitjobs -- lua        # nhảy thẳng vào hiệu ứng bất kỳ
npm run vnitjobs -- --list     # liệt kê danh sách hiệu ứng hỗ trợ
```

Các hiệu ứng hỗ trợ: `mang`, `matrix`, `radar`, `sao`, `lua`, `"cuc quang"`, `ham`, `"phao hoa"`, `auto`.

---

## 7. Kiểm thử Tự động và Hiệu năng

- **Kiểm thử Tự động:** **754 test cases Jest trên 67 test suites** + **4 Playwright E2E specs (5 lượt chạy: Desktop + Mobile Chrome)** (`e2e/01-public-browse.spec.js` → `e2e/04-admin-moderation.spec.js`) — bao phủ unit, integration, phân quyền RBAC, đồng thời nhiều phiên, PWA/điều hướng, kiểm thử bảo mật red-team (`tests/redteam_security.test.js`, `tests/security_audit.test.js`, `tests/security_infra_fixes.test.js`, `tests/ai_security_hardening.unit.test.js`) và hồi quy QA cả 4 phân hệ.
- **Kiểm chuẩn Cơ sở dữ liệu (10.000 việc làm):** Các truy vấn lọc đa chiều, lọc theo kỹ năng, danh sách tin Nhà tuyển dụng và hồ sơ CV Ứng viên đều chạy qua **`IXSCAN` (không `COLLSCAN`)** với độ trễ lõi **1–5 ms** (xem báo cáo đầy đủ tại [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md)).
- **Pipeline CI/CD:** Chạy tự động `npm audit`, biên dịch CSS, chốt chặn cảnh báo ESLint (`--max-warnings 15`), cổng coverage Jest trên **Node 22.x**, 4 Playwright E2E specs, build Docker image, kiểm tra probe `/healthz` + `/health`, xác nhận tắt sạch `SIGTERM` exit code `0`, và hậu kiểm sau khi deploy ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

---

## 8. Cấu trúc Thư mục và Tài liệu

```text
vn-itjobs/
├── .github/workflows/ci.yml   # CI Pipeline (Node 22.x + E2E + Docker SIGTERM + Hậu kiểm Deploy)
├── docs/
│   ├── REVIEWER_GUIDE.md      # Hướng dẫn review 4 phân hệ & kịch bản kiểm thử 10 phút
│   ├── SPECIFICATIONS.md      # Đặc tả kỹ thuật, 17 models & kiến trúc các phân hệ
│   ├── DECISIONS.md           # Hồ sơ Quyết định Kiến trúc (ADR) & phân tích đánh đổi
│   ├── PERFORMANCE.md         # Báo cáo benchmark 10.000 việc làm, Cache TTL & Ma trận Index
│   └── screenshots/           # Ảnh APNG terminal & ảnh chụp giao diện thực tế
├── api/index.js               # Điểm vào triển khai Vercel Serverless
├── bin/cli.js                 # Công cụ CLI chính thức (vn-itjobs search / salary / companies / mcp)
├── e2e/                       # 4 Playwright E2E specs (5 lượt chạy: Desktop + Mobile Chrome)
├── public/                    # Tài nguyên tĩnh, PWA manifest/SW/offline shell, OpenAPI 3.1, llms.txt
├── src/
│   ├── app.js & server.js     # Express app, middlewares, xử lý lỗi toàn cục & graceful shutdown
│   ├── config/                # Kiểm duyệt env bằng Zod, kết nối DB, hằng số dùng chung
│   ├── controllers/           # Controller theo phân hệ (client, candidate, employer, admin, ai, mcp, sitemap)
│   ├── middlewares/           # Auth, CSRF, Flash, Locals, RateLimit, RequestContext, Upload (trần 4MB)
│   ├── models/                # 17 Mongoose models & Compound/Multikey/TTL/Text indexes
│   ├── routes/                # 5 nhóm tuyến đường (client, candidate, employer, admin, ai)
│   ├── services/              # Dịch vụ lõi (ai/, job/, mail/, storage/, ...)
│   ├── validators/            # Schema Zod & validate.middleware.js
│   └── scripts/               # Seed, Benchmark, Create-admin, Sinh ảnh OG, Terminal Show
├── tests/                     # 67 Jest test suites (754 test cases)
├── views/                     # Giao diện Pug SSR (layouts, pages, admin, partials & mixins)
├── SECURITY.md                # Chính sách bảo mật & quy trình báo cáo lỗ hổng
├── Dockerfile                 # Container production đa tầng (user non-root)
└── docker-compose.yml         # Dựng đồng bộ App + MongoDB 7.0 (có auth & healthcheck)
```

---

## 9. Xử lý Sự cố thường gặp

- **Giao diện không cập nhật sau khi sửa Pug/Tailwind:** Chạy lại `npm run build:css` (hoặc mở `npm run watch:css` trong lúc code) để biên dịch lại `public/assets/css/tailwind.css`.
- **Lỗi khi khởi động ở `NODE_ENV=production`:** `src/config/env.js` tự động chặn nếu phát hiện khóa bí mật yếu/mặc định — hãy sinh khóa mới bằng `openssl rand -hex 32` và cập nhật vào `.env`.
- **Thay đổi trong `.env` hoặc `docker-compose.yml` chưa có hiệu lực:** Chạy `docker compose up --build -d` (dùng `docker compose down -v` nếu cần làm sạch volume DB).
- **Tuyệt đối không commit `.env`:** File `.env` đã được đưa vào `.gitignore`; hãy cập nhật `.env.example` mỗi khi thêm biến môi trường mới.

---

## 10. Tác giả

<div align="center">

**Nguyễn Gia Kiệt** ([@giakiet22102006](https://github.com/giakiet22102006))

Kiến trúc & Kỹ thuật Full-Stack (Backend, SSR Frontend, Tối ưu Index CSDL, Bảo mật, Tích hợp AI & DevOps CI/CD).

Phát hành theo [Giấy phép MIT](./LICENSE)

</div>
