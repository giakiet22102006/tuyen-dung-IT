# Design System: VN.ITJobs v2 (`docs/DESIGN.md`)

**Hướng thẩm mỹ đã chốt:** **High-Trust Career Editorial + Modern Technical Mini-ATS** *(Kết hợp Hướng A — Warm Editorial kiểu YC Jobs cho trang công khai & Hướng C — Technical ATS sắc nét kiểu Ashby cho Workspace HR / Candidate Timeline)*.
**Chế độ màu Phase 1:** Light Mode mặc định *(toàn bộ màu khai báo qua Semantic CSS Custom Properties trên Tailwind CSS v4, sẵn sàng bật Dark Mode ở Phase 2 không cần sửa component)*.

---

## 1. Visual Theme & Atmosphere

VN.ITJobs v2 mang tinh thần **minh bạch, trí thức, điềm đạm và giàu tín hiệu (high-signal, low-noise)** — trị dứt điểm cảm giác thô cứng, rực màu, nhiều thẻ nhồi nhét của bản v1.

- **Không gian công khai (Trang chủ, Tìm việc, Chi tiết tin, Công ty, `/salary`):** Cảm giác như một **ấn phẩm tuyển dụng kỹ thuật chất lượng cao trên nền giấy ấm** — khoảng thở rộng rãi, phân cấp thông tin sắc nét, mắt ứng viên quét trái-sang-phải đọc ngay được *Công ty đã xác minh → Mức lương công khai → Chế độ làm việc → 4 kỹ năng Must-have → Chỉ số phản hồi 90 ngày* trong dưới 3 giây.
- **Không gian làm việc (Candidate Timeline, Employer 3-Pane Mini-ATS, Admin Console):** Cảm giác như một **công cụ kỹ thuật chính xác (engineered SaaS tool)** — mật độ thông tin cao hơn nhưng ngăn nắp nhờ lưới cột rõ ràng, đường viền mảnh thay vì bóng đổ nặng, bộ đếm số căn thẳng hàng (`tabular-nums`), bộ lọc dạng token và ngăn kéo thao tác trượt mượt.
- **Kỷ luật chống AI-Slop tuyệt đối:** Cấm hoàn toàn dải màu tím/indigo mặc định, cấm hiệu ứng phát sáng neon (`glow`), cấm nền kính mờ chồng chéo gây khó đọc, cấm dùng emoji thay thế icon chức năng (100% dùng `lucide-react` nét mảnh `1.75px`).

---

## 2. Color Palette & Semantic Roles

Mọi cặp chữ/nền đều đảm bảo độ tương phản tối thiểu **WCAG AA ≥ 4.5:1** cho chữ thường và **≥ 3:1** cho chữ lớn/icon chức năng.

### 2.1. Surfaces & Neutrals (Nền giấy ấm & Hệ chữ mực sâu)
- **Warm Editorial Paper (`#FAFAF8`):** Nền canvas chính của toàn bộ trang công khai và nền bao ngoài workspace, tạo cảm giác dịu mắt hơn trắng gắt `#FFFFFF`.
- **Crisp Card White (`#FFFFFF`):** Bề mặt thẻ tin tuyển dụng, hộp bộ lọc, thanh điều hướng trên cùng và các cột nội dung chính trong 3-Pane ATS.
- **Soft Warm Stone (`#F3F2EE`):** Nền phụ cho khu vực hover nhẹ, thanh tiêu đề bảng, pill kỹ năng trung tính và vùng đọc tóm tắt AI.
- **Hairline Warm Border (`#E7E5E4`):** Đường viền mảnh `1px` phân tách thẻ, cột ATS và ô nhập liệu — tạo cấu trúc phẳng sắc nét thay vì lạm dụng đổ bóng.
- **Strong Interactive Border (`#D6D3D1`):** Đường viền khi di chuột vào thẻ hoặc ô input chưa focus.
- **Deep Slate Ink (`#0F172A`):** Màu chữ chính cho tiêu đề, tên công việc, tên ứng viên và số liệu quan trọng (tương phản > 16:1 trên nền trắng).
- **Editorial Body Slate (`#334155`):** Màu chữ nội dung mô tả JD, tin nhắn chat và ghi chú scorecard.
- **Muted Metadata Slate (`#526074`):** Màu chữ thông tin phụ (thời gian đăng, địa điểm, gợi ý form, nhãn cột bảng, phím tắt `⌘K`, pill đếm số kỹ năng — đạt tương phản > 5.5:1 trên cả `#F3F2EE` lẫn `#FFFFFF`).

