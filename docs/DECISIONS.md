# Tài liệu Ghi nhận Quyết định Kiến trúc (DECISIONS.md)

Tài liệu này tổng hợp các quyết định kỹ thuật, kiến trúc cốt lõi và các đánh đổi (trade-offs) thực tế đang được áp dụng trong hệ thống **VN.ITJobs**.

---

## 1. Kiến trúc Server-Side Rendering (Express + Pug + Tailwind CSS v4) thay vì SPA

### Bối cảnh & Yêu cầu
VN.ITJobs là một cổng thông tin tuyển dụng công khai kết hợp hệ thống ATS/CMS nội bộ, nơi tốc độ tải trang đầu tiên (TTFB/LCP), khả năng lập chỉ mục SEO cho hàng nghìn tin tuyển dụng (`/jobs/:slug`, `/companies/:slug`, `/blog/:slug`) và chi phí vận hành đơn giản là ưu tiên hàng đầu.

### Quyết định & Đánh đổi
Sử dụng mô hình **Express.js + Pug Template Engine (SSR)** kết hợp **Tailwind CSS v4** (file CSS biên dịch duy nhất `121.2 KB` minified):
- **Ưu điểm:**
  - Tối ưu SEO và OpenGraph tự nhiên cho các trang tuyển dụng, công ty và cẩm nang IT mà không cần thêm tầng Next.js/SSR hydration phức tạp.
  - Kiến trúc hợp nhất (monolith sạch): không phải duy trì hai repo/pipeline riêng giữa Frontend SPA và Backend REST API, giảm độ trễ mạng client-server.
  - Dễ kiểm soát bảo mật cookie `HttpOnly` và CSRF Double-Submit cho toàn bộ form nghiệp vụ.
- **Đánh đổi:** Các màn hình tương tác giàu trạng thái (như Kanban Pipeline hoặc AI Chat widget) cần bổ sung JavaScript thuần phía client thay vì state reactive tự động của React/Vue.
- **Lưu ý môi trường Portfolio Demo (`noindex`):** Trên bản triển khai demo công khai (`vnitjobs.me`), `vercel.json` cố ý đặt header `X-Robots-Tag: noindex, nofollow` để tránh Google lập chỉ mục dữ liệu seed mẫu trong khi vẫn giữ đầy đủ `sitemap.xml`, `robots.txt` và thẻ OpenGraph sẵn sàng bật lại khi chạy production thực tế.

---

## 2. Xác thực JWT qua HttpOnly Cookie kết hợp `tokenVersion`

### Bối cảnh & Yêu cầu
JWT thông thường mang nhược điểm cố hữu là stateless: một khi đã phát hành, server không thể thu hồi token trước khi hết hạn. Khi người dùng bị khóa tài khoản hoặc đổi mật khẩu, token cũ vẫn có thể tiếp tục truy cập.

### Quyết định
- Lưu trữ JWT trong cookie `HttpOnly` với cờ `sameSite: 'lax'`, `secure: production`.
- Bổ sung trường `tokenVersion: { type: Number, default: 0 }` trong các model `Candidate`, `Employer` và `Admin`.
- Trong payload JWT chứa `{ id, role, tv }`.
- Trên mỗi request, middleware `authenticateUser` / `authenticateAdmin` truy vấn nhanh tài khoản bằng `.select("-password").lean()` để kiểm tra `status === 'active'`, `deletedAt === null` và `user.tokenVersion === payload.tv`.
- Khi người dùng đổi mật khẩu hoặc bị Quản trị viên khóa tài khoản:
  `user.tokenVersion += 1; await user.save();`
  Toàn bộ các phiên đăng nhập cũ trên mọi thiết bị lập tức bị vô hiệu hóa mà không cần hạ tầng Redis Blacklist phức tạp.
- **Đánh đổi so với Access Token ngắn + Refresh Token Rotation:** Vì ứng dụng chạy SSR Pug, mỗi request authenticated đằng nào cũng cần đọc hồ sơ tài khoản (`.lean()`) để render `res.locals` và kiểm tra trạng thái khóa/xóa mềm — do đó kiểm tra `tokenVersion` đi kèm trong **0 extra DB query** và loại bỏ độ phức tạp của bảng refresh-token family. Đánh đổi là phiên xác thực không hoàn toàn stateless 100% và thu hồi ở mức toàn tài khoản (single-session / kick-all) thay vì thu hồi chọn lọc từng thiết bị.

