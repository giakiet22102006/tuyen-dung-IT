"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Lock,
  MapPin,
  Pause,
  Pencil,
  Play,
  Send,
  Users,
  XCircle,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { JobLevel, JobStatus, WorkingForm } from "@/db/schema/jobs";
import { formatSalaryDisplay } from "@/features/salary/calculator-2026";
import {
  closeWorkspaceJobAction,
  pauseWorkspaceJobAction,
  publishWorkspaceJobAction,
  resumeWorkspaceJobAction,
} from "@/features/workspace/jobs/actions";
import type {
  WorkspaceJobListItem,
  WorkspaceQuotaUsage,
} from "@/features/workspace/jobs/service";
import { t, type MessageKey } from "@/lib/i18n";
import { formatCityLabel } from "@/lib/locations";
import { cn } from "@/lib/utils";

export interface WorkspaceJobsTableProps {
  orgSlug: string;
  jobs: readonly WorkspaceJobListItem[];
  quota: WorkspaceQuotaUsage;
  canWrite: boolean;
}

type StatusTabKey = "all" | "published" | "pending_moderation" | "draft" | "paused" | "closed";

const CLOSED_STATUSES = new Set<JobStatus>([
  "closed_filled",
  "closed_expired",
  "closed_manual",
  "rejected_moderation",
]);

const STATUS_BADGE_VARIANT: Record<JobStatus, BadgeProps["variant"]> = {
  published: "success",
  pending_moderation: "warning",
  draft: "outline",
  paused: "secondary",
  closed_filled: "secondary",
  closed_expired: "secondary",
  closed_manual: "secondary",
  rejected_moderation: "danger",
};

const STATUS_LABEL_KEYS: Record<JobStatus, MessageKey> = {
  draft: "jobs.statuses.draft",
  pending_moderation: "jobs.statuses.pending_moderation",
  published: "jobs.statuses.published",
  paused: "jobs.statuses.paused",
  closed_filled: "jobs.statuses.closed_filled",
  closed_expired: "jobs.statuses.closed_expired",
  closed_manual: "jobs.statuses.closed_manual",
  rejected_moderation: "jobs.statuses.rejected_moderation",
};

const LEVEL_LABEL_KEYS: Record<JobLevel, MessageKey> = {
  intern: "jobs.levels.intern",
  fresher: "jobs.levels.fresher",
  junior: "jobs.levels.junior",
  middle: "jobs.levels.middle",
  senior: "jobs.levels.senior",
  lead: "jobs.levels.lead",
  manager: "jobs.levels.manager",
};

const WORKING_FORM_LABEL_KEYS: Record<WorkingForm, MessageKey> = {
  onsite: "jobs.workingForms.onsite",
  hybrid: "jobs.workingForms.hybrid",
  remote: "jobs.workingForms.remote",
};

const STATUS_TABS: readonly { key: StatusTabKey; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "published", label: "Đang hiển thị" },
  { key: "pending_moderation", label: "Chờ duyệt" },
  { key: "draft", label: "Bản nháp" },
  { key: "paused", label: "Tạm dừng" },
  { key: "closed", label: "Đã đóng / Từ chối" },
];

function matchesTab(status: JobStatus, tab: StatusTabKey): boolean {
  if (tab === "all") {
    return true;
  }
  if (tab === "closed") {
    return CLOSED_STATUSES.has(status);
  }
  return status === tab;
}