### 2.2. Brand & Semantic Accents (Màu nhấn mang nghĩa nghiệp vụ rõ ràng)
- **Trust Cobalt (`#1D4ED8`)** *(hover `#1E40AF`, soft tint `#EFF6FF`, on-primary `#FFFFFF`)*: Màu hành động chính duy nhất — nút *Ứng tuyển ngay*, *Lưu tin*, *Tạo tin mới*, liên kết tiêu đề job khi hover, tab đang chọn và vòng focus bàn phím.
- **Verified Emerald (`#059669`)** *(soft tint `#ECFDF5`, text-on-tint `#065F46`)*: Màu tín hiệu tích cực — badge `Verified Domain`, mức lương công khai nổi bật, điểm JD–CV Fit cao (`≥ 75%`), trạng thái `Hired` / `Đã xác nhận lịch PV`.
- **Signal Amber (`#D97706`)** *(soft tint `#FFFBEB`, text-on-tint `#92400E`)*: Màu cảnh báo nhẹ & thời gian — chỉ số SLA phản hồi trung bình, Offer sắp hết hạn (`< 48h`), tin chờ duyệt, cảnh báo thiếu thông tin từ AI JD Linter.
- **Critical Rose (`#DC2626`)** *(soft tint `#FEF2F2`, text-on-tint `#991B1B`)*: Màu trạng thái nguy hiểm/từ chối — câu hỏi Knockout không đạt, trạng thái `Rejected` / `Withdrawn`, nút xóa CV/hủy lịch, cảnh báo lỗi xác thực.

### 2.3. Tailwind CSS v4 Token Blueprint (`src/app/globals.css`)
```css
@import "tailwindcss";

:root {
  --bg-canvas: #fafaf8;
  --bg-surface: #ffffff;
  --bg-subtle: #f3f2ee;
  --border-default: #e7e5e4;
  --border-strong: #d6d3d1;

  --text-primary: #0f172a;
  --text-secondary: #334155;
  --text-muted: #526074;

  --accent-primary: #1d4ed8;
  --accent-primary-hover: #1e40af;
  --accent-primary-soft: #eff6ff;
  --on-primary: #ffffff;

  --status-success: #059669;
  --status-success-soft: #ecfdf5;
  --status-success-text: #065f46;

  --status-warning: #d97706;
  --status-warning-soft: #fffbeb;
  --status-warning-text: #92400e;

  --status-danger: #dc2626;
  --status-danger-soft: #fef2f2;
  --status-danger-text: #991b1b;
}
```

---

## 3. Typography Rules (Đã Kiểm Duyệt Dấu Tiếng Việt)

- **Primary UI & Heading Font — `Be Vietnam Pro`** (`next/font/google`, `subsets: ["vietnamese", "latin"]`, weights `400`, `500`, `600`, `700`):
  - *Đã kiểm chứng trực quan trên Google Fonts Specimen với chuỗi dấu chồng phức tạp* (`Kỹ sư Phần mềm — Lương 35–55 triệu Đã xác minh`): các dấu kép `ề`, `ệ`, `ỹ`, `ư`, `ơ`, `Đ` tách bạch sắc nét ở cả `400`, `500`, `600` và `700`, không lệch baseline và không rơi về font hệ thống.
  - Dùng cho cả tiêu đề (tracking hơi khít `-0.02em` ở H1/H2) lẫn văn bản thân trang (leading thoáng `1.6` giúp đọc JD dài không mỏi mắt).
- **Data & Technical Monospace Font — `JetBrains Mono`** (`next/font/google`, `subsets: ["vietnamese", "latin"]`, weights `400`, `500`, `600`):
  - Dùng kèm `font-variant-numeric: tabular-nums` cho **mọi con số cần so sánh theo cột hoặc theo dòng**: khoảng lương (`35–55 triệu`), điểm khớp CV (`84%`), chỉ số SLA (`92% · ~18h`), số đếm ứng viên trên từng tab ATS, đếm ngược Offer và kết quả bảng tính Gross↔Net 2026.

### Type Scale (`1.250` Major Third — Cân bằng giữa Editorial & Web App)
| Cấp độ | Cỡ chữ / Line-height | Weight / Tracking | Vai trò sử dụng |
|---|---|---|---|
| **Display / Hero H1** | `36px–44px` (`2.25–2.75rem`) / `1.15` | `700` / `-0.025em` | Tiêu đề trang chủ, trang SEO ngành (`/viec-lam-it/[skill]`) |
| **Page Title H2** | `24px–28px` (`1.5–1.75rem`) / `1.25` | `700` / `-0.02em` | Tiêu đề chi tiết Job, tên Công ty, tiêu đề Workspace |
| **Section Title H3** | `18px–20px` (`1.125–1.25rem`) / `1.35` | `600` / `-0.015em` | Nhóm nội dung JD, tên cột/panel chính trong ATS |
| **Card Title** | `16px` (`1rem`) / `1.4` | `600` / `-0.01em` | Tên vị trí trong Job Card, tên ứng viên trong ATS list |
| **Body Default** | `15px` (`0.9375rem`) / `1.6` | `400` / `0` | Nội dung mô tả JD, tin nhắn chat, ghi chú |
| **UI Dense / Table** | `14px` (`0.875rem`) / `1.45` | `400–500` / `0` | Form inputs, nút bấm, hàng danh sách ATS, bộ lọc |
| **Metadata / Badge** | `12px–13px` (`0.75–0.8125rem`) / `1.35` | `500` / `0.01em` | Tag kỹ năng, thời gian đăng, badge `Verified Domain`, SLA |

