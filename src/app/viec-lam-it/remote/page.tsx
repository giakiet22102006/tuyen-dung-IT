import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ChevronRight, ChevronLeft, Globe, Info, Briefcase } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { JobCard } from "@/components/jobs/job-card";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { getSavedJobIds } from "@/features/candidate/engagement/queries";
import { listSkillsWithActiveCounts, searchPublicJobs } from "@/features/jobs/queries";
import { auth } from "@/lib/auth";
import { APP_URL_DEFAULT, SEO_INDEX_MIN_JOBS } from "@/lib/constants";
import { getSkillCategoryTone } from "@/lib/brand-color";
import { VN_LOCATIONS } from "@/lib/locations";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type RemoteSearchParams = Promise<Record<string, string | string[] | undefined>>;

function parsePage(raw: Record<string, string | string[] | undefined>): number {
  const value = Array.isArray(raw.page) ? raw.page[0] : raw.page;
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

export async function generateMetadata(): Promise<Metadata> {
  const result = await searchPublicJobs({
    workingForm: ["remote"],
    page: 1,
    pageSize: 1,
  });

  return {
    title: t("seo.remotePageTitle"),
    description: t("seo.remotePageDescription", { count: result.total }),
    alternates: {
      canonical: `${APP_URL_DEFAULT}/viec-lam-it/remote`,
    },
    robots: {
      index: result.total >= SEO_INDEX_MIN_JOBS,
      follow: true,
    },
  };
}

export default async function RemoteJobsSeoPage({
  searchParams,
}: {
  searchParams: RemoteSearchParams;
}) {
  const raw = await searchParams;
  const page = parsePage(raw);

  const [result, allSkills, sessionResult] = await Promise.all([
    searchPublicJobs({ workingForm: ["remote"], page, pageSize: 20, sort: "newest" }),
    listSkillsWithActiveCounts(),
    auth.api.getSession({ headers: await headers() }).catch(() => null),
  ]);

  const sessionUserId = sessionResult?.user?.id ?? null;
  const savedJobIds = new Set(
    sessionUserId
      ? await getSavedJobIds(
          sessionUserId,
          result.items.map((item) => item.id),
        )
      : [],
  );

  const topSkills = allSkills.filter((s) => s.activeJobsCount > 0).slice(0, 8);
  const majorCities = VN_LOCATIONS.filter((loc) => !loc.isNationwide).slice(0, 4);

  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[920px]">
        <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
          <Link href="/" className="hover:text-[var(--accent-primary)]">
            {t("seo.breadcrumbHome")}
          </Link>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <Link href="/search" className="hover:text-[var(--accent-primary)]">
            {t("seo.breadcrumbJobs")}
          </Link>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-medium text-[var(--text-primary)]">Remote</span>
        </nav>

        <header className="mb-6">
          <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#bae6fd] bg-[var(--accent-sky-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-sky-text)]">
            <Globe className="h-3.5 w-3.5 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Làm việc từ xa (Remote)</span>
          </div>
          <h1 className="font-display text-[28px] font-bold leading-[1.15] tracking-[-0.01em] text-[var(--text-primary)] sm:text-[36px]">
            Việc làm IT Remote tại Việt Nam
          </h1>
          <p className="mt-2 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
            {t("seo.remotePageDescription", { count: result.total })}
          </p>
        </header>

        {result.total < SEO_INDEX_MIN_JOBS ? (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("seo.lowInventoryNotice")}</span>
          </div>
        ) : null}

        <div className="mb-4 flex items-center justify-between text-sm">
          <p className="font-medium tabular-nums text-[var(--text-primary)]">
            {t("jobs.resultsCount", { count: result.total })}
          </p>
          <Link
            href="/search?workingForm=remote"
            className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
          >
            Lọc nâng cao theo lương &amp; kỹ năng
          </Link>
        </div>

        {result.items.length > 0 ? (
          <div className="flex flex-col gap-3">
            {result.items.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                showSaveButton
                isSignedIn={Boolean(sessionUserId)}
                isSaved={savedJobIds.has(job.id)}
                returnPath="/viec-lam-it/remote"
              />
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <Briefcase className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {t("jobs.emptyTitle")}
              </p>
              <Link href="/search" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Xem tất cả việc làm IT
              </Link>
            </CardContent>
          </Card>
        )}

        {result.totalPages > 1 ? (
          <nav
            aria-label="Phân trang"
            className="mt-8 flex items-center justify-between border-t border-[var(--border-default)] pt-5"
          >
            {result.page > 1 ? (
              <Link
                href={result.page - 1 === 1 ? "/viec-lam-it/remote" : `/viec-lam-it/remote?page=${result.page - 1}`}
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Trang trước</span>
              </Link>
            ) : (
              <span />
            )}
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              Trang {result.page} / {result.totalPages}
            </span>
            {result.page < result.totalPages ? (
              <Link
                href={`/viec-lam-it/remote?page=${result.page + 1}`}
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                <span>Trang sau</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}

        {/* Internal SEO Cross-links */}
        <section className="mt-12 border-t border-[var(--border-default)] pt-8">
          <h2 className="mb-3 font-display text-lg font-semibold text-[var(--text-primary)]">
            Khám phá theo thành phố &amp; kỹ năng
          </h2>
          <div className="flex flex-wrap gap-2">
            {majorCities.map((loc) => (
              <Link
                key={loc.slug}
                href={`/viec-lam-it/tai-${loc.slug}`}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-colors duration-150 hover:border-[var(--accent-coral)] hover:text-[var(--accent-coral-text)]"
              >
                Việc làm IT tại {loc.name}
              </Link>
            ))}
            {topSkills.map((skill) => {
              const tone = getSkillCategoryTone(skill.category, skill.name);
              return (
                <Link
                  key={skill.id}
                  href={`/viec-lam-it/${skill.canonicalSlug}`}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-colors duration-150",
                    tone.hoverLight,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", tone.dotLight)} aria-hidden="true" />
                  Việc làm {skill.name}
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </PublicShellServer>
  );
}