---

## 3. Cách ly Độc lập Phân quyền Admin (`itj_admin_token`)

### Quyết định
- Khu vực Quản trị Admin chạy trên tiền tố cấu hình linh hoạt qua biến môi trường `ADMIN_PATH` (mặc định `/admin`).
- Sử dụng tên cookie hoàn toàn riêng biệt `itj_admin_token` và khóa ký mật riêng `ADMIN_JWT_SECRET`.
- Tuyệt đối không tái sử dụng token giữa User thường và Admin. Một ứng viên hoặc nhà tuyển dụng đang đăng nhập không thể sử dụng phiên đó để thâm nhập trang Admin.
- Toàn bộ trang Admin được bảo vệ bởi **2FA/OTP qua Email**, header `X-Robots-Tag: noindex, nofollow`, và bộ giới hạn tần suất đăng nhập chặt chẽ (`adminLoginRateLimiter`: 5 lần thử/15 phút).

---

## 4. Bảo vệ Chống tấn công CSRF (Double Submit Cookie qua `csrf-csrf`)

### Quyết định
- Do sử dụng kiến trúc SSR với Form submit truyền thống và cookie xác thực, tấn công Cross-Site Request Forgery (CSRF) là nguy cơ trọng yếu.
- Sử dụng thư viện bảo mật hiện đại `csrf-csrf` (thay thế cho thư viện cũ đã bị deprecated `csurf`).
- Cấu hình lấy token linh hoạt từ `req.body._csrf` hoặc header `x-csrf-token`.
- Toàn bộ các thao tác chỉnh sửa dữ liệu, đổi mật khẩu, nộp CV, xóa mềm, duyệt tài khoản đều bắt buộc đi qua middleware `doubleCsrfProtection`.
- Xử lý mượt mà khi submit form upload `multipart/form-data`: Middleware multer chạy trước để bóc tách `req.body._csrf`, sau đó mới chuyển tới `doubleCsrfProtection`.

---

## 5. Lưu trữ File CV Riêng tư, `StoredFile` trong MongoDB vs S3/R2 & Trần 4MB Serverless

### Bối cảnh & Quy định An toàn Thông tin
File CV chứa thông tin nhạy cảm (PII: họ tên, số điện thoại, lịch sử học tập/làm việc) nên không thể lưu trong thư mục public (`public/uploads/...`). Đồng thời, khi triển khai trên **Vercel Serverless**, filesystem cục bộ là tạm thời (ephemeral) và giới hạn request body là **4.5MB**.

### Quyết định & Đánh đổi
- **Private Storage & Stream có phân quyền:** File CV được đặt tên ngẫu nhiên `cv-<random_bytes_hex>.pdf`. Khi bật `STORAGE_DRIVER=cloudinary` (đủ credentials), ảnh được đẩy lên Cloudinary `image` (`vnitjobs/<subfolder>`) và CV PDF được lưu trực tiếp lên Cloudinary `raw` với `type: authenticated` (`vnitjobs/cv`), kèm phục hồi qua signed download URL khi `/tmp` cold-start miss và tự động xóa asset trên Cloudinary (`deleteFromCloudinary`) trong `deleteFile()` / `deleteCV()`. Ở chế độ `local` (dev hoặc chưa cấu hình Cloudinary), hệ thống lưu ra ổ đĩa `storage/private/cv/` kết hợp bản sao `StoredFile` (MongoDB).
- **Headers bảo vệ khi stream PDF:** Chỉ phục vụ qua route kiểm tra quyền sở hữu (`/employer/cvs/:id/pdf`, `/employer/candidates/:id/pdf`, `/candidate/applied-jobs/:id/pdf`, `/candidate/it-profile/pdf`, `/candidate/profile/default-cv/pdf`) với:
  - `Content-Type: application/pdf`
  - `Content-Disposition: inline`
  - `X-Frame-Options: SAMEORIGIN`
  - `Content-Security-Policy: frame-ancestors 'self'`
  - `Cache-Control: private, no-store`
  - `X-Content-Type-Options: nosniff`
