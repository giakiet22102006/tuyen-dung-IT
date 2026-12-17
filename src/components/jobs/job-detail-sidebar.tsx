"use client";

import * as React from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Clock,
  Calculator,
  Send,
  Users,
  Calendar,
  Building2,
  ExternalLink,
  Info,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ReportJobDialog } from "@/components/jobs/report-job-dialog";
import {
  formatSalaryDisplay,
  grossToNet2026,
  netToGross2026,
} from "@/features/salary/calculator-2026";
import type { PublicJobDetail } from "@/features/jobs/queries";
import { DEFAULT_USD_TO_VND_RATE } from "@/lib/constants";
import { getLocationBySlug } from "@/lib/locations";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface JobDetailSidebarProps {
  job: PublicJobDetail;
  isSignedIn: boolean;
  userEmail?: string | null;
}

const VI_DECIMAL = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const VI_DATE = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function formatVndMillions(amount: number): string {
  return `${VI_DECIMAL.format(amount / 1_000_000)} triệu`;
}

function formatNumberTrimmed(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function computeConvertedEstimate(job: PublicJobDetail): {
  label: string;
  rangeText: string;
} | null {
  if (job.isNegotiable) {
    return null;
  }

  const minVal = job.salaryMin !== null && job.salaryMin > 0 ? job.salaryMin : null;
  const maxVal = job.salaryMax !== null && job.salaryMax > 0 ? job.salaryMax : null;
  if (minVal === null && maxVal === null) {
    return null;
  }

  const region = getLocationBySlug(job.citySlug)?.region ?? 1;
  const toVnd = (val: number) =>
    job.salaryCurrency === "USD" ? Math.round(val * DEFAULT_USD_TO_VND_RATE) : val;

  const convert = (rawAmount: number): number => {
    const vnd = toVnd(rawAmount);
    if (job.salaryType === "gross") {
      return grossToNet2026({ grossVnd: vnd, region, dependents: 0 }).netVnd;
    }
    return netToGross2026({ netVnd: vnd, region, dependents: 0 }).grossVnd;
  };

  const label =
    job.salaryType === "gross"
      ? `${t("jobs.salaryEstimateNet")} ước tính 2026`
      : `${t("jobs.salaryEstimateGross")} tương đương 2026`;

  if (minVal !== null && maxVal !== null) {
    const convertedMin = convert(minVal);
    const convertedMax = convert(maxVal);
    return {
      label,
      rangeText:
        convertedMin === convertedMax
          ? formatVndMillions(convertedMin)
          : `${formatVndMillions(convertedMin)} – ${formatVndMillions(convertedMax)}`,
    };
  }

  if (minVal !== null) {
    return {
      label,
      rangeText: `Từ ${formatVndMillions(convert(minVal))}`,
    };
  }

  return {
    label,
    rangeText: `Đến ${formatVndMillions(convert(maxVal!))}`,
  };
}

export function JobDetailSidebar({ job, isSignedIn, userEmail }: JobDetailSidebarProps) {
  const [applyNoticeOpen, setApplyNoticeOpen] = React.useState(false);

  const salary = formatSalaryDisplay({
    salaryCurrency: job.salaryCurrency,
    salaryType: job.salaryType,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    isNegotiable: job.isNegotiable,
  });

  const estimate = computeConvertedEstimate(job);
  const trust = job.organization.trustMetrics;
  const hasQualifiedSla =
    Boolean(trust?.sampleQualified) &&
    trust?.responseRate90d !== null &&
    trust?.responseRate90d !== undefined &&
    trust?.medianResponseHours90d !== null &&
    trust?.medianResponseHours90d !== undefined;

  const signInHref = `/auth/sign-in?next=${encodeURIComponent(`/jobs/${job.slug}`)}`;

  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
      {/* Primary Salary & Apply Card */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5">
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)]">Mức lương công bố</p>
            <p
              className={cn(
                "mt-1 font-mono text-2xl font-semibold tabular-nums tracking-[-0.02em]",
                salary.typeLabel
                  ? "text-[var(--status-success-text)]"
                  : "text-[var(--text-primary)]",
              )}
            >
              {salary.primaryText}
            </p>
            {salary.typeLabel ? (
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {salary.typeLabel} / tháng ({job.salaryCurrency})
              </p>
            ) : null}
          </div>

          {estimate ? (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <Calculator className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                <span>{estimate.label}</span>
              </div>
              <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                {estimate.rangeText}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                {t("jobs.salaryEstimateNote")}
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-2 border-t border-[var(--border-default)] pt-4 text-sm text-[var(--text-secondary)]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t("jobs.headcountLabel")}</span>
              </span>
              <span className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                {job.headcount} vị trí
              </span>
            </div>
            {job.deadlineAt ? (
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                  <Calendar className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("jobs.deadlineLabel")}</span>
                </span>
                <span className="font-mono text-xs font-medium tabular-nums text-[var(--text-primary)]">
                  {VI_DATE.format(new Date(job.deadlineAt))}
                </span>
              </div>
            ) : null}
          </div>

          {/* Apply CTA */}
          {!job.isAcceptingApplications ? (
            <Button type="button" disabled className="min-h-[44px] w-full">
              Tin đã đóng nhận hồ sơ
            </Button>
          ) : !isSignedIn ? (
            <Link
              href={signInHref}
              className={cn(buttonVariants({ variant: "default", size: "lg" }), "min-h-[44px] w-full")}
            >
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("jobs.applyNow")}</span>
            </Link>
          ) : (
            <Dialog open={applyNoticeOpen} onOpenChange={setApplyNoticeOpen}>
              <DialogTrigger
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "min-h-[44px] w-full",
                )}
              >
                <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t("jobs.applyNow")}</span>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Info className="h-5 w-5 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t("jobs.applyM3NoticeTitle")}</span>
                  </DialogTitle>
                  <DialogDescription>{t("jobs.applyM3NoticeDescription")}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button type="button" onClick={() => setApplyNoticeOpen(false)}>
                    {t("common.close")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}

          <ReportJobDialog jobId={job.id} jobTitle={job.title} defaultEmail={userEmail} />
        </CardContent>
      </Card>

      {/* Company 90d Trust Metrics Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Building2 className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
              <Link
                href={`/companies/${job.organization.slug}`}
                className="transition-colors duration-150 hover:text-[var(--accent-primary)]"
              >
                {job.organization.name}
              </Link>
            </CardTitle>
            {job.organization.hasVerifiedDomain ? (
              <Badge variant="success">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Verified Domain
              </Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {t("companies.trustMetricsTitle")}
          </p>

          {hasQualifiedSla ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Phản hồi trong 14 ngày</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--status-success-text)]">
                  {formatNumberTrimmed(trust!.responseRate90d!)}%
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Trung vị phản hồi</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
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

          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <Link
              href={`/companies/${job.organization.slug}`}
              className="font-medium text-[var(--accent-primary)] hover:underline"
            >
              Xem hồ sơ công ty
            </Link>
            {job.organization.websiteUrl ? (
              <a
                href={job.organization.websiteUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
              >
                <span>Website</span>
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </aside>
  );
}
