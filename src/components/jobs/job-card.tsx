import Link from "next/link";
import { ShieldCheck, MapPin, Clock, Briefcase } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SaveJobButton } from "@/features/candidate/engagement/components/save-job-button";
import { formatSalaryDisplay } from "@/features/salary/calculator-2026";
import type { PublicJobCardItem } from "@/features/jobs/queries";
import { formatCityLabel } from "@/lib/locations";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface JobCardProps {
  job: PublicJobCardItem;
  className?: string;
  isSaved?: boolean;
  isSignedIn?: boolean;
  showSaveButton?: boolean;
  returnPath?: string;
}

const MAX_VISIBLE_SKILLS = 4;

function buildMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return "IT";
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function formatNumberTrimmed(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function JobCard({
  job,
  className,
  isSaved = false,
  isSignedIn = false,
  showSaveButton = false,
  returnPath = "/search",
}: JobCardProps) {
  const salary = formatSalaryDisplay({
    salaryCurrency: job.salaryCurrency,
    salaryType: job.salaryType,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    isNegotiable: job.isNegotiable,
  });

  const mustHaveSkills = job.skills.filter((skill) => skill.requirementType === "must_have");
  const skillPool = mustHaveSkills.length > 0 ? mustHaveSkills : job.skills;
  const visibleSkills = skillPool.slice(0, MAX_VISIBLE_SKILLS);
  const extraSkillsCount = Math.max(0, skillPool.length - MAX_VISIBLE_SKILLS);

  const trust = job.organization.trustMetrics;
  const hasQualifiedSla =
    Boolean(trust?.sampleQualified) &&
    trust?.responseRate90d !== null &&
    trust?.responseRate90d !== undefined &&
    trust?.medianResponseHours90d !== null &&
    trust?.medianResponseHours90d !== undefined;

  const cityLabel = formatCityLabel(job.citySlug);
  const workingFormLabel = t(`jobs.workingForms.${job.workingForm}`);
  const levelLabel = t(`jobs.levels.${job.level}`);

  return (
    <article
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 transition-colors duration-150 hover:border-[var(--border-strong)] hover:shadow-[0_1px_2px_rgba(15,23,42,0.05)] sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      {/* Zone 1 & Zone 2: Logo + Core Signal */}
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <Link
          href={`/companies/${job.organization.slug}`}
          aria-hidden="true"
          tabIndex={-1}
          className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-subtle)] font-mono text-sm font-semibold text-[var(--text-primary)]"
        >
          {job.organization.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={job.organization.logoUrl}
              alt={job.organization.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <span aria-hidden="true">{buildMonogram(job.organization.name)}</span>
          )}
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold leading-snug tracking-[-0.01em] text-[var(--text-primary)]">
              <Link
                href={`/jobs/${job.slug}`}
                className="transition-colors duration-150 hover:text-[var(--accent-primary)]"
              >
                {job.title}
              </Link>
            </h3>
            {job.organization.hasVerifiedDomain ? (
              <Badge variant="success">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Verified Domain
              </Badge>
            ) : null}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--text-secondary)]">
            <Link
              href={`/companies/${job.organization.slug}`}
              className="font-medium text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {job.organization.name}
            </Link>

            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {cityLabel} · {workingFormLabel}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <Briefcase className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{levelLabel}</span>
            </span>

            {hasQualifiedSla ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--status-success-text)]">
                <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Phản hồi {formatNumberTrimmed(trust!.responseRate90d!)}% · ~
                  {formatNumberTrimmed(trust!.medianResponseHours90d!)}h
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Đang thu thập SLA</span>
              </span>
            )}
          </div>

          {visibleSkills.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {visibleSkills.map((skill) => (
                <Link
                  key={skill.id}
                  href={`/viec-lam-it/${skill.canonicalSlug}`}
                  className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--border-default)] hover:text-[var(--text-primary)]"
                >
                  {skill.name}
                </Link>
              ))}
              {extraSkillsCount > 0 ? (
                <span className="rounded-md border border-[var(--border-default)] px-2 py-1 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  +{extraSkillsCount}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Zone 3: Salary Signal */}
      <div className="flex shrink-0 flex-row items-center justify-between gap-3 border-t border-[var(--border-default)] pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
        <div className="sm:text-right">
          <p
            className={cn(
              "font-mono text-base font-semibold tabular-nums",
              salary.typeLabel
                ? "text-[var(--status-success-text)]"
                : "text-[var(--text-secondary)]",
            )}
          >
            {salary.primaryText}
          </p>
          {salary.typeLabel ? (
            <p className="text-xs text-[var(--text-muted)]">{salary.typeLabel} / tháng</p>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">Trao đổi khi phỏng vấn</p>
          )}
        </div>
        {showSaveButton ? (
          <SaveJobButton
            jobId={job.id}
            initialSaved={isSaved}
            isSignedIn={isSignedIn}
            returnPath={returnPath}
            variant="compact"
          />
        ) : null}
      </div>
    </article>
  );
}
