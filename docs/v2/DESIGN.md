# Design System: VN.ITJobs v2.1 (`docs/v2/DESIGN.md`)

**Hướng thẩm mỹ đã chốt (sau `/grill-me` + Reference Hunt):** **Kinetic Dev-Native Startup & Technical Mini-ATS** *(Pha trộn nhịp **Obsidian Dark Hero + Command Bar `⌘K` + Chiều sâu thẻ của Raycast**, **Điểm nhấn Signal Emerald + Sân khấu 3-Tab Interactive Product Preview của Supabase**, và **Lưới kiến trúc hairline `1px` + Nền sáng Zinc tinh khiết cho đọc JD / 3-Pane ATS của Vercel**)*.

**Chế độ không gian:** **Dark Obsidian Hero (`#09090B`) → Crisp Architectural Zinc Light (`#FAFAFA` / `#FFFFFF`)** cho toàn bộ khu đọc JD dài, tìm kiếm, bộ lọc và 3-Pane Mini-ATS *(mọi token đi qua `:root` CSS Custom Properties trên Tailwind CSS v4, sẵn sàng mở rộng Full Dark Mode ở Phase 2)*.

---

## 1. Visual Direction & 5-Line Craft Floor

- **Product:** Nền tảng tuyển dụng IT minh bạch lương Gross/Net 2026, xác minh tên miền, đo SLA phản hồi 90 ngày và Mini-ATS 3 cột cho kỹ sư & doanh nghiệp công nghệ Việt Nam.
- **Character:** Sắc lẹm, giàu năng lượng kỹ sư, sinh động có kiểm soát (`engineered, tactile, kinetic`).
- **World:** Bề mặt đen Obsidian mờ mịn kết hợp thép/giấy kỹ thuật Zinc lạnh sắc nét với đường lưới kiến trúc `1px` và tín hiệu xanh Ngọc Lục Bảo sống động.
- **Moments:** (1) Hero Obsidian liền mép trên `y = 0` + Thanh Command Search + **Sân khấu 3-Tab Product Preview tương tác thật**, (2) **Dual-Row Horizontal Kinetic Marquee** (kỹ năng & cam kết minh bạch), (3) **Auth Split-Screen** với 2 cột thẻ chạy dọc ngược chiều trên nền Obsidian.
- **Signature:** Biểu tượng **Logo SVG độc bản `<BrandMark />`** (dấu nhắc kỹ sư `>_` + nút tín hiệu Emerald vẽ nét có hoạt ảnh khi vào trang/hover), phím tắt nổi 3D mảnh `⌘K`, và thanh tiến trình chuyển trang Emerald `2px` ở mép trên cùng.

**Kỷ luật chống AI-Slop tuyệt đối:** Cấm dải màu tím–xanh neon đại trà, cấm glow lòe loẹt mờ đục, cấm dùng emoji thay icon chức năng (`100%` `lucide-react` nét `1.75px` + `<BrandMark />` SVG), cấm nhồi thẻ lồng trong thẻ vô nghĩa, cấm giữ các ô KPI số `0` trống rỗng làm tụt mood khi mới launch.

---

## 2. Color Palette & Semantic Tokens (`src/app/globals.css`)

Mọi cặp chữ/nền đều bảo đảm tương phản tối thiểu **WCAG AA ≥ 4.5:1** cho chữ thường và **≥ 3:1** cho chữ lớn / icon tương tác.

### 2.1. Architectural Light Surfaces (Nội dung công khai, Tìm việc, JD, Candidate, 3-Pane ATS, Admin)
- **Architectural Zinc Canvas (`#FAFAFA`):** Nền canvas sáng tinh khiết, sắc lạnh và hiện đại hơn nền beige cũ (`#FAFAF8`).
- **Crisp Surface White (`#FFFFFF`):** Bề mặt thẻ Job, hộp bộ lọc, cột ATS, bảng dữ liệu và form Auth bên phải.
- **Zinc Subtle (`#F4F4F5`):** Nền hover nhẹ, pill kỹ năng trung tính, đầu bảng và nền khu đọc phụ.
- **Hairline Zinc Border (`#E4E4E7`):** Đường viền kiến trúc `1px` mảnh và sắc.
- **Strong Interactive Border (`#D4D4D8`):** Viền hover / input nghỉ.
- **Obsidian Primary Ink (`#09090B`):** Màu chữ chính (tương phản > 19:1 trên nền trắng).
- **Zinc Body Ink (`#3F3F46`):** Nội dung JD, tin nhắn chat, mô tả chi tiết.
- **Muted Metadata Zinc (`#52525B`):** Nhãn phụ, thời gian đăng, địa điểm, gợi ý form (tương phản > 7.2:1 trên `#FFFFFF` và > 6.5:1 trên `#F4F4F5`).

