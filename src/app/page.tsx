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
import { PlayfulBentoGrid } from "@/components/home/playful-bento-grid";
import { PlayfulHeroHeadline } from "@/components/home/playful-hero-headline";
import { PlayfulHeroStage } from "@/components/home/playful-hero-stage";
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
import { getCompanyMonogramTone, getSkillCategoryTone } from "@/lib/brand-color";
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
  {
    href: "/viec-lam-it/remote",
    label: "Remote",
    icon: Globe,
    iconClass: "text-[var(--accent-sky)]",
    hoverClass: "hover:border-[#7dd3fc] hover:bg-[#f0f9ff]",
  },
  {
    href: "/viec-lam-it/tai-ho-chi-minh",
    label: "TP.HCM",
    icon: MapPin,
    iconClass: "text-[var(--accent-coral)]",
    hoverClass: "hover:border-[#fdba74] hover:bg-[#fff7ed]",
  },
  {
    href: "/viec-lam-it/tai-ha-noi",
    label: "Hà Nội",
    icon: MapPin,
    iconClass: "text-[var(--accent-primary)]",
    hoverClass: "hover:border-[#6ee7b7] hover:bg-[#ecfdf5]",
  },
];

const SHOWCASE_ORG_SLUGS = new Set(["techviet-labs", "saigoncloud", "hanoi-ai-labs"]);

function getCompanyInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "IT";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function formatNumberTrimmed(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function SectionHeading({
  title,
  badge,
  description,
  action,
}: {
  title: string;
  badge?: ReactNode;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-[60ch]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-[28px] font-bold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[32px]">
            {title}
          </h2>
          {badge}
        </div>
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
    category: skill.category,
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
  const hasShowcaseData = featuredJobsResult.items.some((job) =>
    SHOWCASE_ORG_SLUGS.has(job.organization.slug)
  );
  const slaDisplay =
    stats.avgResponseRate !== null && stats.medianResponseHours !== null
      ? `${formatNumberTrimmed(stats.avgResponseRate)}% · ~${formatNumberTrimmed(stats.medianResponseHours)}h`
      : "Đang thu thập";

  const fullHeroTitle = t("home.heroTitle");
  const commaIdx = fullHeroTitle.indexOf(", ");
  const heroTitleLead = commaIdx !== -1 ? fullHeroTitle.slice(0, commaIdx + 1) : fullHeroTitle;

  return (
    <PublicShellServer heroTone="light" fullBleed>
      {/* ------------------------------------------------------------ */}
      {/* Split 2-Column Playful Kinetic Daylight Hero + Marquee        */}
      {/* ------------------------------------------------------------ */}
      <div className="vn-daylight-hero relative isolate overflow-hidden border-b border-[var(--border-default)] text-[var(--text-primary)]">
        <div aria-hidden="true" className="vn-daylight-mesh pointer-events-none absolute inset-0 -z-10" />

        <section className="mx-auto grid w-full max-w-[1200px] items-center gap-10 px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12 lg:px-8 lg:pt-16">
          {/* Left column: playful rotating headline + elevated search + chips */}
          <div className="text-left">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#a7f3d0] bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-[var(--status-success-text)] shadow-[0_2px_10px_-4px_rgba(5,150,105,0.22)] backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-signal)]" aria-hidden="true" />
              <span>Công khai lương 2026 · Đo SLA phản hồi thật</span>
            </div>

            <PlayfulHeroHeadline lead={heroTitleLead} />

            <p className="mt-6 max-w-[52ch] text-base leading-relaxed text-[var(--text-secondary)] sm:text-[17px]">
              {t("home.heroSubtitle")}
            </p>

            <form
              action="/search"
              method="get"
              role="search"
              className="mt-7 flex flex-col gap-1.5 rounded-2xl border border-[#e2e8f0] bg-white/95 p-1.5 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.16),0_0_0_1px_rgba(15,23,42,0.03)] backdrop-blur-sm sm:flex-row sm:items-center"
            >
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  name="q"
                  placeholder={t("jobs.searchPlaceholder")}
                  aria-label={t("jobs.searchTitle")}
                  className="h-12 w-full rounded-xl bg-transparent pl-10 pr-3 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60"
                />
              </div>

              <div className="relative sm:w-44">
                <MapPin
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <select
                  name="city"
                  aria-label={t("jobs.cityLabel")}
                  defaultValue=""
                  className="h-12 w-full cursor-pointer appearance-none rounded-xl border-t border-[var(--border-default)] bg-transparent pl-10 pr-8 text-sm text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60 sm:rounded-l-none sm:border-l sm:border-t-0 [&>option]:bg-white [&>option]:text-[var(--text-primary)]"
                >
                  <option value="">{t("jobs.allCities")}</option>
                  {VN_LOCATIONS.map((loc) => (
                    <option key={loc.slug} value={loc.slug}>
                      {loc.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>

              <button
                type="submit"
                className={cn(buttonVariants({ size: "lg" }), "h-12 shrink-0 rounded-xl px-5")}
              >
                <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t("jobs.searchButton")}</span>
              </button>
            </form>

            <nav aria-label="Khám phá nhanh" className="mt-4 flex flex-wrap items-center gap-2">
              {QUICK_CHIPS.map(({ href, label, icon: Icon, iconClass, hoverClass }) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "vn-spring-lift inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-white/95 px-3.5 text-sm font-medium text-[var(--text-secondary)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:text-[var(--text-primary)] hover:shadow-sm",
                    hoverClass,
                  )}
                >
                  <Icon className={cn("h-4 w-4", iconClass)} strokeWidth={1.75} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              ))}
            </nav>
          </div>

          {/* Right column: playful layered cards + floating stickers */}
          <PlayfulHeroStage />
        </section>

        <div className="border-t border-[var(--border-default)]/70 bg-white/65 py-6 backdrop-blur-xs">
          <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <HomeMarqueeBand skills={marqueeSkills} />
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* Architectural Zinc reading zone + Interactive Bento Grid      */}
      {/* ------------------------------------------------------------ */}
      <div className="bg-[var(--bg-canvas)]">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-16 px-4 py-14 sm:px-6 lg:px-8">
          <PlayfulBentoGrid />
          {hasLiveJobs ? (
            <>
              <section
                aria-label="Chỉ số minh bạch"
                className="vn-reveal grid divide-y divide-[var(--border-default)] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-crisp)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
              >
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-5 py-4">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" aria-hidden="true" />
                  <span className="whitespace-nowrap font-mono text-2xl font-semibold tabular-nums text-[var(--accent-primary)]">
                    {stats.activeJobsCount}
                  </span>
                  <span className="text-sm text-[var(--text-secondary)]">vị trí IT đang tuyển</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-5 py-4">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-sky)]" aria-hidden="true" />
                  <span className="whitespace-nowrap font-mono text-2xl font-semibold tabular-nums text-[var(--accent-sky-text)]">
                    {stats.verifiedOrgsCount}
                  </span>
                  <span className="text-sm text-[var(--text-secondary)]">doanh nghiệp đã xác thực</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-5 py-4">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-coral)]" aria-hidden="true" />
                  <span className="whitespace-nowrap font-mono text-xl font-semibold tabular-nums text-[var(--accent-coral-text)] lg:text-2xl">
                    {slaDisplay}
                  </span>
                  <span className="whitespace-nowrap text-sm text-[var(--text-secondary)]">
                    phản hồi 90 ngày
                  </span>
                </div>
              </section>

              <section aria-label="Việc làm IT nổi bật" className="vn-reveal">
                <SectionHeading
                  title="Việc làm IT mới nhất"
                  badge={
                    hasShowcaseData ? (
                      <Badge
                        variant="sky"
                        title="Dữ liệu minh họa giai đoạn Beta để trải nghiệm đầy đủ tìm việc, lương Gross/Net và Mini-ATS."
                      >
                        Dữ liệu mẫu Beta
                      </Badge>
                    ) : null
                  }
                  description="Công khai mức lương, kỹ năng bắt buộc và tốc độ phản hồi CV 90 ngày."
                  action={
                    <Link href="/search" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      <span>Xem tất cả</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  }
                />
                <div className="grid gap-4 md:grid-cols-2">
                  {featuredJobsResult.items.map((job) => (
                    <JobCard key={job.id} job={job} layout="grid" />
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
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]">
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
                      <FileText className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
                      Kho CV bảo mật, ứng tuyển 1 chạm
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Bell className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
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
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]">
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
                      <ShieldCheck className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
                      Huy hiệu xác minh tên miền doanh nghiệp
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Clock className="h-4 w-4 text-[var(--accent-coral)]" strokeWidth={1.75} aria-hidden="true" />
                      Lịch phỏng vấn tự chọn, Scorecard ẩn danh
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Building2 className="h-4 w-4 text-[var(--accent-coral)]" strokeWidth={1.75} aria-hidden="true" />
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
                {popularSkills.map((skill) => {
                  const tone = getSkillCategoryTone(skill.category, skill.name);
                  return (
                    <Link
                      key={skill.id}
                      href={`/viec-lam-it/${skill.canonicalSlug}`}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] shadow-[0_1px_2px_rgba(9,9,11,0.04)] transition-colors duration-150",
                        tone.hoverLight,
                      )}
                    >
                      <span className={cn("h-1.5 w-1.5 rounded-full", tone.dotLight)} aria-hidden="true" />
                      <span>{skill.name}</span>
                      <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                        {skill.activeJobsCount}
                      </span>
                    </Link>
                  );
                })}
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
                  const monogramTone = getCompanyMonogramTone(company.slug || company.name);

                  return (
                    <Link
                      key={company.id}
                      href={`/companies/${company.slug}`}
                      className="vn-spring-lift group flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-crisp)] hover:border-[#bae6fd] hover:shadow-[var(--shadow-raised)]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={cn(
                              "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border font-mono text-xs font-semibold transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105 motion-reduce:transform-none",
                              monogramTone.className,
                            )}
                            aria-hidden="true"
                          >
                            {getCompanyInitials(company.name)}
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
                              {company.name}
                            </h3>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
                              <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span className="truncate">
                                {company.citySlug ? formatCityLabel(company.citySlug) : "Việt Nam"}
                                {company.companyModel
                                  ? ` · ${t(`companies.models.${company.companyModel}`)}`
                                  : ""}
                              </span>
                            </p>
                          </div>
                        </div>

                        {company.hasVerifiedDomain ? (
                          <Badge variant="sky" className="shrink-0">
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
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--accent-coral-text)]">
                            <Clock className="h-3.5 w-3.5 text-[var(--accent-coral)]" strokeWidth={1.75} aria-hidden="true" />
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
          {/* -------------------------------------------------------- */}
          {/* Playful Rounded Daylight CTA Card                         */}
          {/* -------------------------------------------------------- */}
          <section className="vn-daylight-hero relative isolate overflow-hidden rounded-[28px] border border-[#e2e8f0] px-6 py-14 text-center shadow-[0_24px_60px_-34px_rgba(15,23,42,0.16)] sm:px-10 sm:py-16">
            <div
              aria-hidden="true"
              className="vn-daylight-mesh pointer-events-none absolute inset-0 -z-10"
            />
            <span
              aria-hidden="true"
              className="hidden rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-1 font-mono text-xs font-semibold text-[#065f46] shadow-xs sm:inline-flex sm:rotate-[-2deg]"
            >
              Free Beta · 0₫ / tháng
            </span>
            <div className="mx-auto mt-4 flex max-w-[60ch] flex-col items-center gap-5">
              <h2 className="font-display text-[28px] font-extrabold leading-[1.12] tracking-[-0.03em] text-[var(--text-primary)] sm:text-[38px]">
                {t("home.ctaTitle")}
              </h2>
              <p className="max-w-[50ch] text-base text-[var(--text-secondary)]">
                {t("home.ctaSubtitle")}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-4">
                <Link
                  href="/auth/sign-up"
                  className={cn(buttonVariants({ size: "lg" }), "vn-spring-lift rounded-xl px-6")}
                >
                  Tạo tài khoản miễn phí
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <Link
                  href="/search"
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), "rounded-xl bg-white/90 px-5")}
                >
                  Xem việc làm đang tuyển
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </PublicShellServer>
  );
}
