import Link from "next/link";
import {
  ShieldCheck,
  MapPin,
  Clock,
  Bookmark,
  ArrowRight,
  Building2,
  CheckCircle2,
} from "lucide-react";
import { PublicShell } from "@/components/layouts/public-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";

const TRANSPARENCY_METRICS = [
  {
    label: "Verified Domain",
    value: "100%",
    detail: "Công ty xác thực tên miền doanh nghiệp trước khi đăng tin công khai.",
  },
  {
    label: "Lương Gross / Net 2026",
    value: "35–55tr",
    detail: "Công khai khoảng lương rõ ràng và quy đổi trực tiếp theo biểu thuế 2026.",
  },
  {
    label: "Phản hồi 90 ngày",
    value: "92% · ~18h",
    detail: "Đo lường tỷ lệ phản hồi thật từ dữ liệu ứng tuyển trong 90 ngày gần nhất.",
  },
] as const;

const PREVIEW_SKILLS = ["TypeScript", "Next.js", "PostgreSQL", "Docker"] as const;

export default function HomePage() {
  return (
    <PublicShell>
      <section className="mx-auto max-w-[860px] py-6 sm:py-10">
        <Badge variant="success" className="mb-4">
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {t("common.freeBeta")}
        </Badge>

        <h1 className="text-4xl font-bold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[44px]">
          Tuyển dụng IT minh bạch, công khai mức lương và tốc độ phản hồi thật.
        </h1>

        <p className="mt-4 max-w-[68ch] text-[15px] leading-[1.6] text-[var(--text-secondary)] sm:text-base">
          {t("common.tagline")}. Quét nhanh doanh nghiệp đã xác minh tên miền, mức lương Gross/Net
          2026, 4 kỹ năng bắt buộc và chỉ số SLA phản hồi 90 ngày trong dưới 3 giây.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href="/auth/sign-up" className={buttonVariants({ variant: "default", size: "lg" })}>
            <span>{t("common.signUp")}</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link href="/auth/sign-in" className={buttonVariants({ variant: "outline", size: "lg" })}>
            {t("common.signIn")}
          </Link>
          <Link href="/workspace" className={buttonVariants({ variant: "ghost", size: "lg" })}>
            <Building2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("nav.workspace")}</span>
          </Link>
        </div>
      </section>

      <section aria-label="Chỉ số minh bạch" className="mx-auto mt-4 grid max-w-[860px] gap-4 sm:grid-cols-3">
        {TRANSPARENCY_METRICS.map((metric) => (
          <Card key={metric.label}>
            <CardContent className="p-5">
              <p className="text-xs font-medium tracking-[0.01em] text-[var(--text-muted)]">
                {metric.label}
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
                {metric.value}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                {metric.detail}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-label="Mẫu thẻ tin tuyển dụng tín hiệu cao" className="mx-auto mt-10 max-w-[860px]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Thẻ tin tuyển dụng tín hiệu cao (Preview M1)
          </h2>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            3 vùng · Quét &lt; 3s
          </span>
        </div>

        <article className="flex flex-col gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 transition-colors duration-150 hover:border-[var(--border-strong)] hover:shadow-[0_1px_2px_rgba(15,23,42,0.05)] sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <div
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-subtle)] font-mono text-sm font-semibold text-[var(--text-primary)]"
            >
              TV
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold leading-snug tracking-[-0.01em] text-[var(--text-primary)]">
                  Senior Fullstack Engineer (Next.js / PostgreSQL)
                </h3>
                <Badge variant="success">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Verified Domain
                </Badge>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">TechViet Labs</span>
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                  <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  TP. Hồ Chí Minh · Hybrid
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--status-success-text)]">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Phản hồi 94% · ~14h
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {PREVIEW_SKILLS.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    {skill}
                  </span>
                ))}
                <span className="rounded-md border border-[var(--border-default)] px-2 py-1 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  +2
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-row items-center justify-between gap-3 border-t border-[var(--border-default)] pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
            <div className="sm:text-right">
              <p className="font-mono text-base font-semibold tabular-nums text-[var(--status-success-text)]">
                40–60 triệu
              </p>
              <p className="text-xs text-[var(--text-muted)]">Gross / tháng</p>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="success" className="font-mono tabular-nums">
                88% khớp CV
              </Badge>
              <span
                aria-hidden="true"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-muted)]"
              >
                <Bookmark className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </div>
          </div>
        </article>
      </section>
    </PublicShell>
  );
}
