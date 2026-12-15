# Sơ Đồ Chức Năng & Hướng Dẫn Review Theo Phân Luồng — VN.ITJobs

Tài liệu này giúp người review nắm nhanh **cách khởi chạy cục bộ trong 1 phút**, **toàn bộ 4 phân luồng người dùng**, **điểm nhấn kiến trúc/bảo mật**, và **kịch bản test gợi ý trong 10 phút**:

- **Website Production:** `https://vnitjobs.me`
- **Tài liệu kỹ thuật liên quan:** [README](../README.md) · [Architecture Decisions (ADR)](./DECISIONS.md) · [Performance & Benchmark](./PERFORMANCE.md) · [Technical Specifications](./SPECIFICATIONS.md) · `/openapi.json` · `/llms.txt`
- **Khởi chạy nhanh Local (Docker Compose):**
  ```bash
  cp .env.example .env && docker compose up --build -d
  ```
  *(Mặc định `.env.example` đặt `NODE_ENV=development` để boot out-of-the-box cho review tại `http://localhost:3000`; ở production bắt buộc `NODE_ENV=production` và thay secret bằng `openssl rand -hex 32`.)*
- **Kiểm chứng tự động (Node 22.x):** **754 Jest tests trên 67 suites** (`npm test`) + **4 Playwright E2E specs (5 runs Desktop & Mobile Chrome)** (`npm run test:e2e`) + ESLint ratchet gate (`npm run lint:ci`, `--max-warnings 15`) + Docker `/healthz`/`/health`/SIGTERM smoke test trong CI.
- **Các cửa truy cập chính:**

| Phân luồng | Đường dẫn bắt đầu | Yêu cầu đăng nhập |
| :--- | :--- | :--- |
| **1. Khách vãng lai (Public)** | `/` | Không cần |
| **2. Ứng viên (Candidate)** | `/candidate/login` hoặc `/candidate/signup` | Email + OTP hoặc Google OAuth |
| **3. Nhà tuyển dụng (Employer)** | `/employer/login` hoặc `/employer/signup` | Email + OTP hoặc Google OAuth *(cần Admin duyệt để đăng tin)* |
| **4. Quản trị viên (Admin / Superadmin)** | `/admin/login` | Tài khoản được cấp + **2FA qua Email** |

> **Lưu ý:** Không lưu mật khẩu thật trong tài liệu này. Liên hệ chủ dự án để nhận tài khoản `Admin` dùng cho đợt review (hoặc chạy `npm run create-admin` khi review local).

---

## 1. Sơ Đồ Chức Năng Tổng Thể (4 Phân Luồng)

```mermaid
flowchart TD
    Root["VN.ITJobs Web Platform"]

    Root --> P["1. Khách vãng lai (Public)"]
    Root --> C["2. Ứng viên (Candidate)"]
    Root --> E["3. Nhà tuyển dụng (Employer)"]
    Root --> A["4. Quản trị viên (Admin / Superadmin)"]

    %% Public
    P --> P1["Tìm kiếm & Lọc việc làm IT (/search)"]
    P --> P2["Xem chi tiết JD + AI Match CV + AI Luyện phỏng vấn (/jobs/:slug)"]
    P --> P3["Danh sách & Chi tiết Công ty + Viết Review (/companies)"]
    P --> P4["Tra cứu & Tính lương IT (/salary)"]
    P --> P5["Đọc Cẩm nang IT (/blog) & Đăng ký Job Alert"]
    P --> P6["Trợ lý AI Chatbot & Gửi Báo cáo sự cố"]

    %% Candidate
    C --> C1["Đăng ký OTP / Google OAuth / Quên & Đổi MK"]
    C --> C2["Hồ sơ cá nhân + Upload Avatar (/candidate/profile)"]
    C --> C3["IT Profile Builder + Xuất CV PDF (/candidate/it-profile)"]
    C --> C4["Ứng tuyển CV PDF & Theo dõi trạng thái (/candidate/applied-jobs)"]
    C --> C5["Phản hồi lịch phỏng vấn + Tải file lịch .ics"]
    C --> C6["Lưu việc làm, Theo dõi công ty, Quản lý Job Alert & Thông báo"]

    %% Employer
    E --> E1["Đăng ký OTP / Google OAuth (chờ Admin duyệt)"]
    E --> E2["Hồ sơ công ty + Upload Logo (/employer/company-profile)"]
    E --> E3["Đăng/Sửa/Bật-Tắt tin + AI sinh JD (/employer/jobs)"]
    E --> E4["ATS & Hiring Pipeline Kanban 6 trạng thái (/employer/pipeline)"]
    E --> E5["Xem CV PDF + AI Sàng lọc CV + AI Soạn thư mời/từ chối"]
    E --> E6["Chấm điểm, Ghi chú nội bộ, Hẹn phỏng vấn (.ics)"]
    E --> E7["Kho Ứng viên Talent Pool + Mời ứng tuyển (/employer/candidates)"]
    E --> E8["Báo cáo Analytics (/employer/analytics) & Đội ngũ Recruiter (/employer/team)"]

    %% Admin
    A --> A1["Đăng nhập 2FA Email + Dashboard + AI Xu hướng thị trường"]
    A --> A2["Quản lý Nhà tuyển dụng (Duyệt/Khóa/Ẩn tin + AI Kiểm duyệt)"]
    A --> A3["Quản lý Ứng viên (Tạo/Sửa/Khóa/Reset MK/Xóa mềm)"]
    A --> A4["Kiểm duyệt Đánh giá công ty & Xử lý Báo cáo sự cố"]
    A --> A5["Quản lý Cẩm nang IT + AI Biên tập bài viết"]
    A --> A6["Nhật ký hệ thống Audit Logs (/admin/logs)"]
    A --> A7["Đặc quyền Superadmin: Quản lý Admin (/admin/admins), Xóa vĩnh viễn, Cấu hình /about"]
```