### 2.2. Obsidian Dark Stage Surfaces (Hero Trang chủ, Cột trái Auth Split-Screen, CTA Band)
- **Obsidian Canvas (`#09090B`):** Nền sân khấu chính cho Hero, Auth Left Pane và khối chuyển đổi cuối trang.
- **Obsidian Surface (`#111114`):** Bề mặt thẻ nổi, Command Bar và khung Product Preview trên nền tối.
- **Obsidian Elevated (`#18181B`):** Nền tab đang chọn, phím keycap 3D tối và bề mặt hover.
- **Obsidian Hairline (`rgba(255, 255, 255, 0.10)`):** Viền mảnh `1px` sắc nét trên nền tối (`rgba(255, 255, 255, 0.18)` khi hover).
- **Obsidian Text Primary (`#FAFAFA`) / Secondary (`#A1A1AA`) / Muted (`#71717A`):** Phân cấp chữ chuẩn trên nền tối *(chú ý chỉ dùng `#A1A1AA` trở lên cho chữ đọc được trên `#09090B` để đạt WCAG AA > 7:1)*.

### 2.3. Signal Emerald & Semantic Status Accents
- **Signal Emerald Primary (`#059669` trên nền sáng / `#10B981` trên nền tối)** *(hover `#047857`, soft tint `#ECFDF5`, text-on-tint `#065F46`, on-primary `#FFFFFF`)*: Màu bản sắc sống duy nhất của VN.ITJobs — nút CTA chính, dấu hiệu Verified Domain, mức lương công khai nổi bật, trạng thái Live/Hired, thanh tiến trình chuyển trang và điểm sáng logo.
- **Monochrome Obsidian Action (`#09090B` hover `#18181B`, chữ `#FFFFFF`):** Nút hành động thứ cấp tương phản cao kiểu Vercel trên nền sáng *(dùng kết hợp với Signal Emerald để tạo nhịp 90% Monochrome + 10% Signal Emerald)*.
- **Signal Info / Interactive Focus (`#0284C7` / `#059669`):** Vòng focus bàn phím dùng `#059669` (trên nền sáng) và `#34D399` (trên nền tối) rõ nét.
- **Signal Amber (`#D97706`, soft `#FFFBEB`, text `#92400E`):** SLA trung bình, Offer sắp hết hạn (`< 48h`), tin chờ duyệt, cảnh báo AI JD Linter.
- **Critical Rose (`#DC2626`, soft `#FEF2F2`, text `#991B1B`):** Knockout không đạt, trạng thái Rejected/Withdrawn, nút xóa/rút đơn, lỗi xác thực.

### 2.4. Tailwind CSS v4 Token Blueprint (`src/app/globals.css`)
```css
@import "tailwindcss";

:root {
  /* Light Architectural Zinc Surfaces */
  --bg-canvas: #fafafa;
  --bg-surface: #ffffff;
  --bg-subtle: #f4f4f5;
  --border-default: #e4e4e7;
  --border-strong: #d4d4d8;

  /* Ink Hierarchy */
  --text-primary: #09090b;
  --text-secondary: #3f3f46;
  --text-muted: #52525b;

  /* Obsidian Dark Stage Tokens */
  --stage-bg: #09090b;
  --stage-surface: #111114;
  --stage-elevated: #18181b;
  --stage-border: rgba(255, 255, 255, 0.1);
  --stage-border-strong: rgba(255, 255, 255, 0.2);
  --stage-text: #fafafa;
  --stage-text-muted: #a1a1aa;

  /* Brand Signal Emerald */
  --accent-primary: #059669;
  --accent-primary-hover: #047857;
  --accent-primary-soft: #ecfdf5;
  --accent-signal: #10b981;
  --accent-signal-bright: #34d399;
  --on-primary: #ffffff;

  /* Semantic Status */
  --status-success: #059669;
  --status-success-soft: #ecfdf5;
  --status-success-text: #065f46;

  --status-warning: #d97706;
  --status-warning-soft: #fffbeb;
  --status-warning-text: #92400e;

  --status-danger: #dc2626;
  --status-danger-soft: #fef2f2;
  --status-danger-text: #991b1b;

  /* Physics-Based Spring Easing (Baseline Widely Available) */
  --ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: linear(
    0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017,
    1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%,
    1.051 39.6%, 1.017 43.1%, 0.991, 0.977 51%, 0.974 53.8%, 0.975 57.1%,
    0.997 69.8%, 1.003 76.9%, 1.004 83.8%, 1
  );
}
```