export function WorkspaceJobsTable({
  orgSlug,
  jobs: initialJobs,
  quota,
  canWrite,
}: WorkspaceJobsTableProps) {
  const router = useRouter();
  const [statusOverrides, setStatusOverrides] = React.useState<
    Record<
      string,
      { status: JobStatus; pausedByEmployer: boolean; moderationReason?: string | null }
    >
  >({});
  const [activeTab, setActiveTab] = React.useState<StatusTabKey>("all");
  const [pendingJobId, setPendingJobId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const jobsList = React.useMemo(
    () =>
      initialJobs.map((item) => {
        const override = statusOverrides[item.id];
        if (!override) {
          return item;
        }
        return {
          ...item,
          status: override.status,
          pausedByEmployer: override.pausedByEmployer,
          moderationReason:
            override.moderationReason !== undefined
              ? override.moderationReason
              : item.moderationReason,
        };
      }),
    [initialJobs, statusOverrides]
  );

  const tabCounts = React.useMemo(() => {
    const counts: Record<StatusTabKey, number> = {
      all: jobsList.length,
      published: 0,
      pending_moderation: 0,
      draft: 0,
      paused: 0,
      closed: 0,
    };
    for (const job of jobsList) {
      if (job.status === "published") counts.published += 1;
      else if (job.status === "pending_moderation") counts.pending_moderation += 1;
      else if (job.status === "draft") counts.draft += 1;
      else if (job.status === "paused") counts.paused += 1;
      else if (CLOSED_STATUSES.has(job.status)) counts.closed += 1;
    }
    return counts;
  }, [jobsList]);

  const visibleJobs = React.useMemo(
    () => jobsList.filter((job) => matchesTab(job.status, activeTab)),
    [jobsList, activeTab]
  );

  const activePct =
    quota.activeJobsLimit > 0
      ? Math.min(100, Math.round((quota.activeJobsUsed / quota.activeJobsLimit) * 100))
      : 0;
  const monthlyPct =
    quota.monthlyPublishesCap > 0
      ? Math.min(100, Math.round((quota.monthlyPublishesUsed / quota.monthlyPublishesCap) * 100))
      : 0;

  const updateJobStatusLocal = (
    jobId: string,
    nextStatus: JobStatus,
    pausedByEmployer: boolean,
    moderationReason?: string | null
  ) => {
    setStatusOverrides((prev) => ({
      ...prev,
      [jobId]: {
        status: nextStatus,
        pausedByEmployer,
        moderationReason,
      },
    }));
  };

  const handlePublish = async (job: WorkspaceJobListItem) => {
    setFeedback(null);
    setPendingJobId(job.id);
    try {
      const res = await publishWorkspaceJobAction(orgSlug, job.id);
      if (!res.ok) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      updateJobStatusLocal(job.id, res.result.status, false, res.result.moderationReason);
      setFeedback({
        type: "success",
        message:
          res.result.status === "published"
            ? `Đã xuất bản tin "${job.title}".`
            : `Tin "${job.title}" đã được gửi vào hàng đợi kiểm duyệt Admin.`,
      });
      router.refresh();
    } finally {
      setPendingJobId(null);
    }
  };

  const handlePause = async (job: WorkspaceJobListItem) => {
    setFeedback(null);
    setPendingJobId(job.id);
    try {
      const res = await pauseWorkspaceJobAction(orgSlug, job.id);
      if (!res.ok) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      updateJobStatusLocal(job.id, res.result.status, res.result.pausedByEmployer);
      setFeedback({ type: "success", message: `Đã tạm dừng tin "${job.title}".` });
      router.refresh();
    } finally {
      setPendingJobId(null);
    }
  };

  const handleResume = async (job: WorkspaceJobListItem) => {
    setFeedback(null);
    setPendingJobId(job.id);
    try {
      const res = await resumeWorkspaceJobAction(orgSlug, job.id);
      if (!res.ok) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      updateJobStatusLocal(job.id, res.result.status, res.result.pausedByEmployer);
      setFeedback({ type: "success", message: `Đã mở lại tin "${job.title}".` });
      router.refresh();
    } finally {
      setPendingJobId(null);
    }
  };

  const handleClose = async (job: WorkspaceJobListItem) => {
    setFeedback(null);
    setPendingJobId(job.id);
    try {
      const res = await closeWorkspaceJobAction(orgSlug, job.id);
      if (!res.ok) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      updateJobStatusLocal(job.id, res.result.status, res.result.pausedByEmployer);
      setFeedback({ type: "success", message: `Đã đóng tin "${job.title}".` });
      router.refresh();
    } finally {
      setPendingJobId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Briefcase
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("jobs.quotaTitle")}</span>
            </div>
            <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {quota.activeJobsUsed}/{quota.activeJobsLimit} tin đang mở ·{" "}
              {quota.monthlyPublishesUsed}/{quota.monthlyPublishesCap} lượt đăng / 30 ngày
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Tin đang mở</span>
                <span className="font-mono tabular-nums">
                  {quota.activeJobsUsed}/{quota.activeJobsLimit}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Hạn mức tin đang mở"
                aria-valuenow={quota.activeJobsUsed}
                aria-valuemin={0}
                aria-valuemax={quota.activeJobsLimit}
                className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-colors duration-200",
                    activePct >= 100 ? "bg-[var(--status-warning)]" : "bg-[var(--accent-primary)]"
                  )}
                  style={{ width: `${activePct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Lượt đăng mới (30 ngày)
                </span>
                <span className="font-mono tabular-nums">
                  {quota.monthlyPublishesUsed}/{quota.monthlyPublishesCap}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Hạn mức lượt đăng 30 ngày"
                aria-valuenow={quota.monthlyPublishesUsed}
                aria-valuemin={0}
                aria-valuemax={quota.monthlyPublishesCap}
                className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-colors duration-200",
                    monthlyPct >= 100 ? "bg-[var(--status-warning)]" : "bg-[var(--accent-primary)]"
                  )}
                  style={{ width: `${monthlyPct}%` }}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {feedback ? (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={cn(
            "flex items-start gap-2.5 rounded-xl border p-3.5 text-sm",
            feedback.type === "error"
              ? "border-[var(--status-danger)]/30 bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]"
              : "border-[var(--status-success)]/30 bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
          )}
        >
          {feedback.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Lọc tin theo trạng thái"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] pb-3"
      >
        {STATUS_TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150",
                isSelected
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              <span>{tab.label}</span>
              <span className="rounded-full bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-primary)]">
                {tabCounts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {visibleJobs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <Briefcase className="h-8 w-8 text-[var(--text-muted)]" strokeWidth={1.5} aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Chưa có tin tuyển dụng nào trong mục này
            </p>
            <p className="max-w-md text-xs text-[var(--text-muted)]">
              {canWrite
                ? "Tạo tin tuyển dụng mới để bắt đầu tiếp nhận hồ sơ từ cộng đồng IT."
                : "Bạn sẽ thấy các tin tuyển dụng được phân công làm Hiring Manager tại đây."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]">
                <th className="px-4 py-3">Vị trí tuyển dụng</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Mức lương</th>
                <th className="px-4 py-3">Hồ sơ / Tuyển</th>
                {canWrite ? <th className="px-4 py-3 text-right">Thao tác</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {visibleJobs.map((job) => {
                const salary = formatSalaryDisplay({
                  salaryCurrency: job.salaryCurrency,
                  salaryType: job.salaryType,
                  salaryMin: job.salaryMin,
                  salaryMax: job.salaryMax,
                  isNegotiable: job.isNegotiable,
                });
                const isBusy = pendingJobId === job.id;
                const canPublish = job.status === "draft" || job.status === "rejected_moderation";
                const canPause = job.status === "published";
                const canResume = job.status === "paused";
                const canClose =
                  job.status === "published" ||
                  job.status === "paused" ||
                  job.status === "pending_moderation";

                return (
                  <tr
                    key={job.id}
                    className="transition-colors duration-150 hover:bg-[var(--bg-subtle)]/40"
                  >
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {job.title}
                          </span>
                          {job.roleEditLocked ? (
                            <span
                              title={t("jobs.roleLockNotice")}
                              className="inline-flex items-center text-[var(--status-warning)]"
                            >
                              <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span className="sr-only">Đã khóa tiêu đề và cấp bậc</span>
                            </span>
                          ) : null}
                          {job.status === "published" ? (
                            <Link
                              href={`/jobs/${job.slug}`}
                              className="inline-flex items-center text-xs text-[var(--accent-primary)] hover:underline"
                              aria-label={`Xem trang công khai của ${job.title}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                          <span>{t(LEVEL_LABEL_KEYS[job.level])}</span>
                          <span>·</span>
                          <span>{t(WORKING_FORM_LABEL_KEYS[job.workingForm])}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            {formatCityLabel(job.citySlug)}
                          </span>
                        </div>
                        {job.moderationReason ? (
                          <p className="mt-0.5 text-xs text-[var(--status-warning-text)]">
                            Ghi chú kiểm duyệt: {job.moderationReason}
                          </p>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <Badge variant={STATUS_BADGE_VARIANT[job.status]}>
                        {t(STATUS_LABEL_KEYS[job.status])}
                      </Badge>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="font-mono text-sm font-medium text-[var(--text-primary)] tabular-nums">
                        {salary.primaryText}
                      </div>
                      {salary.typeLabel ? (
                        <div className="text-xs text-[var(--text-muted)]">{salary.typeLabel}</div>
                      ) : null}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="font-mono text-sm text-[var(--text-primary)] tabular-nums">
                        {job.applicationsCount} hồ sơ
                      </div>
                      <div className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        Tuyển {job.hiredCount}/{job.headcount}
                      </div>
                      <Link
                        href={`/workspace/${orgSlug}/jobs/${job.id}/ats`}
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "mt-2 h-7 px-2.5 text-xs"
                        )}
                      >
                        <Users className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("ats.openAtsAction")}</span>
                      </Link>
                    </td>

                    {canWrite ? (
                      <td className="px-4 py-3.5 align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Link
                            href={`/workspace/${orgSlug}/jobs/${job.id}/edit`}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Sửa</span>
                          </Link>

                          {canPublish ? (
                            <Button
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void handlePublish(job)}
                            >
                              <Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>{t("jobs.publishJob")}</span>
                            </Button>
                          ) : null}

                          {canPause ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => void handlePause(job)}
                            >
                              <Pause className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>{t("jobs.pauseJob")}</span>
                            </Button>
                          ) : null}

                          {canResume ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => void handleResume(job)}
                            >
                              <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>{t("jobs.resumeJob")}</span>
                            </Button>
                          ) : null}

                          {canClose ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => void handleClose(job)}
                              className="text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger-text)]"
                            >
                              <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>{t("jobs.closeJob")}</span>
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
