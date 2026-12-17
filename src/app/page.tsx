import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Building2,
  Calculator,
  ChevronDown,
  Clock,
  Columns3,
  FileText,
  Globe,
  MapPin,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { HeroProductStage } from "@/components/home/hero-product-stage";
import { HomeMarqueeBand, type MarqueeSkillLink } from "@/components/home/home-marquee-band";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { JobCard } from "@/components/jobs/job-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  getHomepageStats,
  listSkillsWithActiveCounts,
  searchPublicJobs,
} from "@/features/jobs/queries";
import { listVerifiedCompanies } from "@/features/companies/queries";
import { VN_LOCATIONS, formatCityLabel } from "@/lib/locations";
import { APP_URL_DEFAULT, FREE_ACTIVE_JOB_LIMIT } from "@/lib/constants";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("seo.homeTitle"),
  description: t("seo.homeDescription"),
  alternates: {
    canonical: APP_URL_DEFAULT,
  },
  openGraph: {
    title: t("seo.homeTitle"),
    description: t("seo.homeDescription"),
    siteName: t("common.brand"),
    locale: "vi_VN",
    type: "website",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: t("seo.homeTitle"),
    description: t("seo.homeDescription"),
  },
};

// Fallback stack for a freshly launched DB: links into full-text search so
// they never 404 even before SEO skill pages have active jobs.
const FALLBACK_STACK = [
  "TypeScript",
  "Next.js",
  "Go",
  "Rust",
  "Kubernetes",
  "PostgreSQL",
  "Python AI",
  "React Native",
  "DevOps",
  "Java Spring",
  "Flutter",
  "Data Engineering",
];

const QUICK_CHIPS = [
  { href: "/viec-lam-it/remote", label: "Remote", icon: Globe },
  { href: "/viec-lam-it/tai-ho-chi-minh", label: "TP.HCM", icon: MapPin },
  { href: "/viec-lam-it/tai-ha-noi", label: "Hà Nội", icon: MapPin },
];