---

## 3. Typography Rules (Đã Kiểm Duyệt Dấu Tiếng Việt Trực Quan)

- **Display / Hero & Section Heading Font — `Bricolage Grotesque`** (`next/font/google`, `subsets: ["vietnamese", "latin"]`, weights `500`, `600`, `700`, CSS var `--font-display`):
  - *Đã kiểm chứng trực quan trên Google Fonts Specimen với chuỗi dấu kép nặng* (`Kỹ sư Phần mềm — Lương 35–55 triệu Đã xác minh`): mọi dấu chồng `ỹ`, `ư`, `ầ`, `ề`, `ơ`, `ệ`, `Đ` tách bạch sắc nét ở `400/500/600/700`, không lệch baseline, không fallback về font hệ thống.
  - Chỉ dùng cho `H1`, `H2` lớn và Brand Wordmark để tạo cá tính startup kỹ sư sắc nét, không lạm dụng vào đoạn văn dài.
- **Primary UI & Body Font — `Be Vietnam Pro`** (`next/font/google`, `subsets: ["vietnamese", "latin"]`, weights `400`, `500`, `600`, `700`, CSS var `--font-sans`):
  - Dùng cho toàn bộ UI controls, thẻ Job, nội dung JD dài (`leading-[1.6]`, `max-w-[68ch]`), form, ATS và Admin.
- **Technical & Numerical Font — `JetBrains Mono`** (`next/font/google`, `subsets: ["vietnamese", "latin"]`, weights `400`, `500`, `600`, CSS var `--font-mono`):
  - Kèm `font-variant-numeric: tabular-nums` cho mọi mức lương (`40 – 60 triệu`), `% khớp CV`, chỉ số SLA (`93.8% · ~18.5h`), đếm ngược Offer, phím tắt `⌘K` và bảng lương 2026.

### Type Scale
| Cấp độ | Font / Cỡ chữ / Line-height | Weight / Tracking | Vai trò sử dụng |
|---|---|---|---|
| **Hero Display H1** | `Bricolage Grotesque` · `clamp(2.5rem, 5.2vw, 4.25rem)` / `1.06` | `700` / `-0.035em` | Tiêu đề chủ lực trên Hero Obsidian |
| **Section Display H2** | `Bricolage Grotesque` · `28px–36px` / `1.15` | `600–700` / `-0.025em` | Tiêu đề khối lớn Trang chủ, Chi tiết Job, Công ty, `/salary` |
| **Workspace Title H2** | `Bricolage Grotesque` · `22px–26px` / `1.25` | `600` / `-0.02em` | Tiêu đề trang Candidate / Workspace / Admin |
| **Card & Panel Title H3** | `Be Vietnam Pro` · `16px–18px` / `1.35` | `600` / `-0.01em` | Tên vị trí trong `JobCard`, tiêu đề cột ATS |
| **Body Default** | `Be Vietnam Pro` · `15px` / `1.6` | `400` / `0` | Mô tả JD, chat 1-1, ghi chú scorecard |
| **UI Dense / Controls** | `Be Vietnam Pro` · `14px` / `1.45` | `400–500` / `0` | Input, nút bấm, filter bar, hàng danh sách ATS |
| **Metadata / Keycap** | `Be Vietnam Pro` / `JetBrains Mono` · `12px–13px` / `1.35` | `500` / `0` | Tag kỹ năng, SLA, keycap `⌘K`, badge Verified *(không đặt chữ `< 13px` ở Hero)* |

---

## 4. Brand Identity & 5 Kinetic Motion Pillars (Chuyển Động Vui Mắt & Chuẩn Web 2026)