- **Giới hạn Upload 4MB đồng bộ (`UPLOAD_LIMITS`):** Hằng số tập trung trong `src/config/constants.js` áp trần CV tối đa **4MB** đồng bộ từ Multer tới UI/Client JS, nằm an toàn dưới giới hạn 4.5MB của Vercel Serverless Functions, tránh lỗi `413 Payload Too Large`.
- **Trade-off Cloudinary Private Raw vs `StoredFile` (MongoDB) / S3-R2:**
  - *Cloudinary Private Raw (`STORAGE_DRIVER=cloudinary`):* Giảm tải hoàn toàn dung lượng & băng thông MongoDB Atlas M0 (512MB) mà không phát sinh thêm vendor mới ngoài Cloudinary đã tích hợp sẵn.
  - *Fallback `StoredFile` (`STORAGE_DRIVER=local`):* Gọn nhẹ cho phát triển cục bộ và test; giới hạn 16MB/BSON document nên chỉ dùng làm fallback khi không bật object storage. Khi mở rộng quy mô lớn hơn, có thể bổ sung adapter **S3 / Cloudflare R2** phía sau `src/services/storage.service.js` mà không cần sửa controller.

---

## 6. Kiểm tra Magic Bytes chống Upload File Giả mạo

### Quyết định
Không bao giờ tin tưởng MIME type hoặc đuôi file do người dùng gửi lên (`req.file.mimetype`).
- **Ảnh (Logo, Avatar, Job):** Kiểm tra trực tiếp chữ ký nhị phân (magic bytes JPEG/PNG/WebP) qua `file-type` và `imageProcessor.js`, sau đó giải mã và tái tạo lại bằng `sharp` sang định dạng **WebP** (Logo chuẩn hóa tối đa **220x220 px**). Mọi payload mã độc nhúng kèm file ảnh đều bị loại bỏ.
- **File CV PDF:** Kiểm tra header `%PDF-` + trailer `%%EOF`, đồng thời quét chặn các active action/JavaScript độc hại (`/OpenAction`, `/AA`, `/GoToR`, `/SubmitForm`, `/ImportData`, kể cả dạng hex-escaped như `/#4A#53`).

---

## 7. Cơ chế Rút Hồ sơ Ứng viên vs Xóa Mềm phía Nhà tuyển dụng / Admin

### Quyết định
Phân tách rõ vòng đời dữ liệu theo vai trò và trạng thái xử lý:
- **Ứng viên rút hồ sơ (`POST /candidate/applied-jobs/:id/delete`):**
  - Chỉ cho phép rút khi hồ sơ đang ở trạng thái **`pending`**. Hệ thống thực thi lệnh xóa nguyên tử **`Application.findOneAndDelete({ _id, candidateId, hiddenByCandidate: false, status: "pending" })`** kết hợp xóa file CV (`deleteCV`) ngay lập tức.
  - Cách làm này chống **race condition (TOCTOU)** khi HR vừa chuyển trạng thái cùng thời điểm, đồng thời giải phóng unique index `(jobId, candidateId)` để ứng viên có thể nộp lại CV mới nếu cần. Nếu hồ sơ đã được HR xem xét (`status !== "pending"`), hệ thống chặn rút để bảo toàn lịch sử tuyển dụng.
- **Nhà tuyển dụng / Admin xóa hồ sơ (Soft-Delete):**
  - Nhà tuyển dụng xóa CV khỏi danh sách sẽ đặt `hiddenByEmployer: true` (soft-delete) để không làm mất lịch sử ứng tuyển phía ứng viên.
  - Hồ sơ và file PDF vật lý chỉ bị xóa vĩnh viễn khi cả hai phía không còn giữ bản ghi (`hiddenByCandidate && hiddenByEmployer`) hoặc khi `Superadmin` thực hiện hard-delete.

---

## 8. Tìm kiếm Tiếng Việt Không Dấu (`$regex`) vs `$text` / MongoDB Atlas Search

### Bối cảnh & Yêu cầu
Người dùng Việt Nam thường gõ không dấu hoặc gõ một phần từ khóa (VD: `"lap trinh"`, `"node"`, `"react"`).

