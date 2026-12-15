# Chính sách Bảo mật (Security Policy)

## Phiên bản được hỗ trợ

Chỉ commit mới nhất trên nhánh `main` và bản triển khai production trực tiếp (`https://vnitjobs.me`) nhận các bản vá bảo mật chủ động.

| Phiên bản / Nhánh | Hỗ trợ vá lỗi |
| :--- | :---: |
| `main` (mới nhất) | :white_check_mark: |
| Các bản snapshot cũ hơn | :x: |

## Các lớp bảo vệ tích hợp sẵn (Defense-in-Depth)

VN.ITJobs áp dụng nhiều lớp kiểm soát bảo mật xuyên suốt từ xác thực, xử lý đầu vào, tải tệp lên đến hạ tầng vận hành:

- **Cách ly phiên & phân quyền:** Tách biệt cookie JWT (`HttpOnly`, `SameSite=Lax`, `Secure` ở production) giữa người dùng (`itj_token`) và quản trị viên (`itj_admin_token`), kết hợp trường `tokenVersion` thu hồi phiên tức thì và **2FA/OTP qua Email** cho Admin.
- **Gia cố tầng Request:** Chống CSRF theo chuẩn Double-Submit (`csrf-csrf`), Helmet CSP + SRI, chống HTTP Parameter Pollution (`hpp`), lọc toán tử NoSQL injection và giới hạn tần suất đa tầng theo IPv6 `/64` kết hợp Upstash Redis nguyên tử.
- **An toàn Upload & Stream CV riêng tư:** Kiểm tra trực tiếp chữ ký nhị phân magic-bytes (`file-type` + kiểm tra header `%PDF-` / trailer `%%EOF` và chặn JS nhúng kể cả dạng hex-escaped), áp trần **4MB** tương thích Vercel Serverless, giải mã & nén lại ảnh sang WebP bằng `sharp`, và stream file CV riêng tư với header `Cache-Control: private, no-store`.
- **Fail-Fast cấu hình Production:** Bộ kiểm duyệt biến môi trường bằng Zod (`src/config/env.js`) chặn khởi động ứng dụng ở môi trường production nếu phát hiện secret yếu hoặc mặc định; logger Pino tự động ẩn token/cookie nhạy cảm khỏi nhật ký.

## Báo cáo Lỗ hổng Bảo mật

Nếu bạn phát hiện lỗ hổng bảo mật trong **VN.ITJobs**, vui lòng **không** công khai trực tiếp qua GitHub Issue.

1. Sử dụng tính năng **Private Vulnerability Reporting** trên GitHub (tab *Security* → *Report a vulnerability*) hoặc liên hệ trực tiếp với tác giả qua hồ sơ GitHub [@giakiet22102006](https://github.com/giakiet22102006).
2. Mô tả rõ các bước tái hiện, endpoint/file bị ảnh hưởng và mức độ tác động tiềm ẩn.
3. Bạn sẽ nhận được phản hồi xác nhận ban đầu trong vòng **48 giờ** cùng lộ trình khắc phục ngay khi lỗ hổng được tái hiện.