Toàn bộ hoạt ảnh chạy trên **GPU compositor (`transform`, `opacity`, `clip-path`)** — **tuyệt đối không** dùng `transition: all`, không animate `width`/`height`/`top`/`left`, không cài thư viện JS nặng (giữ PageSpeed Insights **98–100**).

### 4.1. Trụ cột 1 — Animated SVG Logo (`<BrandMark />`)
- **Thiết kế:** Biểu tượng hình học độc bản đặt trong khung bo góc vuông sắc `28×28` / `32×32` (nền Obsidian `#09090B` viền hairline trên nền sáng, hoặc nền `#18181B` viền Emerald mờ trên nền tối): nét mũi tên terminal `>` màu trắng sắc nét kết hợp thanh gạch ngang `_` / nút tín hiệu màu **Signal Emerald (`#10B981`)**.
- **Hoạt ảnh:**
  - Khi load/vào trang: nét `>` vẽ mượt bằng `stroke-dashoffset` + chấm Emerald bật nảy nhẹ (`--ease-spring`, chỉ chạy 1 lần khi mount).
  - Khi hover: mũi tên trượt nhẹ sang phải (`translateX(1.5px)`) và nút Emerald nháy nhịp ngắn (tối đa 2 nhịp — tuyệt đối dưới ngưỡng WCAG 2.3.1 `< 3` lần/giây).
  - Dùng thống nhất trên `PublicShell`, `AuthLayout`, `WorkspaceShell`, `CandidateShell`, `AdminLayout` và `opengraph-image.tsx`.

### 4.2. Trụ cột 2 — Kinetic Horizontal & Vertical Ticker Banners *(Chuẩn WCAG 2.2.2)*
- **Banner chạy ngang 2 chiều ngược nhau (`<KineticMarquee />`) trên Trang chủ:**
  - *Hàng 1 (trái → phải, ~36s):* Tech Stack IT thực tế (`TypeScript`, `Next.js`, `Go`, `Rust`, `Kubernetes`, `PostgreSQL`, `Python AI`, `React Native`, `DevOps`...) với biểu tượng Lucide + nút dot Emerald.
  - *Hàng 2 (phải → trái, ~42s):* Tín hiệu minh bạch & năng lực nền tảng (`Công khai Lương Gross/Net 2026`, `Xác minh tên miền DNS`, `Đo SLA phản hồi 90 ngày`, `3-Pane Mini-ATS`, `Blind Scorecard`, `Chat 1-1 Realtime`, `1-Click Apply`, `AI JD–CV Fit`).
  - Dùng `mask-image: linear-gradient(to right, transparent, black 8%, black 92%, transparent)` để tan 2 đầu mượt mà *(focus indicator đặt trên phần tử cha không bị mask)*.
- **Banner chạy dọc 2 cột ngược chiều (`<AuthKineticStream />`) ở nửa trái Obsidian của `/auth/*`:**
  - 2 cột thẻ sản phẩm thu nhỏ (Job Signal, JD–CV Fit `88%`, Lịch phỏng vấn tự chọn, Blind Scorecard, Offer đếm ngược, Lương Gross→Net 2026) trôi dọc ngược chiều nhau (`translate3d(0, -50%, 0)`), mờ dần 2 đầu trên/dưới bằng `mask-image`.
- **Kỷ luật tiếp cận bắt buộc (WCAG 2.2.2 Pause, Stop, Hide):**
  - Mọi banner tự chạy `> 5s` **BẮT BUỘC** có: (1) tự tạm dừng khi `:hover` hoặc `:focus-within`, (2) **nút `<button>` hiện rõ `Tạm dừng` / `Chạy tiếp` thao tác được bằng bàn phím** *(đổi nhãn động, KHÔNG gắn `aria-pressed` song song để tránh screen reader đọc nhầm)*, và (3) dừng tĩnh hoàn toàn khi `prefers-reduced-motion: reduce`.

### 4.3. Trụ cột 3 — Hoạt ảnh Đăng nhập & Auth Split-Screen (`/auth/*`)
- Bố cục 2 cột `lg:grid-cols-[1.12fr_1fr]` trên desktop (mobile xếp gọn header + form):
  - *Nửa trái (Obsidian `#09090B`):* `<BrandMark />` + thông điệp ngắn sắc nét + `<AuthKineticStream />` 2 cột chạy dọc ngược chiều + hiệu ứng pointer spotlight cực dịu (CSS `--mx/--my`, fallback tĩnh trên mobile).
  - *Nửa phải (Crisp White `#FFFFFF`):* Card form xuất hiện với nhịp **staggered reveal** mượt (`translateY(8px) → 0`), input focus viền Emerald sắc nét, nút submit có hiệu ứng nhấn tactile (`active:scale-[0.985]`) và **micro-shake ngang nhẹ** (`vn-shake`, `320ms`) khi sai mật khẩu hoặc mã 2FA.

