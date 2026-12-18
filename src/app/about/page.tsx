import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Calculator,
  Clock,
  FileCheck2,
  Layers,
  ShieldCheck,
  Users,
} from "lucide-react";
import { CopilotCompassMark } from "@/components/icons/craft-icons";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  APP_DOMAIN,
  APP_URL_DEFAULT,
  FREE_ACTIVE_JOB_LIMIT,
  FREE_MONTHLY_PUBLISH_CAP,
  TRUST_METRICS_MIN_SAMPLE,
  TRUST_METRICS_RESPONSE_SLA_DAYS,
  TRUST_METRICS_WINDOW_DAYS,
} from "@/lib/constants";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("staticPages.aboutTitle")} | VN.ITJobs`,
  description: t("staticPages.aboutSubtitle"),
  alternates: {
    canonical: `${APP_URL_DEFAULT}/about`,
  },
  openGraph: {
    title: `${t("staticPages.aboutTitle")} | VN.ITJobs`,
    description: t("staticPages.aboutSubtitle"),
    url: `${APP_URL_DEFAULT}/about`,
    siteName: "VN.ITJobs",
    type: "website",
    locale: "vi_VN",
  },
};

const FOUR_PILLARS = [
  {
    icon: Briefcase,
    iconBoxClass: "border border-[var(--accent-primary)]/20 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]",
    title: "1. Tìm việc IT minh bạch & SEO chuẩn kỹ thuật",
    description:
      "Lọc sâu theo Tech Stack (Must-have / Nice-to-have), hình thức Remote/Hybrid/Onsite, quy đổi công bằng mức lương Gross/Net VND & USD chuẩn Luật Thuế TNCN 2026.",
  },
  {
    icon: FileCheck2,
    iconBoxClass: "border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]",
    title: "2. Candidate Smart Profile, Multi-CV Vault & Privacy",
    description:
      "Lưu tối đa 5 bản CV PDF, xem điểm khớp JD–CV kèm 3 gợi ý chỉnh sửa trước khi nộp, 1-Click Apply, ẩn khỏi công ty hiện tại và chỉ lộ thông tin liên hệ khi bấm Đồng ý trên Talent Pool.",
  },
  {
    icon: Layers,
    iconBoxClass: "border border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]",
    title: "3. Mini-ATS 3 cấp, Self-Scheduling & Blind Scorecard",
    description:
      "Phân quyền chặt chẽ giữa Company Admin, HR Recruiter và Hiring Manager. Đặt lịch phỏng vấn tự chọn hỗ trợ Panel Interview chống trùng lịch, Scorecard khóa mù chống thiên kiến và Chat 1-1 Realtime.",
  },
  {
    icon: CopilotCompassMark,
    isCraftIcon: true,
    iconBoxClass: "border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]",
    title: "4. Light Trust Verification, Anti-Spam & AI khóa phạm vi",
    description:
      "Xác thực tên miền email doanh nghiệp (Verified Domain), kiểm duyệt thủ công trước khi lên sóng, hạn mức đăng tin miễn phí chống spam và bộ công cụ AI Gemini ẩn danh PII.",
  },
] as const;

export default function AboutPage() {
  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[920px] space-y-10 py-4">
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Phase 1 · 100% Free Beta Cộng Đồng</span>
            </Badge>
            <Badge variant="sky">
              <span className="font-mono">{APP_DOMAIN}</span>
            </Badge>
          </div>

          <h1 className="font-display text-[30px] font-bold leading-[1.15] tracking-[-0.01em] text-[var(--text-primary)] sm:text-[38px]">
            {t("staticPages.aboutTitle")}
          </h1>

          <p className="max-w-[68ch] text-base leading-relaxed text-[var(--text-secondary)]">
            {t("staticPages.aboutSubtitle")}
          </p>
        </header>

        {/* Phase 1 Free Beta Commitment */}
        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-crisp)]">
          <h2 className="font-display text-2xl font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            Vì sao VN.ITJobs v2 miễn phí 100% ở Phase 1?
          </h2>
          <div className="mt-3 max-w-[68ch] space-y-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            <p>
              Thị trường tuyển dụng IT Việt Nam thường rơi vào hai cực đoan: ứng viên nộp CV vào
              &ldquo;hố đen&rdquo; không nhận phản hồi, còn đội ngũ kỹ thuật và HR tại các startup
              hoặc công ty vừa phải trả chi phí cao chỉ để đăng tin và quản lý quy trình phỏng vấn.
            </p>
            <p>
              Ở giai đoạn <strong>Phase 1 Free Beta</strong>, VN.ITJobs v2 mở miễn phí toàn bộ tính
              năng tìm việc, lưu trữ Multi-CV Vault, Mini-ATS 3 cấp và đặt lịch phỏng vấn. Để giữ
              nền tảng sạch spam mà không cần thu phí, mỗi doanh nghiệp đã xác minh được cấp hạn mức
              công bằng:{" "}
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {FREE_ACTIVE_JOB_LIMIT}
              </span>{" "}
              tin đang hiển thị cùng lúc và{" "}
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {FREE_MONTHLY_PUBLISH_CAP}
              </span>{" "}
              lượt đăng mới mỗi 30 ngày.
            </p>
          </div>
        </section>

        {/* 4 Pillars */}
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            4 trụ cột cốt lõi của VN.ITJobs v2
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            {FOUR_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card key={pillar.title} className="shadow-[var(--shadow-crisp)]">
                  <CardHeader>
                    <div className={`mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg ${pillar.iconBoxClass}`}>
                      {"isCraftIcon" in pillar && pillar.isCraftIcon ? (
                        <Icon className="h-5 w-5" />
                      ) : (
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </div>
                    <CardTitle className="text-base">{pillar.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                      {pillar.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* 90-day SLA Transparency */}
        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-crisp)]">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-[var(--accent-coral)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Minh bạch chỉ số phản hồi CV (SLA {TRUST_METRICS_WINDOW_DAYS} ngày)
            </h2>
          </div>

          <div className="mt-3 max-w-[68ch] space-y-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            <p>
              Mỗi trang doanh nghiệp và thẻ tin tuyển dụng công khai hai chỉ số được hệ thống tính
              toán tự động hằng ngày từ dữ liệu ứng tuyển thực tế trong{" "}
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {TRUST_METRICS_WINDOW_DAYS} ngày
              </span>{" "}
              gần nhất:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm">
              <li>
                <strong>Tỷ lệ phản hồi trong {TRUST_METRICS_RESPONSE_SLA_DAYS} ngày:</strong> phần
                trăm hồ sơ được HR/Hiring Manager chuyển vòng, mời phỏng vấn, nhắn tin hoặc từ chối
                rõ ràng trong vòng {TRUST_METRICS_RESPONSE_SLA_DAYS} ngày kể từ lúc nộp.
              </li>
              <li>
                <strong>Thời gian phản hồi trung vị (Median Hours):</strong> giúp ứng viên ước lượng
                tốc độ xử lý thực tế mà không bị nhiễu bởi các hồ sơ ngoại lệ.
              </li>
              <li>
                <strong>Ngưỡng mẫu tối thiểu công bằng:</strong> chỉ số chỉ hiển thị công khai khi
                doanh nghiệp có tối thiểu{" "}
                <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {TRUST_METRICS_MIN_SAMPLE}
                </span>{" "}
                đơn ứng tuyển trong cửa sổ {TRUST_METRICS_WINDOW_DAYS} ngày.
              </li>
            </ul>
          </div>
        </section>

        {/* Quick Actions */}
        <section className="flex flex-wrap items-center gap-3">
          <Link href="/search" className={buttonVariants({ variant: "default" })}>
            <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Khám phá việc làm IT</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link href="/salary" className={buttonVariants({ variant: "outline" })}>
            <Calculator className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Tính lương Gross ↔ Net 2026</span>
          </Link>
          <Link href="/contact" className={buttonVariants({ variant: "ghost" })}>
            <span>Liên hệ &amp; Góp ý</span>
          </Link>
        </section>
      </div>
    </PublicShellServer>
  );
}