function formatNumberTrimmed(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-[60ch]">
        <h2 className="font-display text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[32px]">
          {title}
        </h2>
        {description ? (
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-secondary)]">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export default async function HomePage() {
  const [stats, featuredJobsResult, allSkills, verifiedCompaniesResult] = await Promise.all([
    getHomepageStats(),
    searchPublicJobs({ page: 1, pageSize: 6, sort: "newest" }),
    listSkillsWithActiveCounts(),
    listVerifiedCompanies({ page: 1, pageSize: 4 }),
  ]);

  const popularSkills = allSkills
    .filter((skill) => skill.activeJobsCount > 0 || skill.isFeaturedSeo)
    .slice(0, 10);

  // Marquee row 1: real SEO skill pages first, topped up with search links.
  const marqueeSkills: MarqueeSkillLink[] = popularSkills.map((skill) => ({
    label: skill.name,
    href: `/viec-lam-it/${skill.canonicalSlug}`,
  }));
  const seenLabels = new Set(marqueeSkills.map((skill) => skill.label.toLowerCase()));
  for (const label of FALLBACK_STACK) {
    if (marqueeSkills.length >= 14) {
      break;
    }
    if (!seenLabels.has(label.toLowerCase())) {
      seenLabels.add(label.toLowerCase());
      marqueeSkills.push({ label, href: `/search?q=${encodeURIComponent(label)}` });
    }
  }

  const hasLiveJobs = stats.activeJobsCount > 0;
  const slaDisplay =
    stats.avgResponseRate !== null && stats.medianResponseHours !== null
      ? `${formatNumberTrimmed(stats.avgResponseRate)}% · ~${formatNumberTrimmed(stats.medianResponseHours)}h`
      : "Đang thu thập";

  return (
    <PublicShellServer heroTone="dark">
      {/* ------------------------------------------------------------ */}
      {/* Obsidian stage: hero + interactive product preview + marquee */}
      {/* ------------------------------------------------------------ */}
      <div className="vn-stage relative isolate overflow-hidden bg-[var(--stage-bg)] text-[var(--stage-text)]">
        <div aria-hidden="true" className="vn-arch-grid pointer-events-none absolute inset-0 -z-10" />
        <div
          aria-hidden="true"
          className="vn-focus-light pointer-events-none absolute left-1/2 top-[-160px] -z-10 h-[640px] w-[min(1100px,150vw)] -translate-x-1/2"
        />

        <section className="mx-auto w-full max-w-[1200px] px-4 pb-12 pt-16 text-center sm:px-6 sm:pt-24 lg:px-8">
          <h1 className="mx-auto max-w-[20ch] font-display text-[clamp(2.5rem,5.2vw,4.25rem)] font-bold leading-[1.06] tracking-[-0.035em] text-[var(--stage-text)]">
            {t("home.heroTitle")}
          </h1>
          <p className="mx-auto mt-5 max-w-[56ch] text-base leading-relaxed text-[var(--stage-text-muted)] sm:text-lg">
            {t("home.heroSubtitle")}
          </p>

          <form
            action="/search"
            method="get"
            role="search"
            className="mx-auto mt-9 flex max-w-[780px] flex-col gap-1.5 rounded-xl border border-[var(--stage-border)] bg-[var(--stage-surface)] p-1.5 text-left shadow-[0_24px_60px_-32px_rgba(0,0,0,0.9)] sm:flex-row sm:items-center"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--stage-text-muted)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                placeholder={t("jobs.searchPlaceholder")}
                aria-label={t("jobs.searchTitle")}
                className="h-12 w-full rounded-lg bg-transparent pl-10 pr-3 text-[15px] text-[var(--stage-text)] placeholder:text-[var(--stage-text-muted)] transition-colors duration-150 hover:bg-white/[0.03]"
              />
            </div>

            <div className="relative sm:w-56">
              <MapPin
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--stage-text-muted)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <select
                name="city"
                aria-label={t("jobs.cityLabel")}
                defaultValue=""
                className="h-12 w-full cursor-pointer appearance-none rounded-lg border-t border-[var(--stage-border)] bg-transparent pl-10 pr-9 text-sm text-[var(--stage-text)] transition-colors duration-150 hover:bg-white/[0.03] sm:border-l sm:border-t-0 sm:rounded-l-none [&>option]:bg-[var(--stage-surface)] [&>option]:text-[var(--stage-text)]"
              >
                <option value="">{t("jobs.allCities")}</option>
                {VN_LOCATIONS.map((loc) => (
                  <option key={loc.slug} value={loc.slug}>
                    {loc.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--stage-text-muted)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>

            <button type="submit" className={cn(buttonVariants({ size: "lg" }), "h-12 px-6")}>
              <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("jobs.searchButton")}</span>
            </button>
          </form>

          <nav aria-label="Khám phá nhanh" className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {QUICK_CHIPS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--stage-border)] bg-white/[0.02] px-3.5 text-sm font-medium text-[var(--stage-text-muted)] transition-colors duration-150 hover:border-[var(--stage-border-strong)] hover:text-[var(--stage-text)]"
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        </section>

        <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 sm:px-6 lg:px-8">
          <HeroProductStage />
        </div>

        <div className="border-t border-white/[0.06] py-8">
          <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <HomeMarqueeBand skills={marqueeSkills} />
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* Architectural Zinc reading zone                               */}
      {/* ------------------------------------------------------------ */}
      <div className="bg-[var(--bg-canvas)]">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-16 px-4 py-16 sm:px-6 lg:px-8">
          {hasLiveJobs ? (
            <>
              <section
                aria-label="Chỉ số minh bạch"
                className="vn-reveal grid divide-y divide-[var(--border-default)] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-crisp)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
              >
                <div className="flex items-baseline gap-2 px-5 py-4">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {stats.activeJobsCount}
                  </span>
                  <span className="text-sm text-[var(--text-secondary)]">vị trí IT đang tuyển</span>
                </div>
                <div className="flex items-baseline gap-2 px-5 py-4">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {stats.verifiedOrgsCount}
                  </span>
                  <span className="text-sm text-[var(--text-secondary)]">doanh nghiệp đã xác thực</span>
                </div>
                <div className="flex items-baseline gap-2 px-5 py-4">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--status-success-text)]">
                    {slaDisplay}
                  </span>
                  <span className="text-sm text-[var(--text-secondary)]">phản hồi 90 ngày</span>
                </div>
              </section>

              <section aria-label="Việc làm IT nổi bật" className="vn-reveal">
                <SectionHeading
                  title="Việc làm IT mới nhất"
                  description="Công khai mức lương, kỹ năng bắt buộc và tốc độ phản hồi CV 90 ngày."
                  action={
                    <Link href="/search" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      <span>Xem tất cả</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  }
                />
                <div className="flex flex-col gap-3">
                  {featuredJobsResult.items.map((job) => (
                    <JobCard key={job.id} job={job} />
                  ))}
                </div>
              </section>
            </>
          ) : (
            <section aria-label="Bắt đầu cùng VN.ITJobs" className="vn-reveal">
              <SectionHeading
                title="Nền tảng vừa mở, chọn con đường của bạn"
                description="Ứng viên chuẩn bị hồ sơ trước, doanh nghiệp mở Workspace tuyển dụng miễn phí trong giai đoạn Beta."
              />
              <div className="grid gap-4 md:grid-cols-2">
                <article className="flex flex-col gap-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-raised)] sm:p-7">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                    <UserRound className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Dành cho ứng viên
                    </h3>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                      Tạo hồ sơ một lần, nhận thông báo khi có việc khớp kỹ năng và lương bạn muốn.
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2.5 text-[15px] text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2.5">
                      <FileText className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                      Kho CV bảo mật, ứng tuyển 1 chạm
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Bell className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                      Job Alert theo kỹ năng và thành phố
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Calculator className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                      <Link href="/salary" className="underline-offset-4 hover:text-[var(--accent-primary)] hover:underline">
                        Tính lương Gross/Net 2026
                      </Link>
                    </li>
                  </ul>
                  <Link
                    href="/auth/sign-up?next=%2Fcandidate"
                    className={cn(buttonVariants({ size: "lg" }), "mt-auto self-start")}
                  >
                    Tạo hồ sơ ứng viên
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </article>

                <article className="flex flex-col gap-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-raised)] sm:p-7">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--action-mono)] text-white">
                    <Columns3 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                      Dành cho nhà tuyển dụng
                    </h3>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                      Đăng tin minh bạch và duyệt hồ sơ trên Mini-ATS 3 cột ngay trong trình duyệt.
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2.5 text-[15px] text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2.5">
                      <ShieldCheck className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.75} aria-hidden="true" />
                      Huy hiệu xác minh tên miền doanh nghiệp
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Clock className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.75} aria-hidden="true" />
                      Lịch phỏng vấn tự chọn, Scorecard ẩn danh
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Building2 className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        <span className="font-mono tabular-nums">{FREE_ACTIVE_JOB_LIMIT}</span> tin đang mở miễn phí
                      </span>
                    </li>
                  </ul>
                  <Link
                    href="/auth/sign-up?next=%2Fworkspace"
                    className={cn(buttonVariants({ variant: "mono", size: "lg" }), "mt-auto self-start")}
                  >
                    Tạo Workspace ATS miễn phí
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </article>
              </div>
            </section>
          )}

          {popularSkills.length > 0 ? (
            <section aria-label="Kỹ năng IT phổ biến" className="vn-reveal">
              <SectionHeading
                title="Tìm việc theo kỹ năng phổ biến"
                action={
                  <Link href="/search" className="text-sm font-semibold text-[var(--accent-primary)] hover:underline">
                    Mở bộ lọc đầy đủ
                  </Link>
                }
              />
              <div className="flex flex-wrap gap-2">
                {popularSkills.map((skill) => (
                  <Link
                    key={skill.id}
                    href={`/viec-lam-it/${skill.canonicalSlug}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] shadow-[0_1px_2px_rgba(9,9,11,0.04)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                  >
                    <span>{skill.name}</span>
                    <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      {skill.activeJobsCount}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          {verifiedCompaniesResult.items.length > 0 ? (
            <section aria-label="Doanh nghiệp công nghệ tiêu biểu" className="vn-reveal">
              <SectionHeading
                title="Doanh nghiệp công nghệ đã xác thực"
                description={t("companies.subtitle")}
                action={
                  <Link href="/companies" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Building2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Danh bạ công ty</span>
                  </Link>
                }
              />
              <div className="grid gap-4 sm:grid-cols-2">
                {verifiedCompaniesResult.items.map((company) => {
                  const trust = company.trustMetrics;
                  const qualified =
                    Boolean(trust?.sampleQualified) &&
                    trust?.responseRate90d !== null &&
                    trust?.medianResponseHours90d !== null;

                  return (
                    <Link
                      key={company.id}
                      href={`/companies/${company.slug}`}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(9,9,11,0.04)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
                            {company.name}
                          </h3>
                          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
                            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              {company.citySlug ? formatCityLabel(company.citySlug) : "Việt Nam"}
                              {company.companyModel
                                ? ` · ${t(`companies.models.${company.companyModel}`)}`
                                : ""}
                            </span>
                          </p>
                        </div>

                        {company.hasVerifiedDomain ? (
                          <Badge variant="success" className="shrink-0">
                            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Verified
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-[13px]">
                        <span className="font-mono font-medium tabular-nums text-[var(--accent-primary)]">
                          {t("companies.openJobsCount", { count: company.activeJobsCount })}
                        </span>
                        {qualified ? (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--status-success-text)]">
                            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              {formatNumberTrimmed(trust!.responseRate90d!)}% · ~
                              {formatNumberTrimmed(trust!.medianResponseHours90d!)}h
                            </span>
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">Đang thu thập SLA</span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* Obsidian bottom CTA band                                      */}
      {/* ------------------------------------------------------------ */}
      <section className="vn-stage relative isolate overflow-hidden bg-[var(--stage-bg)] text-[var(--stage-text)]">
        <div aria-hidden="true" className="vn-arch-grid pointer-events-none absolute inset-0 -z-10 opacity-70" />
        <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center gap-6 px-4 py-20 text-center sm:px-6 lg:px-8">
          <h2 className="max-w-[24ch] font-display text-[30px] font-semibold leading-[1.12] tracking-[-0.03em] sm:text-[38px]">
            {t("home.ctaTitle")}
          </h2>
          <p className="max-w-[52ch] text-base text-[var(--stage-text-muted)]">{t("home.ctaSubtitle")}</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/auth/sign-up" className={cn(buttonVariants({ size: "lg" }), "px-6")}>
              Tạo tài khoản miễn phí
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
            <Link
              href="/search"
              className="text-sm font-semibold text-[var(--stage-text-muted)] underline-offset-4 transition-colors duration-150 hover:text-[var(--stage-text)] hover:underline"
            >
              Xem việc làm đang tuyển
            </Link>
          </div>
        </div>
      </section>
    </PublicShellServer>
  );
}