### Quyết định & Đánh đổi
- Mỗi bản ghi `Job` lưu trường chuẩn hóa không dấu `searchText` (qua `normalizeVi`).
- Các truy vấn lọc cấu trúc (`city`, `position`, `workingForm`, `skills.slug`, `employerId`, `candidateId`) dùng **Compound / Multikey Index (`IXSCAN`)** cho tốc độ 1–5 ms.
- Riêng tìm kiếm từ khóa dùng `$regex` không phân biệt hoa thường trên `searchText` kết hợp pre-filter bằng Compound Index (`employerActive`, `moderation`, `deletedAt`, `createdAt`) và bọc bởi `searchCache` (TTL **30 giây**).
- **Trade-off & Lộ trình nâng cấp:** `$regex` cho phép khớp chuỗi con linh hoạt tốt hơn MongoDB `$text` (vốn chỉ khớp nguyên từ và không tách từ tiếng Việt tốt), nhưng phải quét tầng `FETCH` trên tập ứng viên sau pre-filter. Khi tập dữ liệu vượt ngưỡng >100.000 tin tuyển dụng, lộ trình chuẩn là chuyển sang **MongoDB Atlas Search (Lucene)** với custom Vietnamese analyzer / edgeGram để giữ độ trễ ổn định O(log n).

---

## 9. Distributed Rate Limiting nguyên tử bằng Upstash Redis (`PEXPIRE NX`) & Phân tầng Cache TTL

### Quyết định
- **Rate Limiting:** Khi chạy đa instance / Vercel Serverless, `src/utils/upstashRateLimitStore.js` dùng **single-pipeline atomic** trên Upstash Redis REST API (`INCR` + `PEXPIRE <key> <windowMs> NX` + `PTTL`) trong 1 round-trip duy nhất — tránh lỗi race condition mất TTL và giảm độ trễ mạng. Khi không cấu hình Upstash (dev/local), hệ thống tự động fallback sang MemoryStore cục bộ.
- **Phân tầng Cache TTL (`node-cache`):**
  - `menuCache`: **60s** trên Vercel Serverless (**1800s** trên server đơn) — menu kỹ năng, top công ty, thành phố.
  - `statsCache`: **60s** trên Vercel Serverless (**600s** trên server đơn) — thống kê trang chủ & top nhà tuyển dụng.
  - `Setting` cache: **60s** — cấu hình `/about` & Footer, tránh query `Setting.getSettings()` lặp trên mọi request.
  - `searchCache`: **15s** trên Vercel Serverless (**30s** trên server đơn) — đệm ngắn hạn (`maxKeys: 200`) cho truy vấn `/search` công khai.

---

## 10. Kết nối MongoDB Trực tiếp & Cô lập Kiểm thử bằng `mongodb-memory-server`

### Quyết định
- Ở runtime (`development` / `production`), `src/config/db.js` kết nối trực tiếp tới `env.MONGODB_URI` (MongoDB cục bộ, container `mongo:7.0` trong Docker Compose có root auth, hoặc MongoDB Atlas) với connection pool tối ưu cho Atlas M0 Serverless (`maxPoolSize: 5`, `minPoolSize: 0`, `bufferCommands: false`) — không tự động fallback sang In-Memory DB khi chạy ứng dụng.
- Thư viện `mongodb-memory-server` chỉ được sử dụng riêng trong bộ kiểm thử tự động (`npm test` / Jest) để mỗi test suite chạy độc lập, sạch dữ liệu mà không ảnh hưởng đến cơ sở dữ liệu thật.

---

## 11. Bảo mật Tầng AI (PII Redaction, Prompt Isolation & Output Scrubber)