### 4.4. Trụ cột 4 — Hoạt ảnh Chuyển trang (`<RouteProgressBar />` + View Transitions)
- **Top Emerald Route Progress Bar (`<RouteProgressBar />` ở `RootLayout`):** Thanh `2px` màu Signal Emerald (`#10B981`) lướt ngang ở mép trên cùng mỗi khi người dùng bấm link nội bộ chuyển trang.
- **Smooth Page Enter (`src/app/template.tsx`):** Wrapper nhẹ tạo hiệu ứng `vn-page-enter` (`opacity` + `translateY(6px) → 0`, `220ms var(--ease-out-expo)`) chỉ kích hoạt bên trong `@media (prefers-reduced-motion: no-preference)` → không bao giờ kẹt `opacity: 0`.
- **Native CSS View Transitions:** Khai báo `@view-transition { navigation: auto; }` + animation gọn cho `::view-transition-old(root)` / `::view-transition-new(root)` (tắt sạch bằng `animation: none !important` trong `@media (prefers-reduced-motion: reduce)`), giữ tối đa 1 `view-transition-name: brand-mark` duy nhất trên mỗi view.

### 4.5. Trụ cột 5 — Sân khấu Interactive 3-Tab Product Preview & Scroll-Driven Reveals
- **Sân khấu 3-Tab ngay dưới Hero Trang chủ (`<HeroProductStage />`):**
  - Thanh tab nổi trên nền Obsidian cho phép khách bấm đổi trực tiếp giữa **3 màn hình sản phẩm thật (gắn nhãn rõ *"Trải nghiệm minh họa"*)**:
    1. **3-Pane Mini-ATS:** Xem thử giao diện duyệt CV, vòng tuyển dụng, Blind Scorecard và Chat 1-1 Realtime.
    2. **JD–CV Fit & SLA Minh bạch:** Xem thử thẻ Job có badge `Verified Domain`, chỉ số phản hồi 90 ngày và thanh phân tích khớp kỹ năng Must-have.
    3. **Lương Gross ↔ Net 2026 Tương tác:** Kéo slider mức lương thực tế (gọi trực tiếp hàm tính thuế 2026 thật của dự án!) để thấy số Net `tabular-nums` nhảy mượt ngay trên trang chủ.
  - Thanh gạch chân/pill tab trượt mượt bằng `--ease-spring`.
- **Scroll-Driven Reveals chuẩn 2026:** Dùng tiến bộ tăng cường CSS thuần bên trong `@media (prefers-reduced-motion: no-preference)` và `@supports ((animation-timeline: view()) and (animation-range: entry))` *(luôn đặt `animation-timeline` và `animation-range` SAU shorthand `animation`)* — trình duyệt cũ hoặc tắt chuyển động hiển thị tĩnh rõ 100%, không cần JS scroll listener.
- **Reduced Motion chuẩn mực (`modern-web-guidance`):** **Cấm** đặt `animation-duration: 0.01ms !important` toàn cục. Toàn bộ animation chuyển động không gian/chạy liên tục phải được bọc trong `@media (prefers-reduced-motion: no-preference)` hoặc hạ nhịp riêng từng lớp; giữ nguyên transition đổi màu `color`/`background-color`/`border-color` lành tính.

---

## 5. Layout Architecture & Component Polish

### 5.1. Public Flagship Layout (Trang chủ, `/search`, `/jobs/[slug]`, `/companies`, `/salary`)
- **Top Header (`PublicShell`):**
  - Ở trang chủ (`/`), Header gắn liền mượt vào nền Obsidian `y = 0` (chữ sáng, đường viền mờ `rgba(255,255,255,0.08)`), khi cuộn qua Hero hoặc ở các trang nội dung (`/search`, `/jobs/*`, `/companies`, `/salary`) chuyển nền kính sáng sạch `bg-white/90 backdrop-blur-md border-b border-[var(--border-default)]`.
  - Cụm nút **Trợ lý AI + keycap `⌘K`** nổi 3D mảnh; User menu đã đăng nhập bổ sung nút **Đăng xuất** trực tiếp.