---

## 2. Luồng Tương Tác Khép Kín Giữa Các Vai Trò

```mermaid
sequenceDiagram
    actor Employer as Nhà tuyển dụng
    actor Admin as Quản trị viên
    actor Candidate as Ứng viên

    Employer->>Admin: Đăng ký tài khoản công ty (OTP Email -> trạng thái Pending)
    Admin->>Employer: Duyệt công ty (Pending -> Active) + Ghi Audit Log
    Employer->>Employer: Đăng tin tuyển dụng (có thể dùng AI sinh JD)
    Candidate->>Employer: Tìm việc -> Xem JD -> Dùng AI Match CV -> Nộp CV PDF
    Employer->>Candidate: Xem CV PDF -> Dùng AI sàng lọc -> Lên lịch & Gửi thư mời phỏng vấn
    Candidate->>Employer: Xác nhận lịch phỏng vấn & Tải file lịch (.ics)
    Employer->>Candidate: Cập nhật trạng thái ATS (Phỏng vấn -> Offer -> Đã tuyển)
```

---

## 3. Chi Tiết Chức Năng Từng Phân Luồng (Dành Cho Người Review)

### Phân luồng 1: Khách vãng lai (Public — Không cần đăng nhập)

Người dùng chưa đăng nhập vẫn trải nghiệm được gần như toàn bộ phần khám phá & tra cứu:

| Nhóm chức năng | Đường dẫn | Người dùng làm được gì? |
| :--- | :--- | :--- |
| **Trang chủ & Khám phá** | `/` | Xem việc làm nổi bật, công ty hàng đầu, ngành nghề IT, thống kê thị trường. |
| **Tìm kiếm & Gợi ý** | `/search` | Tìm theo từ khóa (có autocomplete gợi ý), lọc theo thành phố, cấp bậc (Intern → Manager), hình thức làm việc (Office/Remote/Hybrid), kỹ năng, mức lương. |
| **Chi tiết việc làm & AI** | `/jobs/:slug` | Xem mô tả JD, phúc lợi IT, bản đồ công ty; **upload thử CV để AI chấm điểm độ phù hợp (AI Match CV)**; **bấm AI Luyện phỏng vấn** sinh câu hỏi theo đúng JD đó. |
| **Công ty & Đánh giá** | `/companies`, `/companies/:slug` | Xem danh sách công ty IT, xem các vị trí đang tuyển, đọc và **gửi đánh giá (review)** về công ty. |
| **Tra cứu lương IT** | `/salary` | Xem mặt bằng lương IT theo vị trí/kinh nghiệm và dùng công cụ ước tính lương. |
| **Cẩm nang IT (Blog)** | `/blog`, `/blog/:slug` | Đọc các bài viết chia sẻ kiến thức lập trình, phỏng vấn, sự nghiệp IT. |
| **Job Alert (Nhận tin qua email)** | Form trên `/search` hoặc trang chủ | Đăng ký nhận email thông báo khi có việc làm khớp kỹ năng; có link hủy đăng ký 1 chạm. |
| **Trợ lý AI & Phản hồi** | Nút widget góc dưới bên phải | Chat hỏi đáp việc làm/nghề nghiệp với **Trợ lý AI (Gemini)** hoặc gửi **báo cáo sự cố / góp ý web** (đẩy thẳng vào trang Admin). |
| **Thông tin & Developer Docs** | `/about`, `/contact`, `/privacy`, `/docs` | Xem giới thiệu nền tảng (đồng bộ từ cấu hình Admin), tài liệu API/OpenAPI/MCP. |

