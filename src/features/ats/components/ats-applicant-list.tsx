"use client";

import * as React from "react";
import {
  AlertTriangle,
  Calendar,
  FileCheck2,
  Search,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { ApplicationLifecycleState } from "@/db/schema";
import type {
  JobPipelineStageWithCount,
  WorkspaceApplicantListItem,
} from "@/features/ats/applicants/queries";
import type { KnockoutFilterOption } from "@/features/ats/applicants/schemas";
import { t, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface AtsApplicantListProps {
  stagesWithCounts: readonly JobPipelineStageWithCount[];
  applicants: readonly WorkspaceApplicantListItem[];
  selectedStageId: string | null;
  onSelectStage: (stageId: string | null) => void;
  knockoutFilter: KnockoutFilterOption;
  onKnockoutFilterChange: (next: KnockoutFilterOption) => void;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  selectedAppId: string | null;
  onSelectApplicant: (appId: string) => void;
}

const LIFECYCLE_BADGE_VARIANT: Record<ApplicationLifecycleState, BadgeProps["variant"]> = {
  active: "default",
  hired: "success",
  rejected: "danger",
  withdrawn: "secondary",
  offer_declined: "warning",
};

const LIFECYCLE_LABEL_KEY: Record<ApplicationLifecycleState, MessageKey> = {
  active: "applications.lifecycle.active",
  hired: "applications.lifecycle.hired",
  rejected: "applications.lifecycle.rejected",
  withdrawn: "applications.lifecycle.withdrawn",
  offer_declined: "applications.lifecycle.offer_declined",
};

const KNOCKOUT_FILTERS: readonly { value: KnockoutFilterOption; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "passed", label: "Đạt" },
  { value: "failed", label: "Không đạt" },
];

function getStageActiveClass(stageType: string): string {
  switch (stageType) {
    case "applied":
    case "screening":
      return "border-[var(--accent-sky)] bg-[var(--accent-sky-soft)] text-[var(--accent-sky-text)]";
    case "interview":
    case "offer":
      return "border-[var(--accent-coral)] bg-[var(--accent-coral-soft)] text-[var(--accent-coral-text)]";
    case "hired":
      return "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--status-success-text)]";
    case "rejected":
    case "withdrawn":
      return "border-[var(--status-danger)]/40 bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]";
    default:
      return "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--status-success-text)]";
  }
}

function getStageBadgeVariant(stageType: string | null): BadgeProps["variant"] {
  switch (stageType) {
    case "applied":
    case "screening":
      return "sky";
    case "interview":
    case "offer":
      return "coral";
    case "hired":
      return "success";
    case "rejected":
      return "danger";
    default:
      return "secondary";
  }
}

function formatShortDate(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

export function AtsApplicantList({
  stagesWithCounts,
  applicants,
  selectedStageId,
  onSelectStage,
  knockoutFilter,
  onKnockoutFilterChange,
  searchQuery,
  onSearchQueryChange,
  selectedAppId,
  onSelectApplicant,
}: AtsApplicantListProps) {
  const totalStageCount = React.useMemo(
    () => stagesWithCounts.reduce((sum, stage) => sum + stage.applicantCount, 0),
    [stagesWithCounts]
  );

  return (
    <section
      aria-label="Danh sách ứng viên"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)]"
    >
      {/* Search + Knockout Filter */}
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-[var(--border-default)] p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            placeholder={t("ats.searchPlaceholder")}
            aria-label={t("ats.searchPlaceholder")}
            className="h-9 pl-9 text-sm"
          />
        </div>

        <div
          role="group"
          aria-label="Lọc theo câu hỏi Knockout"
          className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1"
        >
          {KNOCKOUT_FILTERS.map((option) => {
            const isActive = knockoutFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => onKnockoutFilterChange(option.value)}
                className={cn(
                  "min-h-[40px] cursor-pointer whitespace-nowrap rounded-md px-1 text-[11px] font-medium transition-colors duration-150 lg:min-h-[28px] 2xl:px-2 2xl:text-xs",
                  isActive
                    ? "bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage Filter Tabs (single-row horizontal scroll with Tri-Tone stage accents) */}
      <div
        role="tablist"
        aria-label="Lọc theo vòng tuyển dụng"
        className="flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/80 px-2.5 py-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedStageId === null}
          onClick={() => onSelectStage(null)}
          className={cn(
            "inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 lg:min-h-[28px]",
            selectedStageId === null
              ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--status-success-text)]"
              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          )}
        >
          <span>Tất cả</span>
          <span
            data-testid="stage-count-all"
            className="font-mono text-[11px] font-semibold tabular-nums"
          >
            {totalStageCount}
          </span>
        </button>

        {stagesWithCounts.map((stage) => {
          const isSelected = selectedStageId === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectStage(stage.id)}
              className={cn(
                "inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 lg:min-h-[28px]",
                isSelected
                  ? getStageActiveClass(stage.stageType)
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              )}
            >
              <span className="max-w-[140px] truncate">{stage.name}</span>
              <span
                data-testid={`stage-count-${stage.id}`}
                className="font-mono text-[11px] font-semibold tabular-nums"
              >
                {stage.applicantCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Applicant Cards */}
      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-default)]">
        {applicants.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <Users
              className="h-7 w-7 text-[var(--text-muted)]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t("ats.emptyApplicants")}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Thử đổi vòng tuyển dụng hoặc xóa bộ lọc tìm kiếm.
            </p>
          </div>
        ) : (
          applicants.map((applicant) => {
            const isSelected = applicant.id === selectedAppId;
            const isUnviewed = applicant.firstViewedAt === null;
            return (
              <button
                key={applicant.id}
                type="button"
                onClick={() => onSelectApplicant(applicant.id)}
                aria-current={isSelected ? "true" : undefined}
                className={cn(
                  "flex w-full min-h-[44px] cursor-pointer flex-col gap-1.5 px-3 py-3 text-left transition-colors duration-150 2xl:px-3.5",
                  isSelected
                    ? "border-l-2 border-l-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/70"
                    : "border-l-2 border-l-transparent bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]/60"
                )}
              >
                <div className="flex w-full min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isUnviewed ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]"
                        title="Chưa xem hồ sơ"
                        aria-label="Chưa xem hồ sơ"
                      />
                    ) : null}
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {applicant.candidateName}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {formatShortDate(applicant.createdAt)}
                  </span>
                </div>

                {applicant.candidateHeadline ? (
                  <p className="w-full truncate text-xs text-[var(--text-secondary)]">
                    {applicant.candidateHeadline}
                  </p>
                ) : (
                  <p className="w-full truncate text-xs text-[var(--text-muted)]">
                    {applicant.candidateEmail}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Badge
                    variant={applicant.source === "talent_invite" ? "sky" : "outline"}
                    className="px-2 py-0 text-[11px]"
                  >
                    {applicant.source === "talent_invite" ? (
                      <>
                        <Sparkles className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("ats.sourceTalentInvite")}</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("ats.sourceDirect")}</span>
                      </>
                    )}
                  </Badge>

                  {applicant.currentStageName ? (
                    <Badge
                      variant={getStageBadgeVariant(applicant.currentStageType)}
                      className="max-w-[130px] truncate px-2 py-0 text-[11px]"
                    >
                      {applicant.currentStageName}
                    </Badge>
                  ) : null}

                  {applicant.lifecycleState !== "active" ? (
                    <Badge
                      variant={LIFECYCLE_BADGE_VARIANT[applicant.lifecycleState]}
                      className="px-2 py-0 text-[11px]"
                    >
                      {t(LIFECYCLE_LABEL_KEY[applicant.lifecycleState])}
                    </Badge>
                  ) : null}

                  {applicant.knockoutFailed ? (
                    <Badge variant="danger" className="px-2 py-0 text-[11px]">
                      <AlertTriangle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t("ats.knockoutFailedBadge")}</span>
                    </Badge>
                  ) : null}

                  {applicant.interviewRoundsCount > 0 ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      <Calendar className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      {applicant.interviewRoundsCount} PV
                    </span>
                  ) : null}

                  {applicant.pendingOfferId ? (
                    <Badge variant="coral" className="px-2 py-0 text-[11px]">
                      <FileCheck2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Offer</span>
                    </Badge>
                  ) : null}
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
