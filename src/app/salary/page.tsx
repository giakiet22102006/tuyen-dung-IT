import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, Scale, ShieldCheck } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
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
    <PublicShellServer>
      <div className="mx-auto max-w-[1120px] space-y-8 py-4">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">
              <Calculator className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Luật Thuế TNCN 2026</span>
            </Badge>
            <Badge variant="success">
              <Scale className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Luật 109/2025/QH15 · NĐ 161/2026</span>
            </Badge>
          </div>

          <h1 className="text-3xl font-bold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
            {t("salaryPage.title")}
          </h1>

          <p className="max-w-[68ch] text-base leading-relaxed text-[var(--text-secondary)]">
            {t("salaryPage.subtitle")}
          </p>
        </header>

        <SalaryCalculatorClient />

        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="max-w-[68ch] space-y-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--status-success)]" strokeWidth={1.75} aria-hidden="true" />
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
    </PublicShellServer>
  );
}
