import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ArrowRight, Briefcase, Building2, Globe } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("blog.title"),
  description: t("blog.subtitle"),
  alternates: {
    canonical: `${APP_URL_DEFAULT}/blog`,
  },
};

const FEATURED_TOPICS = [
  {
    title: "Tìm việc làm IT minh bạch mức lương",
    description:
      "Lọc theo kỹ năng, cấp bậc, hình thức làm việc và quy đổi mức lương Gross/Net chuẩn luật thuế 2026.",
    href: "/search",
    cta: "Khám phá việc làm",
    icon: Briefcase,
    iconBoxClass: "border border-[var(--accent-primary)]/20 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]",
  },
  {
    title: "Danh bạ công ty công nghệ & SLA 90 ngày",
    description:
      "Tra cứu doanh nghiệp đã xác minh tên miền cùng tỷ lệ phản hồi CV và thời gian phản hồi trung vị.",
    href: "/companies",
    cta: "Xem danh bạ công ty",
    icon: Building2,
    iconBoxClass: "border border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]",
  },
  {
    title: "Tổng hợp vị trí IT Remote tại Việt Nam",
    description:
      "Các cơ hội làm việc từ xa dành cho kỹ sư phần mềm Việt Nam với thông tin tuyển dụng rõ ràng.",
    href: "/viec-lam-it/remote",
    cta: "Xem việc Remote",
    icon: Globe,
    iconBoxClass: "border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]",
  },
] as const;

export default function BlogLandingPage() {
  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[920px] py-4">
        <Badge variant="sky" className="mb-4">
          <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Phase 1 Free Beta</span>
        </Badge>

        <h1 className="font-display text-[30px] font-bold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[38px]">
          {t("blog.title")}
        </h1>

        <p className="mt-3 max-w-[68ch] text-base text-[var(--text-secondary)]">
          {t("blog.subtitle")}
        </p>

        <Card className="mt-6 shadow-[var(--shadow-crisp)]">
          <CardContent className="p-6">
            <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--text-secondary)]">
              {t("blog.phaseOneNotice")}
            </p>
            <div className="mt-4">
              <Link href="/search" className={buttonVariants({ variant: "default", size: "default" })}>
                <span>{t("blog.backToJobs")}</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>

        <section className="mt-10">
          <h2 className="mb-4 font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {t("blog.featuredTopicsTitle")}
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            {FEATURED_TOPICS.map(({ title, description, href, cta, icon: Icon, iconBoxClass }) => (
              <Card
                key={href}
                className="flex flex-col justify-between shadow-[var(--shadow-crisp)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
              >
                <CardHeader>
                  <div className={`mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg ${iconBoxClass}`}>
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">{title}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <p className="text-sm text-[var(--text-secondary)]">{description}</p>
                  <Link
                    href={href}
                    className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    <span>{cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </PublicShellServer>
  );
}
