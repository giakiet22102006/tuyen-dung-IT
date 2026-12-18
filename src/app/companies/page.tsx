import type { Metadata } from "next";
import Link from "next/link";
import {
  Search,
  ShieldCheck,
  MapPin,
  Clock,
  Building2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { COMPANY_MODELS, type CompanyModel } from "@/db/schema";
import { listVerifiedCompanies } from "@/features/companies/queries";
import { getCompanyMonogramTone } from "@/lib/brand-color";
import { VN_LOCATIONS, formatCityLabel } from "@/lib/locations";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("seo.companiesMetaTitle"),
  description: t("seo.companiesMetaDescription"),
  alternates: {
    canonical: `${APP_URL_DEFAULT}/companies`,
  },
};

type CompaniesSearchParams = Promise<Record<string, string | string[] | undefined>>;

function pickFirst(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }
  return value?.trim() ?? "";
}

function formatNumberTrimmed(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function buildMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "IT";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: CompaniesSearchParams;
}) {
  const raw = await searchParams;
  const q = pickFirst(raw.q);
  const city = pickFirst(raw.city);
  const rawModel = pickFirst(raw.model);
  const model = (COMPANY_MODELS as readonly string[]).includes(rawModel)
    ? (rawModel as CompanyModel)
    : undefined;
  const parsedPage = Number.parseInt(pickFirst(raw.page) || "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const result = await listVerifiedCompanies({
    q: q || undefined,
    city: city || undefined,
    model,
    page,
    pageSize: 12,
  });

  const buildPageHref = (targetPage: number): string => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (city) params.set("city", city);
    if (model) params.set("model", model);
    if (targetPage > 1) params.set("page", String(targetPage));
    const qs = params.toString();
    return qs ? `/companies?${qs}` : "/companies";
  };

  return (
    <PublicShellServer heroTone="dark">
      {/* Compact Deep Carbon-Slate Header Band */}
      <section className="vn-stage relative isolate overflow-hidden bg-[var(--stage-bg)] text-[var(--stage-text)]">
        <div aria-hidden="true" className="vn-arch-grid pointer-events-none absolute inset-0 -z-10" />
        <div
          aria-hidden="true"
          className="vn-focus-light pointer-events-none absolute left-1/2 top-[-160px] -z-10 h-[520px] w-[min(1040px,140vw)] -translate-x-1/2"
        />
        <div className="mx-auto w-full max-w-[1100px] px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--stage-border)] bg-[var(--stage-surface)] px-3 py-1 text-xs font-medium text-[var(--accent-sky-bright)]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Xác minh tên miền · Đo SLA phản hồi 90 ngày</span>
          </div>
          <h1 className="font-display text-[30px] font-bold leading-[1.12] tracking-[-0.03em] text-[var(--stage-text)] sm:text-[40px]">
            {t("companies.title")}
          </h1>
          <p className="mt-2.5 max-w-[64ch] text-[15px] leading-relaxed text-[var(--stage-text-muted)]">
            {t("companies.subtitle")}
          </p>
        </div>
      </section>

      <div className="bg-[var(--bg-canvas)] py-8 sm:py-10">
        <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6 lg:px-8">
          {/* Filter Form */}
          <form
            action="/companies"
            method="get"
            className="mb-6 flex flex-col gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-crisp)] sm:flex-row sm:items-center"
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
              defaultValue={q}
              placeholder={t("companies.searchPlaceholder")}
              aria-label={t("companies.title")}
              className="h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/20"
            />
          </div>

          <select
            name="city"
            aria-label={t("jobs.cityLabel")}
            defaultValue={city}
            className="h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">{t("jobs.allCities")}</option>
            {VN_LOCATIONS.map((loc) => (
              <option key={loc.slug} value={loc.slug}>
                {loc.name}
              </option>
            ))}
          </select>

          <select
            name="model"
            aria-label={t("companies.modelLabel")}
            defaultValue={model ?? ""}
            className="h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">Mọi mô hình</option>
            {COMPANY_MODELS.map((m) => (
              <option key={m} value={m}>
                {t(`companies.models.${m}`)}
              </option>
            ))}
          </select>

          <button type="submit" className={buttonVariants({ variant: "default", size: "default" })}>
            Tìm kiếm
          </button>
        </form>

        {/* Results */}
        {result.items.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {result.items.map((company) => {
              const trust = company.trustMetrics;
              const qualified =
                Boolean(trust?.sampleQualified) &&
                trust?.responseRate90d !== null &&
                trust?.medianResponseHours90d !== null;
              const monogramTone = getCompanyMonogramTone(company.slug || company.name);

              return (
                <article
                  key={company.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-crisp)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-raised)]"
                >
                  <div className="flex items-start gap-3.5">
                    <Link
                      href={`/companies/${company.slug}`}
                      className={cn(
                        "flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border font-mono text-sm font-semibold",
                        company.logoUrl
                          ? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                          : monogramTone.className,
                      )}
                    >
                      {company.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={company.logoUrl}
                          alt={company.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span aria-hidden="true">{buildMonogram(company.name)}</span>
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
                          <Link
                            href={`/companies/${company.slug}`}
                            className="transition-colors duration-150 hover:text-[var(--accent-primary)]"
                          >
                            {company.name}
                          </Link>
                        </h2>
                        {company.hasVerifiedDomain ? (
                          <Badge variant="sky">
                            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Verified Domain
                          </Badge>
                        ) : null}
                      </div>

                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          {company.citySlug ? formatCityLabel(company.citySlug) : "Việt Nam"}
                        </span>
                        {company.companyModel ? (
                          <span>· {t(`companies.models.${company.companyModel}`)}</span>
                        ) : null}
                        {company.companySize ? (
                          <span>· {t(`companies.sizes.${company.companySize}`)}</span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs">
                    <Link
                      href={`/companies/${company.slug}`}
                      className="font-mono font-medium tabular-nums text-[var(--accent-primary)] hover:underline"
                    >
                      {t("companies.openJobsCount", { count: company.activeJobsCount })}
                    </Link>

                    {qualified ? (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--accent-coral-text)]">
                        <Clock className="h-3.5 w-3.5 text-[var(--accent-coral)]" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          Phản hồi {formatNumberTrimmed(trust!.responseRate90d!)}% · ~
                          {formatNumberTrimmed(trust!.medianResponseHours90d!)}h
                        </span>
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">Đang thu thập SLA</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Building2 className="h-9 w-9 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {t("companies.emptyTitle")}
              </h2>
              <p className="max-w-md text-sm text-[var(--text-secondary)]">
                {t("companies.emptyDescription")}
              </p>
              <Link
                href="/companies"
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Xem tất cả công ty</span>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Pagination */}
        {result.totalPages > 1 ? (
          <nav
            aria-label="Phân trang công ty"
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
      </div>
    </PublicShellServer>
  );
}
