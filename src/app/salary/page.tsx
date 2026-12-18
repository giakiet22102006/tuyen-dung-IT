import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, Scale, ShieldCheck } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { buttonVariants } from "@/components/ui/button";
import { SalaryCalculatorClient } from "@/features/salary/components/salary-calculator-client";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("salaryPage.metaTitle"),
  description: t("salaryPage.metaDescription"),
  alternates: {
    canonical: `${APP_URL_DEFAULT}/salary`,
  },
  openGraph: {
    title: t("salaryPage.metaTitle"),
    description: t("salaryPage.metaDescription"),
    url: `${APP_URL_DEFAULT}/salary`,
    siteName: "VN.ITJobs",
    type: "website",
    locale: "vi_VN",
  },
};

export default function SalaryCalculatorPage() {
  return (
    <PublicShellServer heroTone="dark">
      {/* Compact Deep Carbon-Slate Hero Header */}
      <section className="vn-stage relative isolate overflow-hidden bg-[var(--stage-bg)] text-[var(--stage-text)]">
        <div aria-hidden="true" className="vn-arch-grid pointer-events-none absolute inset-0 -z-10" />
        <div
          aria-hidden="true"
          className="vn-focus-light pointer-events-none absolute left-1/2 top-[-160px] -z-10 h-[520px] w-[min(1040px,140vw)] -translate-x-1/2"
        />
        <div className="mx-auto w-full max-w-[1120px] space-y-3.5 px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stage-border)] bg-[var(--stage-surface)] px-3 py-1 text-xs font-medium text-[var(--accent-signal-bright)]">
              <Calculator className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Luật Thuế TNCN 2026</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stage-border)] bg-[var(--stage-surface)] px-3 py-1 text-xs font-medium text-[var(--accent-sky-bright)]">
              <Scale className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Luật 109/2025/QH15 · NĐ 161/2026</span>
            </span>
          </div>

          <h1 className="font-display text-[30px] font-bold leading-[1.12] tracking-[-0.03em] text-[var(--stage-text)] sm:text-[40px]">
            {t("salaryPage.title")}
          </h1>

          <p className="max-w-[68ch] text-[15px] leading-relaxed text-[var(--stage-text-muted)] sm:text-base">
            {t("salaryPage.subtitle")}
          </p>
        </div>
      </section>

      <div className="bg-[var(--bg-canvas)] py-8 sm:py-10">
        <div className="mx-auto max-w-[1120px] space-y-8 px-4 sm:px-6 lg:px-8">
          <SalaryCalculatorClient />

          <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-crisp)]">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="max-w-[68ch] space-y-1">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>So sánh mức lương Gross/Net thực tế trên VN.ITJobs</span>
                </div>
                <p className="text-sm text-[var(--text-secondary)]">
                  Mọi tin tuyển dụng công khai lương trên VN.ITJobs đều được chuẩn hóa về tương đương
                  VND Gross theo cùng công thức 2026 để lọc công bằng giữa VND/USD và Gross/Net.
                </p>
              </div>
              <Link
                href="/search"
                className={buttonVariants({ variant: "default", size: "default" })}
              >
                <span>Tìm việc làm IT ngay</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </PublicShellServer>
  );
}
