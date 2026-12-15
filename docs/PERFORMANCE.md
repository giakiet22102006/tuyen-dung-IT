# Báo cáo Kiểm chuẩn Hiệu năng & Tối ưu hóa Hệ thống (PERFORMANCE.md)

Hệ thống **VN.ITJobs** được thiết kế và triển khai hướng đến thời gian phản hồi nhanh, loại bỏ N+1 Query ở các trang danh sách, bảo chứng `IXSCAN` cho toàn bộ truy vấn lọc/ATS cốt lõi, và minh bạch hóa các trade-off hiệu năng ở tầng tìm kiếm tiếng Việt, lưu trữ file và giới hạn Serverless.

---

## 1. Kết quả Benchmark Dữ liệu Lớn (10.000 Việc làm)

Kiểm chuẩn được thực thi tự động qua script `npm run benchmark` (`src/scripts/benchmark.js`) với cơ sở dữ liệu gồm **10.000 tin tuyển dụng**, **500 nhà tuyển dụng**, **2.000 ứng viên** và **1.000+ hồ sơ ứng tuyển**.

### Bảng tổng hợp ExecutionStats (`explain('executionStats')`)

| STT | Kịch bản Truy vấn | Điều kiện lọc & Sắp xếp | Kế hoạch thực thi (Winning Plan) | Docs Examined | Execution Time (DB) | Tổng thời gian (Roundtrip) | Ghi chú Index / COLLSCAN |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **01** | Tìm kiếm đa chiều (Bộ lọc nâng cao) | `city` + `position` + `workingForm` + `employerActive` + `moderation` + `deletedAt`, Sort `createdAt: -1` | `IXSCAN`<br>`idx_jobs_filter` | 0 - 9 | **0 ms** | **4.78 ms** | **IXSCAN (Không COLLSCAN)** |
| **02** | Lọc theo Kỹ năng công nghệ | `skills.slug` + `employerActive` + `moderation` + `deletedAt`, Sort `createdAt: -1` | `IXSCAN`<br>`idx_jobs_skill` | 9 - 10.000 | **61 ms** | **64.73 ms** | **IXSCAN (Không COLLSCAN)** |
| **03** | Tìm kiếm từ khóa tiếng Việt không dấu | `$regex` trên `searchText` + `employerActive` + `moderation` + `deletedAt`, Sort `createdAt: -1` | `IXSCAN` pre-filter + `FETCH` regex filter | Tùy độ chọn lọc của từ khóa | **~26 ms** | **~28.65 ms** | **Trade-off `$regex`:** pre-filter bằng Compound Index rồi lọc chuỗi con; nâng cấp sang **Atlas Search** khi vượt >100k tin |
| **04** | Quản lý tin đăng Nhà tuyển dụng | `employerId` + `deletedAt: null`, Sort `createdAt: -1` | `IXSCAN`<br>`idx_jobs_employer` | 9 | **0 ms** | **1.77 ms** | **IXSCAN (Không COLLSCAN)** |
| **05** | Quản lý CV đã nộp của Ứng viên | `candidateId` + `hiddenByCandidate: false`, Sort `createdAt: -1` | `IXSCAN`<br>`idx_app_candidate` | 9 | **0 ms** | **1.19 ms** | **IXSCAN (Không COLLSCAN)** |

> [!TIP]
> Các truy vấn lọc cốt lõi theo thành phố/cấp bậc/NTD/Ứng viên trên 10.000 bản ghi hoàn thành trong **1–5 ms** nhờ Compound Index (`IXSCAN`), không phát sinh `COLLSCAN`. Riêng truy vấn từ khóa tiếng Việt không dấu chấp nhận đánh đổi tầng `FETCH` cho `$regex` không neo đầu để khớp chuỗi con tự nhiên (VD: tìm `"node"` ra `"NodeJS"`), kết hợp `searchCache` (TTL 30s) để hấp thụ burst traffic.

---

## 2. Kiến trúc Chỉ mục (Indexes Matrix)

Hệ thống thiết lập các chỉ mục phức hợp phủ đúng hướng lọc và sắp xếp theo quy tắc **ESR (Equality -> Sort -> Range)**:

### 2.1. Collection `jobs`
- `{ slug: 1 }` (Unique): Truy vấn chi tiết việc làm tức thì qua B-Tree lookup O(log n).
- `{ employerActive: 1, moderation: 1, deletedAt: 1, city: 1, position: 1, workingForm: 1, createdAt: -1 }`: Chỉ mục chính cho trang tìm kiếm công khai `/search`.
- `{ employerId: 1, deletedAt: 1, createdAt: -1 }`: Dành cho trang quản lý việc làm phía nhà tuyển dụng.
- `{ "skills.slug": 1, employerActive: 1, moderation: 1, deletedAt: 1, createdAt: -1 }`: Chỉ mục đa khóa (multikey index) tối ưu tìm kiếm theo công nghệ.
- `{ employerActive: 1, moderation: 1, deletedAt: 1, employerId: 1 }`: Tối ưu đếm và lọc việc làm công khai theo nhà tuyển dụng.
- `{ employerActive: 1, moderation: 1, isDraft: 1, deletedAt: 1, createdAt: -1 }`: Tối ưu loại trừ tin nháp (`isDraft`) trên danh sách công khai.
- `{ employerActive: 1, moderation: 1, deletedAt: 1, salaryMax: -1, createdAt: -1 }`, `{ employerActive: 1, moderation: 1, deletedAt: 1, viewsCount: -1, createdAt: -1 }`, `{ employerActive: 1, moderation: 1, deletedAt: 1, deadline: 1, createdAt: -1 }`: Bộ ESR compound index cho sắp xếp theo lương, lượt xem và lọc hạn nộp hồ sơ (`deadline`).
- `{ deletedAt: 1, createdAt: -1 }`: Phục vụ danh sách quản trị Admin. *(Lưu ý: tìm kiếm từ khóa tiếng Việt không dấu dùng `$regex` trên trường `searchText` sau bước pre-filter bằng Compound Index — không dùng MongoDB text index).*

### 2.2. Collection `applications`
- `{ jobId: 1, candidateId: 1 }` (Unique): Ngăn chặn triệt để việc nộp trùng hồ sơ ở cấp độ database.
- `{ employerId: 1, hiddenByEmployer: 1, createdAt: -1 }`: Tối ưu trang `/employer/cvs`.
- `{ candidateId: 1, hiddenByCandidate: 1, createdAt: -1 }`: Tối ưu trang `/candidate/applied-jobs`.

### 2.3. Collection `auditlogs` & `otps`
- `auditlogs`: `{ createdAt: 1 }` (`expireAfterSeconds: 31536000`) — **TTL Index**, MongoDB tự động xóa nhật ký cũ hơn 365 ngày mà không cần cron job phụ trợ; `{ adminId: 1, createdAt: -1 }` tối ưu lọc theo quản trị viên.
- `otps`: TTL Index tự động dọn mã OTP hết hạn.

---

## 3. Chiến lược Khử triệt để N+1 Queries

Tại các màn hình danh sách, hệ thống không thực hiện truy vấn lặp trong vòng lặp (`Promise.all(list.map(...))`):
1. **Số lượng việc làm của Công ty (`/companies`, `/admin/employers`):**
   - Thay vì lặp qua 10 công ty và đếm job 10 lần, hệ thống thực hiện duy nhất 1 lệnh aggregation nhóm theo mảng ID của trang hiện tại:
   ```javascript
   const jobCounts = await Job.aggregate([
     { $match: { employerId: { $in: empIds }, deletedAt: null } },
     { $group: { _id: "$employerId", count: { $sum: 1 } } }
   ]);
   ```
2. **Số lượng CV ứng viên đã nộp (`/admin/candidates`):**
   - Tương tự, gom nhóm qua 1 câu lệnh aggregate `$group` theo `candidateId`.

---

## 4. Chiến lược Caching & Distributed Rate Limiting

