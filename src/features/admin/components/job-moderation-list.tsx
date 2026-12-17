"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  EyeOff,
  Info,
  MapPin,
  PauseCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  adminHideJobAction,
  adminRestoreJobAction,
  approveJobModerationAction,
  rejectJobModerationAction,
  type AdminActionResult,
} from "@/features/admin/actions";
import type { AdminJobListItem, AdminJobScamSummary } from "@/features/admin/queries";
import type { JobStatusFilter } from "@/features/admin/schemas";
import { formatSalaryDisplay } from "@/features/salary/calculator-2026";
import type { JobStatus } from "@/db/schema";
import { t } from "@/lib/i18n";
import { formatCityLabel } from "@/lib/locations";
import { cn } from "@/lib/utils";

export interface JobModerationListProps {
  jobs: AdminJobListItem[];
  activeStatus: NonNullable<JobStatusFilter>;
  pendingCount: number;
}

type JobReasonMode = "reject" | "hide";

interface JobReasonDraft {
  jobId: string;
  mode: JobReasonMode;
  value: string;
  error: string | null;
}

interface RowFeedback {
  type: "success" | "error";
  message: string;
}

const JOB_FILTER_TABS: ReadonlyArray<{
  value: NonNullable<JobStatusFilter>;
  label: string;
}> = [
  { value: "pending_moderation", label: "Chờ duyệt" },
  { value: "published", label: "Đang hiển thị" },
  { value: "paused", label: "Đang tạm dừng" },
  { value: "rejected_moderation", label: "Bị từ chối" },
  { value: "all", label: "Tất cả" },
];

const DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function formatShortDate(date: Date | string | null): string {
  if (!date) {
    return "Không giới hạn";
  }
  const parsed = date instanceof Date ? date : new Date(date);
  return Number.isNaN(parsed.getTime()) ? "—" : DATE_FORMATTER.format(parsed);
}

function getJobStatusVariant(
  status: JobStatus
): "warning" | "success" | "danger" | "secondary" | "outline" {
  switch (status) {
    case "pending_moderation":
      return "warning";
    case "published":
      return "success";
    case "rejected_moderation":
      return "danger";
    case "paused":
      return "outline";
    default:
      return "secondary";
  }
}

function getScamBadgeInfo(assessment: AdminJobScamSummary): {
  variant: "danger" | "warning" | "success" | "outline";
  label: string;
} {
  switch (assessment.riskLevel) {
    case "high":
      return { variant: "danger", label: `Rủi ro lừa đảo: ${t("moderation.scamRiskHigh")}` };
    case "medium":
      return { variant: "warning", label: `Rủi ro lừa đảo: ${t("moderation.scamRiskMedium")}` };
    case "low":
      return { variant: "success", label: `Rủi ro lừa đảo: ${t("moderation.scamRiskLow")}` };
    default:
      return { variant: "outline", label: "Chưa có điểm rủi ro" };
  }
}