---

### Phân luồng 2: Ứng viên (Candidate)

Vào từ `/candidate/signup` (nhập email thật để nhận mã OTP 6 số) hoặc bấm **"Đăng nhập bằng Google"** tại `/candidate/login`.

| Nhóm chức năng | Đường dẫn | Người dùng làm được gì? |
| :--- | :--- | :--- |
| **Tài khoản & Bảo mật** | `/candidate/login`, `/candidate/forgot-password`, `/candidate/change-password` | Đăng ký xác thực OTP, đăng nhập Google OAuth, quên mật khẩu qua OTP Gmail, đổi mật khẩu. *(Đăng nhập ở trình duyệt khác sẽ tự đá phiên cũ để chống lộ tài khoản).* |
| **Hồ sơ cá nhân** | `/candidate/profile` | Cập nhật thông tin cá nhân, số điện thoại, **upload ảnh đại diện** (tự tối ưu sang WebP). |
| **IT Profile Builder** | `/candidate/it-profile`, `/candidate/it-profile/pdf` | Xây dựng hồ sơ lập trình viên trực tuyến (kỹ năng, kinh nghiệm, học vấn, dự án, bậc cho phép Nhà tuyển dụng tìm thấy) và **xuất trực tiếp ra file CV PDF**. |
| **Ứng tuyển việc làm** | Nút *Ứng tuyển* tại `/jobs/:slug` | Nộp hồ sơ kèm file CV PDF (tối đa **4MB**, kiểm tra magic bytes & chặn PDF JS độc hại; lưu riêng tư và stream với `Cache-Control: private, no-store`, người ngoài không mở được link trực tiếp). |
| **Quản lý CV đã nộp** | `/candidate/applied-jobs` | Xem trạng thái hồ sơ theo thời gian thực (`Chờ duyệt` → `Phù hợp` → `Phỏng vấn` → `Offer` → `Đã tuyển` / `Từ chối`), xem lại PDF đã nộp, **rút hồ sơ** *(chỉ khi đang ở trạng thái `Chờ duyệt/pending`, xóa nguyên tử chống race condition để có thể nộp lại)*, **phản hồi đồng ý/từ chối lịch phỏng vấn**, và **tải file lịch `.ics`** thêm vào Google Calendar. |
| **Lưu việc & Theo dõi** | `/candidate/saved-jobs`, `/candidate/followed-companies`, `/candidate/job-alerts` | Lưu việc làm quan tâm, theo dõi công ty (nhận thông báo khi có job mới), bật/tắt hoặc xóa các Job Alert đã đăng ký. |
| **Thông báo In-App** | Biểu tượng chuông trên Header | Nhận thông báo tức thì khi Nhà tuyển dụng xem/đổi trạng thái CV hoặc mời phỏng vấn; đánh dấu đã đọc. |

---

### Phân luồng 3: Nhà tuyển dụng (Employer)

Vào từ `/employer/signup` hoặc `/employer/login`. Lưu ý phân quyền nội bộ công ty gồm **2 cấp**:
- **Chủ công ty / Admin công ty:** Toàn quyền trên trang Nhà tuyển dụng.
- **Chuyên viên tuyển dụng (Recruiter):** Được tạo từ mục *Đội ngũ*, chỉ được xử lý CV/Pipeline/Phỏng vấn — **không được** sửa hồ sơ công ty, xóa tin/xóa CV hay quản lý thành viên khác.