### 4.1. In-Memory Cache (`node-cache`) theo tầng TTL thực tế
| Bộ nhớ đệm | File định nghĩa | TTL thực tế | Mục đích & Cơ chế xóa cache |
| :--- | :--- | :---: | :--- |
| **`menuCache`** | `src/services/menu.service.js` | **60s (Vercel) / 1800s (Standalone)** | Lưu Top kỹ năng, Top nhà tuyển dụng, danh sách thành phố cho Header/Navigation. Rút ngắn xuống 60s trên Vercel Serverless để giảm lệch giữa các instance; xóa chủ động qua `clearMenuCache()`. |
| **`statsCache`** | `src/services/job.service.js` | **60s (Vercel) / 600s (Standalone)** | Lưu số liệu thống kê tổng quan & Top nhà tuyển dụng. Rút ngắn xuống 60s trên Vercel; xóa chủ động qua `clearStatsCache()`. |
| **`searchCache`** | `src/services/job.service.js` | **15s (Vercel) / 30s (Standalone)** | Bounded short-TTL cache (`maxKeys: 200`) cho các truy vấn `/search` công khai nhằm hấp thụ burst traffic trên MongoDB Atlas free/shared tier. |
| **`Setting` cache** | `src/models/setting.model.js` | **60 giây** | Cache cấu hình trang `/about` và Footer (tránh query `Setting.getSettings()` trên mỗi request qua `locals.middleware.js`). |

### 4.2. Distributed Rate Limiting (Upstash Redis REST)
- Khi cấu hình `UPSTASH_REDIS_REST_URL` và `UPSTASH_REDIS_REST_TOKEN`, `src/utils/upstashRateLimitStore.js` sử dụng **single-pipeline atomic command** (`INCR` + `PEXPIRE <key> <windowMs> NX` + `PTTL`) trong một HTTP round-trip duy nhất.
- Cờ `NX` đảm bảo TTL chỉ được gắn nguyên tử khi key chưa có hạn — vừa triệt tiêu race condition mất TTL (key sống vĩnh viễn) trên môi trường Serverless đa instance, vừa giảm một nửa độ trễ mạng so với gọi 2 request tuần tự.

---

## 5. Tối ưu Hóa Tài nguyên, Upload & Truyền tải

- **Nén HTTP:** Tích hợp middleware `compression()` với Gzip/Brotli, giảm đáng kể dung lượng HTML/JSON truyền qua mạng (khoảng 70–80%).
- **Xử lý Ảnh qua Sharp:**
  - Logo công ty được chuẩn hóa kích thước tối đa **220x220 px** (`LOGO_MAX_DIMENSION = 220`, WebP quality 82) và tự động downscale nếu phục hồi ảnh cũ quá khổ từ `StoredFile`.
  - Avatar ứng viên và ảnh môi trường làm việc được chuyển đổi sang định dạng **WebP** qua `sharp` (ảnh công việc giới hạn chiều rộng **1280px**, giữ tỷ lệ).
- **Giới hạn Upload 4MB đồng bộ 1 nguồn (`UPLOAD_LIMITS`):** `src/config/constants.js` định nghĩa tập trung `CV_MAX_MB: 4`, `AVATAR_MAX_MB: 2`, `LOGO_MAX_MB: 2`, `JOB_IMAGE_MAX_MB: 1` (tối đa 4 ảnh) và dùng chung giữa `upload.middleware.js`, `locals.middleware.js` và client JS để nằm an toàn dưới ngưỡng payload 4.5MB của Vercel Serverless Functions.
- **Stream CV Riêng tư:** File PDF CV được trả về qua `setPdfInlineHeaders()` với `Cache-Control: private, no-store`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'` và `X-Content-Type-Options: nosniff` (gồm cả `/candidate/profile/default-cv/pdf` trong `vercel.json`).
- **CSS Compile:** Tailwind CSS v4 CLI biên dịch ở chế độ `--minify` tạo ra file `public/assets/css/tailwind.css` dung lượng **121.2 KB** (124,080 bytes trước nén Gzip/Brotli).
- **Installable PWA & Standalone Splash (`0ms` Web LCP):** Màn splash thương hiệu mặc định `display: none` trên trình duyệt web thường (chỉ chạy ở chế độ `standalone` 1 lần/phiên qua `sessionStorage`), toàn bộ hoạt ảnh dùng GPU-composited `transform`/`opacity`, tôn trọng `prefers-reduced-motion`, kèm `?v=` cache-busting tương thích header `immutable` 1 năm trên Vercel CDN.
