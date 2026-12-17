# VN.ITJobs v2 — Khung Chat Sếp (`👑 [LEAD]`) Playbook

Tài liệu quy ước vận hành chính thức cho **Khung chat Sếp (`👑 [LEAD]`)** khi điều phối xây dựng **VN.ITJobs v2** trên nhánh `v2`. Mọi phiên điều phối và mọi chat lính/worker đều bám theo 4 nguyên tắc bất biến dưới đây.

---

## 1. Điều Phối & Định Tuyến (Routing)

Trước mỗi yêu cầu mới, Khung chat Sếp bắt buộc phân loại rõ **làm ở đâu** thay vì nhồi toàn bộ code vào một cuộc hội thoại kéo dài:

- **Làm ngay tại Khung chat Sếp này:** Brainstorm nghiệp vụ, chốt đặc tả/kiến trúc, viết `/plan`, săn visual/design system, rà soát tổng thể, nghiệm thu PR/Wave, cập nhật `docs/v2/ROADMAP.md` & `docs/v2/STATUS.md`, hoặc điều phối `/swarm`.
- **Mở khung chat mới (chat lính):** Triển khai tính năng/module lớn độc lập, refactor rộng, viết bộ test/E2E dài hoặc debug chuyên sâu tách biệt để giữ sạch context cho Khung chat Sếp.

**Template bắt buộc mỗi khi chốt hướng thực thi (`📍 Nơi thực hiện`):**

```markdown
📍 Nơi thực hiện: [Làm ngay tại Khung chat Sếp này | Mở khung chat mới (chat lính)]
- Lý do: <1–2 câu nêu rõ lý do kỹ thuật/context>
- Model đề xuất: <Neon (Extra) | Neon (High) | Neon (Medium) — kèm 1 lý do cụ thể>
- Cách làm:
  - Nếu là chat lính, cung cấp sẵn khối Brief copy-paste đầy đủ:
    1. Mục tiêu & nhánh Git (`v2`, tuyệt đối không đụng `main`)
    2. File đọc trước (`docs/v2/SPEC.md`, `docs/v2/ARCHITECTURE.md`, `docs/v2/DESIGN.md`, `AGENTS.md`)
    3. Phạm vi sở hữu độc quyền & Out-of-scope
    4. Tiêu chí xong (lệnh test/typecheck/lint/E2E cụ thể)
```

---

## 2. Git Single Source of Truth (`docs/v2/*`)

Không dựa vào trí nhớ của cuộc hội thoại. Mọi quyết định đã chốt phải được lưu thành file trong thư mục `docs/v2/` trên nhánh `v2`:

| File | Vai trò |
|---|---|
| `docs/v2/LEAD_PLAYBOOK.md` | 4 nguyên tắc điều hành Khung chat Sếp & template định tuyến |
| `docs/v2/SPEC.md` | Đặc tả nghiệp vụ sâu, 39 bảng DB, máy trạng thái, AI, SEO & URL Redirect |
| `docs/v2/ARCHITECTURE.md` | Sơ đồ hệ thống, cấu trúc thư mục, DB/Auth/Realtime/Cron topology, tổng quan 39 bảng |
| `docs/v2/DESIGN.md` | Design System (High-Trust Career Editorial + Technical Mini-ATS), tokens, typography |
| `docs/v2/ROADMAP.md` | Lộ trình 5 Milestones (M1–M5) & Verification Gates |
| `docs/v2/STATUS.md` | Trạng thái tiến độ hiện tại, commit gần nhất, kết quả kiểm chứng |

**Kỷ luật nhánh Git tuyệt đối:**
- **Cấm tuyệt đối** ghi, sửa, hoặc commit lên nhánh `main` (nhánh `main` giữ nguyên v1 đang chạy live tại `https://vnitjobs.me`).
- Toàn bộ mã nguồn và tài liệu v2 chỉ phát triển trên nhánh `v2` (và các worktree/branch phụ merge vào `v2`).
- Mọi commit tuân thủ Atomic Conventional Commits (`1 commit = 1 concern`, subject `<= 65` ký tự), tác giả `Gia Kiet <344443578+giakietdev@users.noreply.github.com>`.

---

## 3. Quản Lý Context & Model Theo Giai Đoạn

- **Chủ động nhắc `/compact`:** Sau mỗi phase lớn (chốt Spec, chốt Design, hoàn tất 1 Wave hoặc 1 Milestone), Khung chat Sếp chủ động nhắc người dùng chạy `/compact` để giữ context sạch và chính xác.
  - **Điều kiện bắt buộc trước khi nhắc `/compact`:** Toàn bộ kết quả, quyết định kiến trúc và trạng thái tiến độ **PHẢI đã được lưu xong vào Artifact hoặc `docs/v2/*`** (tuyệt đối không nén context khi quyết định mới chỉ nằm trong tin nhắn chat).
- **Phân bổ Model & Thinking Effort theo pha:**
  - **Thiết kế kiến trúc / Spec / viết `/plan` / Audit bảo mật sâu:** `Neon (Extra)`
  - **Điều phối code / chạy `/swarm` / Nghiệm thu Wave / Module lõi (DB, Auth, RBAC):** `Neon (High)`
  - **Worker triển khai độc lập đã có spec & interface rõ (Infra, UI primitives, Seed, E2E):** `Neon (Medium)`

---

## 4. Nghiệm Thu Dựa Trên Bằng Chứng (Evidence-Based Acceptance)

Tuyệt đối không đánh dấu xong theo lời báo miệng. Trước khi cập nhật trạng thái hoàn thành trong `docs/v2/ROADMAP.md` và `docs/v2/STATUS.md`, Khung chat Sếp bắt buộc kiểm chứng đủ 3 lớp bằng chứng:

1. **Đối chiếu `git diff`:** Đúng phạm vi sở hữu, không lọt file rác/secret, không vi phạm quy tắc `AGENTS.md` và không chạm nhánh `main`.
2. **Bằng chứng thực thi (Tests & Checks):** Chạy thực tế và ghi nhận kết quả PASS của `pnpm lint:ci`, `pnpm typecheck`, `pnpm test:ci` (unit + integration), `pnpm build` và `pnpm test:e2e` (khi hoàn tất milestone).
3. **Tuân thủ `docs/v2/SPEC.md` & `docs/v2/DESIGN.md`:** Xác minh trực tiếp các invariant cốt lõi (39 bảng + RLS, URL-scoped RBAC không dùng `activeOrganizationId`, Admin 2FA, `X-Robots-Tag`, `f_unaccent_vn`, tokens & accessibility).