- **Trang chủ (`/`):**
  1. **Obsidian Hero (`y = 0`):** Lưới kiến trúc hairline mờ + ánh sáng tâm nhẹ phía sau, H1 `Bricolage Grotesque` căn giữa ngắn gọn, 1–2 dòng mô tả súc tích, **Command Search Bar** (input từ khóa + chọn thành phố tùy biến đẹp + nút `Tìm việc` Signal Emerald + quick chips Remote / HCM / Hà Nội), và ngay bên dưới là **`<HeroProductStage />` 3-Tab tương tác**.
  2. **Dual-Row `<KineticMarquee />`:** Dải băng chạy ngang 2 chiều (Kỹ năng IT & Cam kết minh bạch) kèm nút `Tạm dừng`.
  3. **Live Jobs & Verified Companies (Nền Zinc Light `#FAFAFA`):**
     - Khi DB có tin thật (`activeJobsCount > 0`): hiển thị dải **Live Trust Strip** (số tin đang tuyển, công ty đã xác thực, SLA thực tế) + danh sách **`JobCard`** sắc nét + danh bạ công ty xác thực.
     - Khi DB mới launch (`0` tin): **ẩn hoàn toàn 3 ô KPI số `0`**; thay bằng khối **Dual-Track Launch** (2 thẻ sắc nét cho *Ứng viên tạo hồ sơ / nhận Job Alert* & *Doanh nghiệp mở Workspace ATS miễn phí*).
  4. **Obsidian Bottom CTA Band:** Dải tối tương phản kết trang trước Footer sáng gọn.
- **High-Signal `JobCard`:** Giữ nguyên cấu trúc 3 vùng và các invariant kiểm thử (`.h-12.w-12.rounded-[10px]`, `Verified Domain`, SLA 90d, tối đa 4 pill Must-have `+N`, lương `font-mono tabular-nums`), nâng cấp chiều sâu viền + bóng mảnh 2 lớp, mũi tên chi tiết trượt nhẹ khi hover, điểm nhấn lương Signal Emerald.

### 5.2. Technical Workspace Mode (Candidate, 3-Pane Mini-ATS, Admin — Wave 2)
- Đồng bộ toàn bộ token về hệ **Architectural Zinc (`#FAFAFA` / `#FFFFFF` / `#E4E4E7`) + Signal Emerald (`#059669`) + `<BrandMark />`**.
- **3-Pane Mini-ATS:** Sửa dứt điểm lỗi overlap thanh trên cùng giữa select chọn Job và nút `Pipeline & Cộng tác viên` bằng bố cục `flex-wrap`/`min-w-0` chuẩn; thay khung nền đen trống trong trình xem CV PDF bằng nền giấy kỹ thuật Zinc có khung loading/fallback sáng rõ; tinh gọn hiển thị slug workspace trong thanh điều hướng (giữ ngữ cảnh rõ ràng không thô kệch).
- **Admin Console:** Loại bỏ toàn bộ câu chữ nội bộ kỹ thuật (*"ghi nguyên tử vào PostgreSQL 16"*, *"Admin Console — VN.ITJobs v2"*), thay bằng ngôn ngữ quản trị sản phẩm gọn gàng, mật độ số liệu sắc nét.
- **2FA Setup (`two-factor-setup-card.tsx`):** Render trực tiếp **mã QR SVG quét được ngay** bên cạnh khóa nhập tay.

---

## 6. Verification & Accessibility Gate
- `html, body` dùng `overflow-x: clip` (tuyệt đối không tràn ngang ở `375px` / `390px` / `768px` / `1440px`).
- Toàn bộ banner tự chạy có nút Pause/Play bàn phím (WCAG 2.2.2) và tắt an toàn khi `prefers-reduced-motion: reduce`.
- Tương phản WCAG AA ≥ 4.5:1 cả trên nền **Obsidian (`#09090B`)** lẫn **Architectural Zinc (`#FAFAFA`/`#FFFFFF`)**.
- Giữ nguyên tốc độ **PSI ≥ 95–100**, WAVE **0 Errors / 0 Contrast Errors**, và `100%` test unit + integration + E2E PASS.
