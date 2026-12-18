import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Download,
  FileLock2,
  KeyRound,
  Scale,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { CopilotCompassMark } from "@/components/icons/craft-icons";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  APP_URL_DEFAULT,
  CONTACT_EMAIL,
  CV_SIGNED_URL_TTL_SECONDS,
  PDPL_CV_PURGE_DAYS,
  PDPL_POLICY_VERSION,
} from "@/lib/constants";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("staticPages.privacyTitle")} | VN.ITJobs`,
  description: t("staticPages.privacySubtitle"),
  alternates: {
    canonical: `${APP_URL_DEFAULT}/privacy`,
  },
  openGraph: {
    title: `${t("staticPages.privacyTitle")} | VN.ITJobs`,
    description: t("staticPages.privacySubtitle"),
    url: `${APP_URL_DEFAULT}/privacy`,
    siteName: "VN.ITJobs",
    type: "website",
    locale: "vi_VN",
  },
};

export default function PrivacyPage() {
  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[920px] space-y-8 py-4">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="sky">
              <Scale className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Luật 91/2025/QH15 (Điều 25)</span>
            </Badge>
            <Badge variant="outline">
              <span className="font-mono text-xs">Phiên bản: {PDPL_POLICY_VERSION}</span>
            </Badge>
          </div>

          <h1 className="font-display text-[30px] font-bold leading-[1.15] tracking-[-0.01em] text-[var(--text-primary)] sm:text-[38px]">
            {t("staticPages.privacyTitle")}
          </h1>

          <p className="max-w-[68ch] text-base leading-relaxed text-[var(--text-secondary)]">
            {t("staticPages.privacySubtitle")}
          </p>
        </header>

        {/* Core Legal Pillars */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="shadow-[var(--shadow-crisp)]">
            <CardHeader>
              <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]">
                <CopilotCompassMark className="h-5 w-5" />
              </div>
              <CardTitle className="text-base">Ẩn danh PII (redactCvPii) &amp; AI Opt-in</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p>
                Mọi tính năng AI (So khớp JD–CV, AI Screening Summary, Interview Kit) đều là{" "}
                <strong>tùy chọn (opt-in)</strong> theo sự đồng ý tường minh{" "}
                <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                  ai_cv_processing
                </code>
                . Ứng viên có thể ứng tuyển hoàn toàn bình thường mà không cần kích hoạt AI.
              </p>
              <p>
                Trước khi gửi nội dung kỹ năng và kinh nghiệm tới mô hình AI, hệ thống luôn chạy{" "}
                <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                  redactCvPii()
                </code>{" "}
                để cắt bỏ SĐT, Email, Địa chỉ, CCCD, Tên thật và các liên kết định danh cá nhân.
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-[var(--shadow-crisp)]">
            <CardHeader>
              <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]">
                <Clock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <CardTitle className="text-base">
                PDPL Auto-Purge: Tự hủy CV rớt sau {PDPL_CV_PURGE_DAYS} ngày
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p>
                Tuân thủ Điều 25 Luật Bảo vệ Dữ liệu Cá nhân 91/2025/QH15: các bản chụp CV PDF và văn
                bản trích xuất của đơn ứng tuyển đã bị từ chối hoặc rút đơn sẽ được tác vụ định kỳ{" "}
                <strong>tự động xóa vĩnh viễn sau {PDPL_CV_PURGE_DAYS} ngày</strong> nếu ứng viên
                không chủ động bật đồng ý lưu trữ (
                <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                  cv_retention_consent
                </code>
                ).
              </p>
              <p>
                Hệ thống chỉ giữ lại siêu dữ liệu ẩn danh phục vụ thời gian chờ nộp lại (cooldown 30
                ngày) và tính chỉ số phản hồi SLA công khai của doanh nghiệp.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Detailed Editorial Sections */}
        <article className="space-y-6 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-crisp)]">
          <section className="max-w-[68ch] space-y-2">
            <div className="flex items-center gap-2">
              <FileLock2 className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                1. Lưu trữ CV an toàn &amp; Kiểm soát truy cập
              </h2>
            </div>
            <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Mọi tệp CV PDF được quét an toàn trước khi lưu vào kho lưu trữ riêng tư (Private
              Bucket), không bao giờ mở đường dẫn công khai. Khi ứng viên hoặc thành viên HR/Hiring
              Manager được phân quyền xem CV, hệ thống chỉ cấp liên kết có chữ ký ngắn hạn hết hạn
              sau{" "}
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {CV_SIGNED_URL_TTL_SECONDS} giây
              </span>{" "}
              kèm header <code className="font-mono text-xs">Cache-Control: private, no-store</code>.
            </p>
          </section>

          <section className="max-w-[68ch] space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                2. Nhật ký đồng ý bất biến &amp; Quyền kiểm soát Talent Pool
              </h2>
            </div>
            <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Mọi hành động cấp hoặc thu hồi đồng ý xử lý dữ liệu cá nhân đều được ghi nhận nối đuôi
              (append-only) trong bảng{" "}
              <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                data_consent_logs
              </code>{" "}
              cùng phiên bản chính sách và thời điểm thực hiện. Trên Talent Pool, thông tin liên hệ
              của bạn luôn ẩn danh — nhà tuyển dụng chỉ thấy Email/SĐT sau khi chính bạn bấm{" "}
              <strong>Đồng ý lời mời</strong>. Bạn cũng có thể chặn công ty hoặc tên miền email hiện
              tại bất cứ lúc nào.
            </p>
          </section>

          <section className="max-w-[68ch] space-y-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--accent-coral)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                3. Quyền xuất dữ liệu (Export JSON) &amp; Xóa tài khoản (Delete Account)
              </h2>
            </div>
            <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Bạn có toàn quyền yêu cầu tải về bản sao đầy đủ dữ liệu cá nhân dưới định dạng JSON có
              cấu trúc, quản lý các mục đồng ý PDPL, hoặc yêu cầu xóa vĩnh viễn tài khoản cùng toàn
              bộ tệp CV PDF khỏi hệ thống ngay trong trang cài đặt quyền riêng tư.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/candidate/settings/privacy"
                className={buttonVariants({ variant: "default" })}
              >
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Mở Trung tâm Quyền riêng tư (Export JSON / Xóa tài khoản)</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <Link
                href="/contact"
                className={buttonVariants({ variant: "outline" })}
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Liên hệ phụ trách dữ liệu</span>
              </Link>
            </div>
            <p className="pt-2 text-xs text-[var(--text-muted)]">
              Mọi yêu cầu liên quan đến bảo vệ dữ liệu cá nhân có thể gửi tới{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-mono font-medium text-[var(--accent-primary)] hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </section>
        </article>
      </div>
    </PublicShellServer>
  );
}