> **Trạng thái công ty mới:** Tài khoản Employer vừa đăng ký sẽ ở trạng thái **`Chờ duyệt (pending)`** — chưa thể đăng tin, săn ứng viên hay dùng AI tạo JD cho đến khi **Admin duyệt (`active`)**.

| Nhóm chức năng | Đường dẫn | Người dùng làm được gì? |
| :--- | :--- | :--- |
| **Hồ sơ công ty** | `/employer/company-profile` | Cập nhật thông tin doanh nghiệp, địa chỉ (bản đồ), mô tả, **upload Logo** (tự tối ưu WebP). |
| **Quản lý tin tuyển dụng** | `/employer/jobs`, `/employer/jobs/create` | Đăng tin mới (upload ảnh môi trường làm việc, chọn kỹ năng, mức lương, đãi ngộ IT), dùng **AI sinh mô tả JD tự động**, sửa, ẩn/hiện hoặc xóa tin. |
| **Quản lý CV & Hiring Pipeline** | `/employer/cvs`, `/employer/pipeline` | Quản lý toàn bộ hồ sơ ứng tuyển dạng danh sách hoặc bảng **Kanban Pipeline 6 trạng thái**, lọc ứng viên theo tin tuyển dụng. |
| **Xử lý chi tiết hồ sơ (ATS)** | `/employer/cvs/:id` | Xem/tải file CV PDF bảo mật; dùng **AI sàng lọc & tóm tắt CV**; dùng **AI soạn thư mời phỏng vấn** hoặc **AI soạn thư từ chối**; chấm điểm sao (1–5★); viết ghi chú nội bộ; hẹn lịch phỏng vấn + tải file `.ics`. |
| **Kho Ứng viên (Talent Pool)** | `/employer/candidates` | Tìm kiếm các ứng viên IT công khai hồ sơ, xem IT Profile / xuất PDF và **chủ động gửi lời mời ứng tuyển**. |
| **Báo cáo tuyển dụng** | `/employer/analytics` | Xem thống kê hiệu quả tuyển dụng (lượt ứng tuyển, tỷ lệ chuyển đổi theo từng bước phễu). |
| **Quản lý đội ngũ (Team)** | `/employer/team` | *(Chỉ Admin công ty)* Thêm chuyên viên `Recruiter` cùng xử lý hồ sơ, đặt lại mật khẩu hoặc xóa thành viên khỏi nhóm. |

---

### Phân luồng 4: Quản trị viên (Admin & Superadmin)

Vào từ `/admin/login`. **Bắt buộc xác thực 2 bước (2FA)** bằng mã OTP gửi về email của tài khoản Admin.

#### Quyền chung của `Admin` & `Superadmin`:
| Nhóm chức năng | Đường dẫn | Quản trị viên làm được gì? |
| :--- | :--- | :--- |
| **Dashboard & AI Thị trường** | `/admin` | Xem số liệu tổng quan toàn sàn; bấm nút **AI Báo cáo xu hướng thị trường IT** (phân tích kỹ năng hot, xu hướng lương, nhu cầu tuyển dụng từ dữ liệu thật). |
| **Quản lý Nhà tuyển dụng** | `/admin/employers` | Xem, tìm kiếm, tạo mới, chỉnh sửa, **Phê duyệt công ty (`pending` → `active`)**, Khóa/Mở khóa, Đặt lại mật khẩu, Xóa mềm/Khôi phục, thao tác hàng loạt; **Ẩn/Hiện tin tuyển dụng** và chạy **AI kiểm duyệt tin vi phạm**. |
| **Quản lý Ứng viên** | `/admin/candidates` | Xem danh sách & chi tiết lịch sử ứng tuyển, tạo mới, chỉnh sửa, Khóa/Mở khóa, Đặt lại mật khẩu, Xóa mềm/Khôi phục, thao tác hàng loạt. |
| **Kiểm duyệt Đánh giá công ty** | `/admin/reviews` | Ẩn/hiện hoặc xóa các đánh giá công ty vi phạm/spam. |
| **Sự cố & Đánh giá web** | `/admin/feedbacks` | Xem các báo cáo lỗi/góp ý người dùng gửi từ widget, cập nhật trạng thái xử lý hoặc xóa. |
| **Quản lý Cẩm nang IT** | `/admin/articles` | Tạo/sửa/ẩn-hiện/xóa bài viết blog, upload ảnh thumbnail, dùng **AI Biên tập bài viết** và **AI Gợi ý chủ đề**. |
| **Nhật ký hệ thống (Audit Logs)** | `/admin/logs` | Tra cứu toàn bộ lịch sử thao tác quản trị (ai làm gì, lúc nào, IP nào, trên đối tượng nào) để đối soát minh bạch. |