### Bối cảnh & Quyết định
Các tính năng AI (Chatbot có tool-calling, So khớp & Sàng lọc CV, Sinh JD, Soạn thư phỏng vấn/từ chối, Biên tập bài viết) đều tiếp xúc trực tiếp với dữ liệu do người dùng nhập hoặc tải lên (CV PDF, tên ứng viên, mô tả JD, bài viết ngoài) — vốn có nguy cơ **Indirect Prompt Injection** và **rò rỉ PII** sang nhà cung cấp LLM bên ngoài.
- **Che PII trước khi gửi LLM (`redactCvPii`):** Trước khi đưa văn bản CV vào prompt gửi Google Gemini (`cvMatcher.js`, `applicantScreening.js`), `src/services/ai/aiSecurity.js` tự động che email, SĐT, số CCCD/CMND/hộ chiếu, ngày sinh có nhãn, địa chỉ nhà riêng và token URL (giữ nguyên kỹ năng IT, kinh nghiệm và mốc thời gian làm việc).
- **Cách ly ranh giới & Chặn điểm ảo tất định:** Toàn bộ dữ liệu người dùng/bên thứ ba được bọc trong thẻ `<untrusted_data>` / `<untrusted_page_context>` / `<untrusted_article_content>` (gỡ thẻ đóng/mở và ký tự ẩn zero-width) kèm trần điểm tất định (`matchScore`) khi CV không có kỹ năng IT hoặc không khớp kỹ năng JD.
- **Guardrail 2 đầu cho Chatbot:** Chuẩn hóa chuỗi (`NFKC` + xóa ký tự zero-width `\u200B-\u200F`, `\uFEFF`) trước khi kiểm tra prompt injection / PII harvesting, và chạy `scrubAiOutput()` ở đầu ra để che secret/key/URI/PII nếu LLM bị đánh lừa.

---

## 12. Trade-off Vận hành trên Vercel Serverless (Email SMTP & MCP Transport)

- **Gửi Email đồng bộ (`await` SMTP) vs Transactional Outbox / Queue:** Trên Vercel Serverless không có tiến trình nền dài hạn (daemon worker) và lambda sẽ bị đóng băng ngay khi trả HTTP response; do đó các luồng gửi OTP, thư mời phỏng vấn và Job Alert đều `await` trực tiếp kèm timeout/log lỗi có kiểm soát để tránh mất side-effect giữa chừng. Khi mở rộng sang VPS/Kubernetes hoặc traffic lớn, lộ trình nâng cấp là tách sang Transactional Outbox + Queue worker (Redis/RabbitMQ).
- **MCP Server (`/mcp`) — Streamable HTTP là transport chính:** `POST /mcp` (stateless JSON-RPC 2.0, có giới hạn batch `MAX_BATCH_SIZE = 10`) là giao thức chính tương thích 100% Serverless đa instance; `GET /mcp` SSE (`SSE_TIMEOUT_MS = 25s`, đếm concurrency trong RAM cục bộ) chỉ đóng vai trò compatibility shim ngắn hạn.

---

## 13. Installable PWA, Standalone Brand Splash (`0ms` Web LCP) & Cache-Busting `immutable`

### Bối cảnh & Yêu cầu
Nền tảng là SSR Multi-Page Application (MPA), cần mang lại trải nghiệm cài đặt và chuyển trang mượt như ứng dụng gốc trên Android/iOS (PWA) nhưng **tuyệt đối không làm tăng LCP** trên trình duyệt web thường và **không nới lỏng CSP** (`style-src` chặt, không inline `style=""`).

### Quyết định & Đánh đổi
- **Ẩn hoàn toàn trên web thường (`0ms` LCP impact):** Khối `#itj-pwa-splash` mặc định `display: none`; chỉ script đầu trang có CSP nonce (`default.pug`) mới gắn class `itj-pwa-splash-active` khi thỏa đồng thời chế độ `display-mode: standalone` (hoặc `navigator.standalone` trên iOS), chưa có cờ `sessionStorage` (`itj_pwa_splashed`) và người dùng không bật `prefers-reduced-motion: reduce`.
- **Hoạt ảnh CSP-safe & chống kẹt màn hình:** Logo vector A1 nhúng inline SVG cùng 9 ký tự `VN.ITJobs` nhảy sóng stagger bằng CSS thuần (`:nth-child(1..9)` + GPU-composited `transform`/`opacity`), kèm CSS failsafe tự ẩn sau `4.6s` nếu JS gặp sự cố và cho phép chạm màn hình để bỏ qua tức thì.
- **Đồng bộ Cache-Busting dưới `Cache-Control: immutable` 1 năm:** Vì `vercel.json` áp dụng cache 1 năm (`max-age=31536000, immutable`) cho `/assets/images/*` và `/favicon.ico`, mọi cập nhật bộ nhận diện thương hiệu (SVG, PNG, ICO, Apple Touch Icon, iOS startup screens, OG image) đều gắn hậu tố phiên bản `?v=YYYYMMDD` đồng bộ across Pug views, `manifest.webmanifest`, `offline.html` và tăng version cache trong `sw.js`.
