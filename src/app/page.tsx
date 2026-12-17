import type { Metadata } from "next";
import Link from "next/link";
import {
  Search,
  ArrowRight,
  Building2,
  CheckCircle2,
  ShieldCheck,
  MapPin,
  Clock,
  Globe,
  Briefcase,
} from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { JobCard } from "@/components/jobs/job-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import {
  getHomepageStats,
  listSkillsWithActiveCounts,
  searchPublicJobs,
} from "@/features/jobs/queries";
import { listVerifiedCompanies } from "@/features/companies/queries";
import { VN_LOCATIONS, formatCityLabel } from "@/lib/locations";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { t } from "@/lib/i18n";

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

function formatNumberTrimmed(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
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

  const slaDisplay =
    stats.avgResponseRate !== null && stats.medianResponseHours !== null
      ? `${formatNumberTrimmed(stats.avgResponseRate)}% · ~${formatNumberTrimmed(stats.medianResponseHours)}h`
      : "Đang thu thập";

  return (
    <PublicShellServer>
      {/* Hero + Quick Search */}
      <section className="mx-auto max-w-[920px] py-4 sm:py-8">
        <Badge variant="success" className="mb-4">
          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {t("common.freeBeta")}
        </Badge>

        <h1 className="text-4xl font-bold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[44px]">
          Tuyển dụng IT minh bạch, công khai mức lương và tốc độ phản hồi thật.
        </h1>

        <p className="mt-4 max-w-[68ch] text-[15px] leading-[1.6] text-[var(--text-secondary)] sm:text-base">
          {t("common.tagline")}. Quét nhanh doanh nghiệp đã xác minh tên miền, mức lương Gross/Net
          2026, kỹ năng bắt buộc và chỉ số SLA phản hồi 90 ngày trong dưới 3 giây.
        </p>

        <form
          action="/search"
          method="get"
          className="mt-6 flex flex-col gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              placeholder={t("jobs.searchPlaceholder")}
              aria-label={t("jobs.searchTitle")}
              className="h-11 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/20"
            />
          </div>

          <select
            name="city"
            aria-label={t("jobs.cityLabel")}
            defaultValue=""
            className="h-11 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus-visible:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/20 sm:w-48"
          >
            <option value="">{t("jobs.allCities")}</option>
            {VN_LOCATIONS.map((loc) => (
              <option key={loc.slug} value={loc.slug}>
                {loc.name}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className={buttonVariants({ variant: "default", size: "lg" })}
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("jobs.searchButton")}</span>
          </button>
        </form>

        {/* Quick SEO shortcuts */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-[var(--text-muted)]">Khám phá nhanh:</span>
          <Link
            href="/viec-lam-it/remote"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <Globe className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Việc làm Remote</span>
          </Link>
          <Link
            href="/viec-lam-it/tai-ho-chi-minh"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>TP. Hồ Chí Minh</span>
          </Link>
          <Link
            href="/viec-lam-it/tai-ha-noi"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Hà Nội</span>
          </Link>
        </div>
      </section>

      {/* Live Platform Metrics */}
      <section aria-label="Chỉ số minh bạch" className="mx-auto mt-2 grid max-w-[920px] gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium tracking-[0.01em] text-[var(--text-muted)]">
              Vị trí IT đang tuyển
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
              {stats.activeJobsCount}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Tin tuyển dụng còn hạn từ các doanh nghiệp công nghệ đã xác thực.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium tracking-[0.01em] text-[var(--text-muted)]">
              Doanh nghiệp đã xác thực
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
              {stats.verifiedOrgsCount}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Kiểm duyệt hồ sơ công ty và xác minh tên miền email doanh nghiệp.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium tracking-[0.01em] text-[var(--text-muted)]">
              Phản hồi 90 ngày (SLA)
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-[-0.02em] text-[var(--status-success-text)]">
              {slaDisplay}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Tỷ lệ phản hồi trong 14 ngày &amp; thời gian trung vị đo trực tiếp từ dữ liệu thật.
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Featured Active Jobs */}
      <section aria-label="Việc làm IT nổi bật" className="mx-auto mt-10 max-w-[920px]">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              Việc làm IT mới nhất
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Công khai mức lương, kỹ năng bắt buộc và tốc độ phản hồi CV 90 ngày.
            </p>
          </div>
          <Link
            href="/search"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <span>Xem tất cả</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>

        {featuredJobsResult.items.length > 0 ? (
          <div className="flex flex-col gap-3">
            {featuredJobsResult.items.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
              <Briefcase className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {t("jobs.emptyTitle")}
              </p>
              <p className="max-w-md text-xs text-[var(--text-secondary)]">
                {t("jobs.emptyDescription")}
              </p>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Popular SEO Skills */}
      {popularSkills.length > 0 ? (
        <section aria-label="Kỹ năng IT phổ biến" className="mx-auto mt-12 max-w-[920px]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              Tìm việc theo kỹ năng phổ biến
            </h2>
            <Link
              href="/search"
              className="text-sm font-medium text-[var(--accent-primary)] hover:underline"
            >
              Mở bộ lọc đầy đủ
            </Link>
          </div>

          <div className="flex flex-wrap gap-2">
            {popularSkills.map((skill) => (
              <Link
                key={skill.id}
                href={`/viec-lam-it/${skill.canonicalSlug}`}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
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

      {/* Verified Companies */}
      {verifiedCompaniesResult.items.length > 0 ? (
        <section aria-label="Doanh nghiệp công nghệ tiêu biểu" className="mx-auto mt-12 max-w-[920px]">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Doanh nghiệp công nghệ đã xác thực
              </h2>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                {t("companies.subtitle")}
              </p>
            </div>
            <Link
              href="/companies"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Building2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Danh bạ công ty</span>
            </Link>
          </div>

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
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 transition-colors duration-150 hover:border-[var(--border-strong)] hover:shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
                        {company.name}
                      </h3>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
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

                  <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs">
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
    </PublicShellServer>
  );
}
