import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Briefcase, Building2, Clock, Globe } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BLOG_ARTICLES } from "@/features/blog/articles";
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

const QUICK_TOOLS = [
  {
    title: "Tìm việc làm IT minh bạch mức lương",
    description:
      "Lọc theo kỹ năng, cấp bậc, hình thức làm việc và quy đổi mức lương Gross/Net chuẩn luật thuế 2026.",
    href: "/search",
    cta: "Khám phá việc làm",
    icon: Briefcase,
    iconBoxClass:
      "border border-[var(--accent-primary)]/20 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]",
  },
  {
    title: "Danh bạ công ty công nghệ & SLA 90 ngày",
    description:
      "Tra cứu doanh nghiệp đã xác minh tên miền cùng tỷ lệ phản hồi CV và thời gian phản hồi trung vị.",
    href: "/companies",
    cta: "Xem danh bạ công ty",
    icon: Building2,
    iconBoxClass:
      "border border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]",
  },
  {
    title: "Tổng hợp vị trí IT Remote tại Việt Nam",
    description:
      "Các cơ hội làm việc từ xa dành cho kỹ sư phần mềm Việt Nam với thông tin tuyển dụng rõ ràng.",
    href: "/viec-lam-it/remote",
    cta: "Xem việc Remote",
    icon: Globe,
    iconBoxClass:
      "border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]",
  },
] as const;

export default function BlogLandingPage() {
  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[960px] space-y-10 py-4">
        <header className="space-y-3">
          <Badge variant="sky">
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Cẩm nang nghề nghiệp IT 2026</span>
          </Badge>

          <h1 className="font-display text-[30px] font-bold leading-[1.15] tracking-[-0.01em] text-[var(--text-primary)] sm:text-[38px]">
            {t("blog.title")}
          </h1>

          <p className="max-w-[68ch] text-base leading-relaxed text-[var(--text-secondary)]">
            {t("blog.subtitle")}
          </p>
        </header>

        <section aria-label="Bài viết cẩm nang IT" className="grid gap-5 md:grid-cols-3">
          {BLOG_ARTICLES.map((article) => (
            <Card
              key={article.slug}
              className="flex flex-col justify-between shadow-[var(--shadow-crisp)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
            >
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={article.badgeVariant}>{article.category}</Badge>
                  <span className="inline-flex items-center gap-1 text-xs tabular-nums text-[var(--text-muted)]">
                    <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{article.readingMinutes} phút đọc</span>
                  </span>
                </div>
                <CardTitle className="font-display text-lg leading-snug">
                  <Link
                    href={`/blog/${article.slug}`}
                    className="transition-colors hover:text-[var(--accent-primary)]"
                  >
                    {article.title}
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-4">
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {article.summary}
                </p>
                <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs">
                  <span className="tabular-nums text-[var(--text-muted)]">
                    Cập nhật {article.updatedAt}
                  </span>
                  <Link
                    href={`/blog/${article.slug}`}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    <span>Đọc bài viết</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="border-t border-[var(--border-default)] pt-8">
          <h2 className="mb-4 font-display text-xl font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            {t("blog.featuredTopicsTitle")}
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            {QUICK_TOOLS.map(({ title, description, href, cta, icon: Icon, iconBoxClass }) => (
              <Card
                key={href}
                className="flex flex-col justify-between shadow-[var(--shadow-crisp)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
              >
                <CardHeader>
                  <div
                    className={`mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg ${iconBoxClass}`}
                  >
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