---

## 4. Component Stylings (Geometry, Elevation & Interaction)

Triết lý hình khối: **Góc bo vừa phải, tinh gọn** (`rounded-lg` = `8px` cho nút/input/tag lớn; `rounded-xl` = `12px` cho thẻ/modal; `rounded-full` dạng pill chỉ dành cho trạng thái & bộ đếm nhỏ). Triết lý chiều sâu: **Gần như phẳng (border-first)** — dùng viền `#E7E5E4` để tách lớp thay vì shadow dày; chỉ dùng đổ bóng cực mảnh (`0 1px 2px rgba(15,23,42,0.05)`) khi hover thẻ hoặc mở Popover/Drawer (`0 12px 32px rgba(15,23,42,0.10)`).

- **Buttons:**
  - *Primary:* Góc bo nhẹ (`8px`), nền Trust Cobalt (`#1D4ED8`), chữ trắng (`#FFFFFF`), weight `600`, cao `40px` (public) hoặc `36px` (ATS dense), chuyển màu mượt `150ms` sang `#1E40AF`, hiển thị `cursor-pointer` và vòng focus rõ `2px solid #1D4ED8` cách `2px`.
  - *Secondary / Outline:* Nền trắng (`#FFFFFF`), viền `#E7E5E4`, chữ `#0F172A`, hover chuyển nền `#F3F2EE` + viền `#D6D3D1`.
  - *Ghost / Subtle:* Không viền mặc định, chữ `#334155`, hover nền `#F3F2EE`.
  - *Destructive:* Nền `#DC2626` chữ trắng (hoặc outline viền đỏ nhạt `#FECACA` chữ `#991B1B` cho hành động rút đơn/xóa).
