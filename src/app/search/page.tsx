import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { FilterBar } from "@/components/jobs/filter-bar";
import { JobCard } from "@/components/jobs/job-card";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import {
  parseJobSearchParams,
  serializeJobSearchParams,
  type JobSearchFilters,
} from "@/features/jobs/schemas";
import { listSkillsWithActiveCounts, searchPublicJobs } from "@/features/jobs/queries";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type RawSearchParams = Promise<Record<string, string | string[] | undefined>>;

function countActiveFilterFacets(filters: JobSearchFilters): number {
  let count = 0;
  if (filters.q.length > 0) count += 1;
  if (filters.skills.length > 0) count += filters.skills.length;
  if (filters.level.length > 0) count += 1;
  if (filters.workingForm.length > 0) count += 1;
  if (filters.city !== null) count += 1;
  if (filters.salaryMinVnd !== null) count += 1;
  if (filters.salaryMaxVnd !== null) count += 1;
  if (filters.verifiedDomainOnly) count += 1;
  if (filters.companySlug !== null) count += 1;
  return count;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: RawSearchParams;
}): Promise<Metadata> {
  const raw = await searchParams;
  const filters = parseJobSearchParams(raw);
  const result = await searchPublicJobs(filters);
  const activeFacets = countActiveFilterFacets(filters);
  const shouldNoindex = activeFacets > 1 || result.total === 0;

  return {
    title: filters.q ? `Tìm việc "${filters.q}"` : t("seo.searchMetaTitle"),
    description: t("seo.searchMetaDescription"),
    alternates: {
      canonical: `${APP_URL_DEFAULT}/search`,
    },
    robots: shouldNoindex
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: RawSearchParams;
}) {
  const raw = await searchParams;
  const filters = parseJobSearchParams(raw);

  const [result, skillsOptions] = await Promise.all([
    searchPublicJobs(filters),
    listSkillsWithActiveCounts(),
  ]);

  const buildPageHref = (targetPage: number): string => {
    const qs = serializeJobSearchParams({
      ...result.appliedFilters,
      page: targetPage,
    });
    return qs ? `/search?${qs}` : "/search";
  };

  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[960px]">
        <header className="mb-5">
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)] sm:text-3xl">
            {t("jobs.searchTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Tìm kiếm tiếng Việt hỗ trợ không dấu, chịu lỗi gõ và quy đổi mức lương Gross/Net chuẩn
            luật 2026.
          </p>
        </header>

        <FilterBar
          filters={result.appliedFilters}
          skillsOptions={skillsOptions.map((s) => ({
            name: s.name,
            canonicalSlug: s.canonicalSlug,
            activeJobsCount: s.activeJobsCount,
          }))}
        />

        <div className="mt-5 flex items-center justify-between gap-2 text-sm">
          <p className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
            {t("jobs.resultsCount", { count: result.total })}
          </p>
          {result.totalPages > 1 ? (
            <p className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              Trang {result.page} / {result.totalPages}
            </p>
          ) : null}
        </div>

        {result.items.length > 0 ? (
          <div className="mt-4 flex flex-col gap-3">
            {result.items.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        ) : (
          <Card className="mt-4">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Briefcase className="h-9 w-9 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {t("jobs.emptyTitle")}
              </h2>
              <p className="max-w-md text-sm text-[var(--text-secondary)]">
                {t("jobs.emptyDescription")}
              </p>
              <Link
                href="/search"
                className={cn(buttonVariants({ variant: "outline", size: "default" }), "mt-2")}
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t("jobs.resetFilters")}</span>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Pagination */}
        {result.totalPages > 1 ? (
          <nav
            aria-label="Phân trang kết quả"
            className="mt-8 flex items-center justify-between border-t border-[var(--border-default)] pt-5"
          >
            {result.page > 1 ? (
              <Link
                href={buildPageHref(result.page - 1)}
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
                href={buildPageHref(result.page + 1)}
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
      </div>
    </PublicShellServer>
  );
}