export function JobModerationList({
  jobs,
  activeStatus,
  pendingCount,
}: JobModerationListProps) {
  const router = useRouter();
  const [busyJobId, setBusyJobId] = React.useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = React.useState<JobReasonDraft | null>(null);
  const [feedbackByJob, setFeedbackByJob] = React.useState<Record<string, RowFeedback>>({});

  async function executeAction(
    jobId: string,
    runner: () => Promise<AdminActionResult>,
    successMessage: string
  ) {
    setBusyJobId(jobId);
    try {
      const result = await runner();
      if (!result.ok) {
        setFeedbackByJob((prev) => ({
          ...prev,
          [jobId]: { type: "error", message: result.error },
        }));
        return;
      }

      setReasonDraft((prev) => (prev?.jobId === jobId ? null : prev));
      setFeedbackByJob((prev) => ({
        ...prev,
        [jobId]: { type: "success", message: successMessage },
      }));
      router.refresh();
    } finally {
      setBusyJobId(null);
    }
  }

  function handleOpenReasonForm(jobId: string, mode: JobReasonMode) {
    setReasonDraft({ jobId, mode, value: "", error: null });
  }

  async function handleConfirmReason() {
    if (!reasonDraft) {
      return;
    }
    const trimmed = reasonDraft.value.trim();
    if (trimmed.length < 3) {
      setReasonDraft({
        ...reasonDraft,
        error: "Vui lòng nhập lý do tối thiểu 3 ký tự.",
      });
      return;
    }

    if (reasonDraft.mode === "reject") {
      await executeAction(
        reasonDraft.jobId,
        () => rejectJobModerationAction({ jobId: reasonDraft.jobId, reason: trimmed }),
        "Đã từ chối tin tuyển dụng và thông báo tới doanh nghiệp."
      );
      return;
    }

    await executeAction(
      reasonDraft.jobId,
      () => adminHideJobAction({ jobId: reasonDraft.jobId, reason: trimmed }),
      "Đã tạm ẩn tin tuyển dụng khỏi danh sách công khai."
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-[var(--accent-primary)]/20 bg-[var(--accent-primary-soft)] px-4 py-3 text-sm text-[var(--text-primary)]"
      >
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <p>
          Khôi phục tin chỉ áp dụng cho tin bị Admin tạm ẩn còn hạn và chưa tuyển đủ; hệ thống từ
          chối mở lại tin có cờ <span className="font-mono text-xs">paused_by_employer</span>.
        </p>
      </div>

      <nav
        aria-label="Lọc trạng thái tin tuyển dụng"
        className="flex flex-wrap items-center gap-2 border-b border-[var(--border-default)] pb-3"
      >
        {JOB_FILTER_TABS.map((tab) => {
          const isActive = activeStatus === tab.value;
          return (
            <Link
              key={tab.value}
              href={`/admin/jobs?status=${tab.value}`}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150",
                isActive
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              <span>{tab.label}</span>
              {tab.value === "pending_moderation" ? (
                <span className="rounded-full bg-[var(--status-warning-soft)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--status-warning-text)] tabular-nums">
                  {pendingCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {jobs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <Briefcase
              className="h-8 w-8 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t("moderation.emptyQueue")}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Chuyển sang tab trạng thái khác để kiểm tra các tin tuyển dụng khác trong hệ thống.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {jobs.map((job) => {
            const salary = formatSalaryDisplay({
              salaryCurrency: job.salaryCurrency,
              salaryType: job.salaryType,
              salaryMin: job.salaryMin,
              salaryMax: job.salaryMax,
              isNegotiable: job.isNegotiable,
            });
            const scamBadge = job.scamAssessment ? getScamBadgeInfo(job.scamAssessment) : null;
            const isBusy = busyJobId === job.id;
            const activeReasonForm = reasonDraft?.jobId === job.id ? reasonDraft : null;
            const feedback = feedbackByJob[job.id];

            return (
              <Card key={job.id} className="transition-colors duration-150 hover:border-[var(--border-strong)]">
                <CardContent className="flex flex-col gap-4 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-[var(--text-primary)]">
                          {job.title}
                        </h2>
                        <Badge variant={getJobStatusVariant(job.status)}>
                          {t(`jobs.statuses.${job.status}`)}
                        </Badge>
                        {job.pausedByEmployer ? (
                          <Badge variant="warning">
                            <PauseCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>HR chủ động tạm dừng</span>
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                          <Building2 className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                          <span>{job.organization.name}</span>
                        </span>
                        <Badge
                          variant={
                            job.organization.verificationStatus === "verified" ? "success" : "outline"
                          }
                          className="text-[11px]"
                        >
                          {job.organization.verificationStatus === "verified" ? (
                            <ShieldCheck className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          ) : null}
                          <span>{t(`verification.statuses.${job.organization.verificationStatus}`)}</span>
                        </Badge>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                          <span>{formatCityLabel(job.citySlug)}</span>
                        </span>
                        <span>{t(`jobs.workingForms.${job.workingForm}`)}</span>
                        <span>{t(`jobs.levels.${job.level}`)}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                        <span className="font-mono font-semibold text-[var(--status-success-text)] tabular-nums">
                          {salary.primaryText}
                          {salary.typeLabel ? ` (${salary.typeLabel})` : ""}
                        </span>
                        <span className="font-mono tabular-nums">
                          Tuyển: {job.hiredCount}/{job.headcount}
                        </span>
                        <span className="font-mono tabular-nums">
                          Hạn nộp: {formatShortDate(job.deadlineAt)}
                        </span>
                      </div>

                      {scamBadge ? (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <Badge variant={scamBadge.variant}>
                            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>{scamBadge.label}</span>
                          </Badge>
                          {job.scamAssessment?.deterministicOverride ? (
                            <Badge variant="danger">
                              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>{t("moderation.deterministicOverrideBadge")}</span>
                            </Badge>
                          ) : null}
                          {job.scamAssessment?.matchedRules.length ? (
                            <span className="font-mono text-[11px] text-[var(--status-danger-text)]">
                              Quy tắc: {job.scamAssessment.matchedRules.join(", ")}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {job.status === "pending_moderation" || job.status === "rejected_moderation" ? (
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            executeAction(
                              job.id,
                              () => approveJobModerationAction({ jobId: job.id }),
                              "Đã phê duyệt tin tuyển dụng."
                            )
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t("moderation.approve")}</span>
                        </Button>
                      ) : null}

                      {job.status === "pending_moderation" ? (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={isBusy}
                          onClick={() => handleOpenReasonForm(job.id, "reject")}
                        >
                          <XCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t("moderation.reject")}</span>
                        </Button>
                      ) : null}

                      {job.status === "published" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleOpenReasonForm(job.id, "hide")}
                        >
                          <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t("moderation.hideJob")}</span>
                        </Button>
                      ) : null}

                      {job.status === "paused" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy || job.pausedByEmployer}
                          title={
                            job.pausedByEmployer
                              ? "Không thể khôi phục tin do HR chủ động tạm dừng"
                              : undefined
                          }
                          onClick={() =>
                            executeAction(
                              job.id,
                              () => adminRestoreJobAction({ jobId: job.id }),
                              "Đã khôi phục tin tuyển dụng về trạng thái đang hiển thị."
                            )
                          }
                        >
                          <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t("moderation.restoreJob")}</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {job.moderationReason || (job.scamAssessment?.reasons.length ?? 0) > 0 ? (
                    <div className="flex flex-col gap-1 rounded-lg border border-[var(--status-warning)]/25 bg-[var(--status-warning-soft)] px-3 py-2 text-xs text-[var(--status-warning-text)]">
                      {job.moderationReason ? (
                        <p>
                          <span className="font-semibold">Lý do kiểm duyệt: </span>
                          <span>{job.moderationReason}</span>
                        </p>
                      ) : null}
                      {job.scamAssessment?.reasons.length ? (
                        <p>
                          <span className="font-semibold">Phân tích an toàn: </span>
                          <span>{job.scamAssessment.reasons.join(" · ")}</span>
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {activeReasonForm ? (
                    <div className="flex flex-col gap-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3.5">
                      <Label htmlFor={`job-reason-${job.id}`}>
                        {t("moderation.reasonLabel")} (
                        {activeReasonForm.mode === "reject" ? "Từ chối tin" : "Tạm ẩn tin"})
                      </Label>
                      <Input
                        id={`job-reason-${job.id}`}
                        value={activeReasonForm.value}
                        onChange={(event) =>
                          setReasonDraft({
                            ...activeReasonForm,
                            value: event.target.value,
                            error: null,
                          })
                        }
                        placeholder={t("moderation.reasonPlaceholder")}
                        aria-invalid={activeReasonForm.error !== null}
                      />
                      {activeReasonForm.error ? (
                        <p
                          role="alert"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-danger)]"
                        >
                          <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{activeReasonForm.error}</span>
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant={activeReasonForm.mode === "reject" ? "destructive" : "default"}
                          disabled={isBusy}
                          onClick={handleConfirmReason}
                        >
                          <span>
                            {activeReasonForm.mode === "reject"
                              ? "Xác nhận từ chối"
                              : "Xác nhận ẩn tin"}
                          </span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => setReasonDraft(null)}
                        >
                          <span>{t("common.cancel")}</span>
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {feedback ? (
                    <p
                      role={feedback.type === "error" ? "alert" : "status"}
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs font-medium",
                        feedback.type === "error"
                          ? "text-[var(--status-danger)]"
                          : "text-[var(--status-success-text)]"
                      )}
                    >
                      {feedback.type === "error" ? (
                        <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{feedback.message}</span>
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