- **High-Signal Job Card (Màn hình đinh #1):**
  - Thẻ nền `#FFFFFF`, góc bo `12px`, viền `1px solid #E7E5E4`, padding `20px`, hover đổi viền sang `#CBD5E1` và nâng nhẹ bóng mảnh `150ms`.
  - Cấu trúc quét nhanh 3 vùng (cảm hứng YC Jobs): Logo công ty bo tròn `10px` (`48x48px`) bên trái | Giữa là 3 dòng sắc nét: (1) Tên vị trí + badge `Verified Domain` (Emerald), (2) Tên công ty · Thành phố · `Remote/Hybrid/Onsite` · SLA công khai (`Phản hồi 92% · ~18h`), (3) Tối đa **4 pill kỹ năng Must-have** nền `#F3F2EE` + dấu `+N` nếu nhiều hơn | Bên phải là **Mức lương nổi bật bằng `JetBrains Mono`** (kèm nhãn `Gross`/`Net`) + pill `% khớp CV` (nếu ứng viên đã đăng nhập & có CV mặc định) + nút Lưu tin tinh gọn.
- **Filter Bar & Active Filter Tokens (Cảm hứng Ashby):**
  - Không ẩn bộ lọc trong menu sâu. Thanh lọc ngang dính nhẹ ngay trên danh sách job với dropdown chọn nhanh (Kỹ năng, Cấp bậc, Hình thức làm việc, Khoảng lương Gross/Net, Thành phố) và hàng **Filter Token** có nút `×` xóa từng điều kiện + nút `Đặt lại` rõ ràng.
- **Inputs & Forms:**
  - Nền `#FFFFFF`, viền `1px solid #D6D3D1`, góc bo `8px`, cao `40px`, label nằm trên rõ ràng (không dùng placeholder thay label). Khi focus: viền `#1D4ED8` kèm ring mảnh `#1D4ED8/20`. Trạng thái lỗi hiển thị thông báo rõ ngay dưới ô bằng màu `#DC2626` kèm icon cảnh báo.
- **AI Career Copilot Slide-Over (`⌘K`):**
  - Nút gọn trên Top Header (`Trợ lý AI · ⌘K`) — gỡ bỏ hoàn toàn nút nổi che nội dung góc phải dưới `z-[9000]` của v1. Khi mở: Right Slide-Over Drawer rộng `420px` (full-width trên mobile), nền `#FFFFFF`, viền trái `#E7E5E4`, hiển thị rõ phạm vi trợ giúp tuyển dụng IT VN.ITJobs và các nút câu hỏi mẫu nhanh.

---

## 5. Layout Principles & 2 Chế Độ Mật Độ (Dual-Density System)

1. **Public Editorial Mode (Trang chủ, `/search`, `/jobs/[slug]`, `/companies`, `/salary`):**
   - Khung chứa tối đa `1200px` căn giữa, padding ngang `16px` (mobile) → `24px` (tablet) → `32px` (desktop).
   - Danh sách tin dạng 1 cột thoáng (tối đa `860px`) kèm cột phụ nhẹ bên phải (`300px` cho Tạo Job Alert / Bộ lọc nhanh / Tóm tắt CV Fit) hoặc 1 cột rộng sạch ở trang chủ — đảm bảo mỗi màn hình chỉ phục vụ 1 mục tiêu chính, không bày ma trận thẻ dày đặc gây ngợp.
   - Trang chi tiết Job (`/jobs/[slug]`): Bố cục 2 cột `8/4` — bên trái là nội dung JD editorial chuẩn dễ đọc (`max-w-[68ch]`), bên phải là thẻ **Apply Sticky** chứa mức lương, SLA phản hồi công ty, nút **So khớp CV trước khi nộp** và **1-Click Apply**.
2. **Technical Workspace Mode (Candidate Timeline & Employer 3-Pane Mini-ATS):**
   - Khung ứng dụng full-bleed (`max-w-[1600px]`, khóa chiều cao viewport `100dvh` cho 3-Pane ATS) với thanh điều hướng dọc mảnh bên trái (`220px`, thu gọn được còn `64px`) và thanh trên cùng hiển thị **Workspace Switcher (`/workspace/[orgSlug]`)** rõ ràng để không bao giờ nhầm công ty khi mở nhiều tab.
   - **3-Pane Mini-ATS (Desktop `≥ 1280px`):**
     - *Cột trái (`320px`):* Danh sách ứng viên cuộn độc lập, thanh tab vòng tuyển dụng kèm bộ đếm `tabular-nums` (kiểu Ashby), lọc nhanh theo Knockout & `%` Must-have.
     - *Cột giữa (`1fr`, tối thiểu `480px`):* Xem trực tiếp CV PDF (Signed URL) + câu trả lời Screening Questions + thẻ **AI Screening Summary & 5-Question Interview Kit**.
     - *Cột phải (`360px`):* Thanh tab gọn chuyển giữa `Timeline`, `Scorecard` *(khóa mù tới khi tự chấm)*, `Lịch PV` và `Chat 1-1 Realtime`.
   - **Responsive Breakpoints (`375px`, `768px`, `1024px`, `1440px`):** Dưới `1280px`, cột phải ATS chuyển thành Slide-Over Drawer theo nút bấm; dưới `1024px`, danh sách ứng viên chuyển thành chế độ Master-Detail 2 bước mượt trên mobile/tablet.

---

## 6. Motion, Micro-Interactions & Accessibility Guardrails

- **Motion tiết chế (`150ms–250ms`, easing `cubic-bezier(0.22, 1, 0.36, 1)`):**
  - Hover thẻ & nút: đổi màu nền/viền trong `150ms` (không rung lắc, không zoom phóng to gây nhức mắt).
  - Mở Slide-Over Drawer / Modal / Chọn slot PV: trượt ngang + fade nhẹ `200ms`.
  - Cập nhật Realtime (tin nhắn Chat 1-1 mới, slot PV vừa bị ứng viên khác chọn): highlight mềm màu tint (`#EFF6FF` / `#FFFBEB`) rồi tan dần trong `1.2s` để mắt nhận biết ngay thay đổi mà không giật layout.
  - **Bắt buộc tôn trọng `prefers-reduced-motion: reduce`:** tắt mọi transition trượt/fade khi người dùng bật giảm chuyển động.
- **Accessibility & Interactive Hygiene:**
  - 100% tương tác chính điều khiển được bằng bàn phím (`Tab`, `Esc` đóng Drawer/Modal, `⌘K`/`Ctrl+K` mở AI Copilot).
  - Không bao giờ dùng màu sắc đơn độc để báo trạng thái — luôn đi kèm nhãn chữ tiếng Việt rõ nghĩa và icon `lucide-react` (`aria-hidden="true"` cho icon trang trí, `aria-label` rõ cho nút chỉ có icon).
  - Vùng chạm tối thiểu `40×40px` trên mobile cho mọi nút bấm, bộ lọc và thẻ chọn slot phỏng vấn.
