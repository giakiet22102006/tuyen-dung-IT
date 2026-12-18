import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ShieldCheck,
  MapPin,
  Globe,
  Clock,
  Users,
  Briefcase,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { JobCard } from "@/components/jobs/job-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FollowCompanyButton } from "@/features/candidate/engagement/components/follow-company-button";
import {
  getSavedJobIds,
  isFollowingCompany,
} from "@/features/candidate/engagement/queries";
import { getPublicCompanyBySlug } from "@/features/companies/queries";
import { auth } from "@/lib/auth";
import { getCompanyMonogramTone } from "@/lib/brand-color";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { formatCityLabel } from "@/lib/locations";
import { toSafeHttpUrl } from "@/lib/safe-url";
import { sanitizeRichHtml, stripHtmlToPlainText } from "@/lib/sanitize-html";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type CompanyDetailParams = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: CompanyDetailParams;
}): Promise<Metadata> {
  const { slug } = await params;
  const company = await getPublicCompanyBySlug(slug);

  if (!company) {
    return {
      title: "Không tìm thấy công ty",
      robots: { index: false, follow: false },
    };
  }

  const excerpt = company.descriptionHtml
    ? stripHtmlToPlainText(company.descriptionHtml).slice(0, 155)
    : `Khám phá ${company.activeJobsCount} vị trí IT đang tuyển dụng tại ${company.name} trên VN.ITJobs.`;

  return {
    title: `${company.name} — Tuyển dụng IT`,
    description: excerpt,
    alternates: {
      canonical: `${APP_URL_DEFAULT}/companies/${company.slug}`,
    },
  };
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

async function getOptionalAuthUser(): Promise<{ id: string; email: string } | null> {
  try {
    const result = await auth.api.getSession({ headers: await headers() });
    if (!result?.user) {
      return null;
    }
    return { id: result.user.id, email: result.user.email };
  } catch {
    return null;
  }
}

export default async function CompanyDetailPage({
  params,
}: {
  params: CompanyDetailParams;
}) {
  const { slug } = await params;
  const [company, sessionUser] = await Promise.all([
    getPublicCompanyBySlug(slug),
    getOptionalAuthUser(),
  ]);

  if (!company) {
    notFound();
  }

  const [following, savedJobIdList] = sessionUser
    ? await Promise.all([
        isFollowingCompany(sessionUser.id, company.id),
        getSavedJobIds(
          sessionUser.id,
          company.activeJobs.map((j) => j.id),
        ),
      ])
    : [false, [] as string[]];
  const savedJobIds = new Set(savedJobIdList);

  const trust = company.trustMetrics;
  const hasQualifiedSla =
    Boolean(trust?.sampleQualified) &&
    trust?.responseRate90d !== null &&
    trust?.responseRate90d !== undefined &&
    trust?.medianResponseHours90d !== null &&
    trust?.medianResponseHours90d !== undefined;

  const sanitizedDescription = company.descriptionHtml
    ? sanitizeRichHtml(company.descriptionHtml)
    : "";
  const safeWebsiteUrl = toSafeHttpUrl(company.websiteUrl);
  const monogramTone = getCompanyMonogramTone(company.slug || company.name);

  return (
    <PublicShellServer>
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
        <Link href="/" className="hover:text-[var(--accent-primary)]">
          {t("seo.breadcrumbHome")}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        <Link href="/companies" className="hover:text-[var(--accent-primary)]">
          {t("seo.breadcrumbCompanies")}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        <span className="truncate font-medium text-[var(--text-primary)]">{company.name}</span>
      </nav>

      {/* Company Header */}
      <Card className="mb-6 shadow-[var(--shadow-crisp)]">
        <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={cn(
                "flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border font-mono text-lg font-semibold",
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
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[30px]">
                  {company.name}
                </h1>
                <Badge variant="success">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {t("companies.verifiedBadge")}
                </Badge>
                {company.hasVerifiedDomain ? (
                  <Badge variant="sky">
                    <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Verified Domain
                  </Badge>
                ) : null}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[var(--text-secondary)]">
                {company.citySlug ? (
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <MapPin className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {formatCityLabel(company.citySlug)}
                  </span>
                ) : null}
                {company.companyModel ? (
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <Briefcase className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {t(`companies.models.${company.companyModel}`)}
                  </span>
                ) : null}
                {company.companySize ? (
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {t(`companies.sizes.${company.companySize}`)}
                  </span>
                ) : null}
                {safeWebsiteUrl ? (
                  <a
                    href={safeWebsiteUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    <Globe className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Website</span>
                    <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-2.5 sm:items-end">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-3 text-left sm:text-right">
              <p className="text-xs text-[var(--text-muted)]">Đang tuyển dụng</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[var(--accent-primary)]">
                {t("companies.openJobsCount", { count: company.activeJobsCount })}
              </p>
            </div>
            <FollowCompanyButton
              organizationId={company.id}
              companySlug={company.slug}
              initialFollowing={following}
              isSignedIn={Boolean(sessionUser)}
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Main Column */}
        <div className="flex flex-col gap-6 lg:col-span-8">
          {sanitizedDescription ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Giới thiệu doanh nghiệp</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="max-w-[68ch] space-y-3 text-[15px] leading-[1.65] text-[var(--text-secondary)] [&_a]:text-[var(--accent-primary)] [&_a]:underline [&_li]:ml-5 [&_ol]:list-decimal [&_strong]:font-semibold [&_strong]:text-[var(--text-primary)] [&_ul]:list-disc"
                  dangerouslySetInnerHTML={{ __html: sanitizedDescription }}
                />
              </CardContent>
            </Card>
          ) : null}

          <section aria-label={t("companies.activeJobsSection")}>
            <h2 className="mb-4 font-display text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              {t("companies.activeJobsSection")} ({company.activeJobsCount})
            </h2>

            {company.activeJobs.length > 0 ? (
              <div className="flex flex-col gap-3">
                {company.activeJobs.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    showSaveButton
                    isSignedIn={Boolean(sessionUser)}
                    isSaved={savedJobIds.has(job.id)}
                    returnPath={`/companies/${company.slug}`}
                  />
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">
                  Hiện tại {company.name} chưa có vị trí nào đang mở nhận hồ sơ.
                </CardContent>
              </Card>
            )}
          </section>
        </div>

        {/* Sidebar: Trust Metrics + Metadata */}
        <aside className="flex flex-col gap-4 lg:col-span-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">{t("companies.trustMetricsTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {hasQualifiedSla ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">Phản hồi trong 14 ngày</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--accent-primary)]">
                      {formatNumberTrimmed(trust!.responseRate90d!)}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">Trung vị phản hồi</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--accent-coral-text)]">
                      ~{formatNumberTrimmed(trust!.medianResponseHours90d!)}h
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-secondary)]">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("companies.sampleInsufficient")}</span>
                </div>
              )}

              {company.verifiedEmailDomains.length > 0 ? (
                <div className="border-t border-[var(--border-default)] pt-3">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {t("companies.verifiedDomainBadge")}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {company.verifiedEmailDomains.map((domain) => (
                      <Badge key={domain} variant="sky" className="font-mono">
                        @{domain}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">{t("companies.companyInfoTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              {company.address ? (
                <div>
                  <p className="text-xs text-[var(--text-muted)]">{t("companies.addressLabel")}</p>
                  <p className="mt-0.5 text-[var(--text-primary)]">{company.address}</p>
                </div>
              ) : null}
              {company.workingTime ? (
                <div>
                  <p className="text-xs text-[var(--text-muted)]">{t("companies.workingTimeLabel")}</p>
                  <p className="mt-0.5 text-[var(--text-primary)]">{company.workingTime}</p>
                </div>
              ) : null}
              {company.overtimePolicy ? (
                <div>
                  <p className="text-xs text-[var(--text-muted)]">{t("companies.overtimePolicyLabel")}</p>
                  <p className="mt-0.5 text-[var(--text-primary)]">{company.overtimePolicy}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>
    </PublicShellServer>
  );
}