#### Đặc quyền CHỈ dành cho `Superadmin` (Role `Admin` thường bị chặn `403`):
| Tính năng đặc quyền | Đường dẫn | Mô tả |
| :--- | :--- | :--- |
| **Quản lý Quản trị viên** | `/admin/admins` | Tạo tài khoản `Admin` mới cho người khác, Khóa/Mở khóa (đá phiên đăng nhập ngay lập tức), Reset mật khẩu, Xóa tài khoản `Admin`. *(Chặn tự khóa/tự xóa chính mình).* |
| **Cấu hình trang Về chúng tôi** | `/admin/settings/about` | Chỉnh sửa nội dung giới thiệu, tầm nhìn, sứ mệnh, số liệu nổi bật và thông tin liên hệ (đồng bộ trực tiếp ra `/about` và Footer toàn trang). |
| **Xóa vĩnh viễn dữ liệu** | Nút *Xóa vĩnh viễn* trong Employers / Candidates | Chỉ `Superadmin` mới được thực hiện `hard-delete` khỏi cơ sở dữ liệu. |

---

## 4. Kịch Bản Review Nhanh Trong 10 Phút (Gợi Ý)

Nếu người review muốn trải nghiệm đủ các điểm mạnh nhất của hệ thống, chỉ cần đi đúng 7 bước sau:

1. **Khách vãng lai (2 phút):** Vào `/` → tìm thử từ khóa trên `/search` → mở 1 tin tuyển dụng → bấm thử **AI Luyện phỏng vấn** và mở **Trợ lý AI Chatbot** góc phải.
2. **Ứng viên (2 phút):** Đăng nhập bằng Google tại `/candidate/login` → vào `/candidate/it-profile` thử xuất CV PDF → quay lại 1 tin tuyển dụng bấm **Ứng tuyển** kèm file PDF.
3. **Nhà tuyển dụng (1 phút):** Đăng ký 1 tài khoản công ty mới tại `/employer/signup` (xác thực OTP) → thấy trạng thái *Chờ duyệt* chưa đăng được tin.
4. **Admin duyệt & kiểm soát (2 phút):** Đăng nhập `/admin/login` (nhập OTP 2FA) → vào `/admin/employers` **Duyệt** công ty vừa tạo → xem `/admin/logs` thấy vết Audit Log vừa ghi → thử vào `/admin/admins` (nếu dùng acc `Admin` thường sẽ thấy hệ thống chặn phân quyền).
5. **Luồng ATS khép kín (2 phút):** Quay lại tài khoản Nhà tuyển dụng (đã `active`) → bấm **AI sinh JD** và đăng tin → dùng acc Ứng viên nộp CV vào tin đó → bên Nhà tuyển dụng mở `/employer/pipeline` kéo trạng thái, dùng **AI sàng lọc CV** & gửi lời mời phỏng vấn → bên Ứng viên mở `/candidate/applied-jobs` xác nhận lịch và tải file `.ics`.
6. **Phân quyền Đội ngũ Tuyển dụng (1 phút):** Vào `/employer/team` thêm 1 thành viên `Recruiter` → đăng nhập bằng tài khoản `Recruiter` đó tại `/employer/login` để thấy họ xử lý được CV/Pipeline nhưng bị chặn khi sửa hồ sơ công ty, xóa tin hoặc vào `/employer/team`.
7. **Kiểm tra Responsive & PWA Mobile:** Thu nhỏ trình duyệt hoặc cài **Add to Home Screen (PWA)** trên điện thoại Android/iOS để trải nghiệm giao diện cảm ứng, thanh tiến trình chuyển trang mượt (View Transitions), màn hình chờ thương hiệu động (Standalone Brand Splash) và trang dự phòng khi mất mạng (`/offline.html`).
