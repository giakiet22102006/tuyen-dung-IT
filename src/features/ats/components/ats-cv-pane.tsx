"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Info,
  Mail,
  PanelRightOpen,
  Phone,
  Sparkles,
  UserX,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { ApplicationLifecycleState, OrgRole } from "@/db/schema";
import {
  moveApplicationStageAction,
  rejectApplicationAction,
} from "@/features/ats/applicants/actions";
import type { WorkspaceApplicationDetail } from "@/features/ats/applicants/queries";
import {
  REJECTION_REASON_CODES,
  REJECTION_REASON_LABELS,
  type RejectionReasonCode,
} from "@/lib/constants";
import { t, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface AtsCvPaneProps {
  orgSlug: string;
  memberRole: OrgRole;
  application: WorkspaceApplicationDetail | null;
  onApplicationMutated: () => void | Promise<void>;
  onOpenRightRail?: () => void;
  onBackToList?: () => void;
}

const MAX_REJECTION_NOTE_LENGTH = 1000;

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

function formatScreeningAnswer(answer: string | number | boolean | null): string {
  if (answer === null || answer === undefined) {
    return "Chưa trả lời";
  }
  if (typeof answer === "boolean") {
    return answer ? "Có" : "Không";
  }
  return String(answer);
}

export function AtsCvPane({
  orgSlug,
  memberRole,
  application,
  onApplicationMutated,
  onOpenRightRail,
  onBackToList,
}: AtsCvPaneProps) {
  const [stageOverride, setStageOverride] = React.useState<string | null>(null);
  const [stageBusy, setStageBusy] = React.useState(false);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [rejectReason, setRejectReason] = React.useState<RejectionReasonCode | "">("");
  const [rejectNote, setRejectNote] = React.useState("");
  const [rejectError, setRejectError] = React.useState<string | null>(null);
  const [rejectBusy, setRejectBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const selectedStageId = stageOverride ?? application?.currentStageId ?? "";

  if (!application) {
    return (
      <section
        aria-label="Chi tiết hồ sơ ứng viên"
        className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] p-8 text-center"
      >
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
          <FileText className="h-6 w-6" strokeWidth={1.5} aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Chọn một ứng viên để xem hồ sơ chi tiết
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Xem trực tiếp CV PDF bất biến, câu trả lời sàng lọc và thao tác tuyển dụng tại đây.
          </p>
        </div>
      </section>
    );
  }

  const isHiringManager = memberRole === "hiring_manager";
  const canMutateStage = !isHiringManager && application.permissions.canMoveStage;
  const canReject = !isHiringManager && application.permissions.canReject;
  const movableStages = application.stages.filter(
    (s) => s.stageType !== "hired" && s.stageType !== "rejected" && s.stageType !== "withdrawn"
  );
  const cvUrl = application.cvSnapshotUrl
    ? application.cvSnapshotUrl
    : `/api/workspace/${orgSlug}/applications/${application.id}/cv`;

  const handleStageChange = async (nextStageId: string) => {
    if (!nextStageId || nextStageId === application.currentStageId) {
      return;
    }
    setFeedback(null);
    setStageBusy(true);
    setStageOverride(nextStageId);
    try {
      const res = await moveApplicationStageAction(orgSlug, {
        applicationId: application.id,
        targetStageId: nextStageId,
      });
      if (!res.ok) {
        setStageOverride(null);
        setFeedback({ type: "error", message: res.error });
        return;
      }
      setFeedback({
        type: "success",
        message: `Đã chuyển ứng viên sang vòng "${res.data.toStageName}".`,
      });
      await onApplicationMutated();
    } finally {
      setStageBusy(false);
    }
  };

  const handleRejectSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setRejectError(null);

    if (!rejectReason) {
      setRejectError("Vui lòng chọn lý do từ chối.");
      return;
    }
    if (rejectNote.trim().length > MAX_REJECTION_NOTE_LENGTH) {
      setRejectError("Ghi chú từ chối gửi ứng viên tối đa 1.000 ký tự.");
      return;
    }

    setRejectBusy(true);
    try {
      const res = await rejectApplicationAction(orgSlug, {
        applicationId: application.id,
        rejectionReasonCode: rejectReason,
        rejectionNotePlain: rejectNote.trim() || null,
      });
      if (!res.ok) {
        setRejectError(res.error);
        return;
      }
      setRejectOpen(false);
      setRejectReason("");
      setRejectNote("");
      setFeedback({
        type: "success",
        message: "Đã từ chối hồ sơ ứng viên và cập nhật tiến trình.",
      });
      await onApplicationMutated();
    } finally {
      setRejectBusy(false);
    }
  };

  return (
    <section
      aria-label="Chi tiết hồ sơ ứng viên"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      {/* Candidate Header & Quick Actions */}
      <div className="shrink-0 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              {onBackToList ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onBackToList}
                  className="min-h-[40px] lg:hidden"
                >
                  <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("ats.backToList")}</span>
                </Button>
              ) : null}

              <h2 className="truncate text-lg font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                {application.candidate.name}
              </h2>

              <Badge variant={LIFECYCLE_BADGE_VARIANT[application.lifecycleState]}>
                {t(LIFECYCLE_LABEL_KEY[application.lifecycleState])}
              </Badge>

              {application.knockoutFailed ? (
                <Badge variant="danger">
                  <AlertTriangle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("ats.knockoutFailedBadge")}</span>
                </Badge>
              ) : null}
            </div>

            {application.candidate.headline ? (
              <p className="text-sm text-[var(--text-secondary)]">
                {application.candidate.headline}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                {application.candidate.email}
              </span>
              {application.candidate.phone ? (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Phone className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {application.candidate.phone}
                </span>
              ) : null}
              {application.candidate.yearsOfExperience !== null ? (
                <span className="font-mono tabular-nums">
                  {application.candidate.yearsOfExperience} năm kinh nghiệm
                </span>
              ) : null}
              {application.candidate.githubUrl ? (
                <a
                  href={application.candidate.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                >
                  <Globe className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                  GitHub
                </a>
              ) : null}
              {application.candidate.linkedinUrl ? (
                <a
                  href={application.candidate.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                >
                  <Globe className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                  LinkedIn
                </a>
              ) : null}
            </div>
          </div>

          {/* Right-side controls */}
          <div className="flex flex-wrap items-center gap-2">
            {!isHiringManager ? (
              <>
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="ats-stage-select" className="sr-only">
                    {t("ats.moveStageLabel")}
                  </Label>
                  <select
                    id="ats-stage-select"
                    aria-label={t("ats.moveStageLabel")}
                    value={selectedStageId}
                    disabled={!canMutateStage || stageBusy}
                    onChange={(event) => void handleStageChange(event.target.value)}
                    className="h-9 min-h-[40px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 xl:min-h-[36px]"
                  >
                    {movableStages.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stage.name}
                      </option>
                    ))}
                  </select>
                </div>

                {canReject ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => setRejectOpen(true)}
                    className="min-h-[40px] xl:min-h-[36px]"
                  >
                    <UserX className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t("ats.rejectAction")}</span>
                  </Button>
                ) : null}
              </>
            ) : null}

            {onOpenRightRail ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenRightRail}
                className="min-h-[40px] xl:hidden"
              >
                <PanelRightOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t("ats.openActionRail")}</span>
              </Button>
            ) : null}
          </div>
        </div>

        {isHiringManager ? (
          <div
            role="status"
            data-testid="hm-readonly-notice"
            className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]"
          >
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t("ats.hiringManagerReadOnlyNotice")}</span>
          </div>
        ) : null}

        {feedback ? (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={cn(
              "mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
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
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="flex flex-col gap-5">
          {application.lifecycleState === "rejected" && application.rejectionReasonLabel ? (
            <div className="rounded-xl border border-[var(--status-danger)]/30 bg-[var(--status-danger-soft)] p-3.5 text-sm text-[var(--status-danger-text)]">
              <p className="font-semibold">
                Hồ sơ đã bị từ chối — {application.rejectionReasonLabel}
              </p>
              {application.rejectionNotePlain ? (
                <p className="mt-1 whitespace-pre-wrap text-xs">{application.rejectionNotePlain}</p>
              ) : null}
            </div>
          ) : null}

          {/* Embedded PDF Viewer */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <FileText
                  className="h-4 w-4 text-[var(--accent-primary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <CardTitle className="text-sm">{t("ats.cvSnapshotTitle")}</CardTitle>
                <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                  v{application.cvVersionNo}
                </Badge>
              </div>

              {application.hasCvSnapshot ? (
                <div className="flex items-center gap-2">
                  <a
                    href={cvUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t("ats.openCvNewTab")}</span>
                  </a>
                  <a
                    href={cvUrl}
                    download={application.cvSnapshotFilename ?? `cv-v${application.cvVersionNo}.pdf`}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                    aria-label="Tải xuống CV PDF"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="pt-0">
              {application.hasCvSnapshot ? (
                <iframe
                  src={cvUrl}
                  title={`CV PDF - ${application.candidate.name}`}
                  className="h-[520px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 py-10 text-center">
                  <FileText
                    className="h-6 w-6 text-[var(--text-muted)]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Bản CV snapshot không còn khả dụng
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Tệp CV có thể đã được dọn tự động sau thời hạn lưu trữ theo Luật 91/2025/QH15.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Screening Questions & Answers */}
          {application.screeningAnswers.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">{t("ats.screeningAnswersTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 pt-0">
                {application.screeningAnswers.map((item) => (
                  <div
                    key={item.questionId}
                    className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {item.questionText}
                      </p>
                      {item.isKnockout ? (
                        item.passedKnockout === false ? (
                          <Badge variant="danger">
                            <AlertTriangle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("ats.knockoutFailedBadge")}</span>
                          </Badge>
                        ) : (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            <span>{t("ats.knockoutPassedBadge")}</span>
                          </Badge>
                        )
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                      Trả lời:{" "}
                      <span className="font-medium text-[var(--text-primary)]">
                        {formatScreeningAnswer(item.answer)}
                      </span>
                    </p>
                    {item.isKnockout && item.knockoutExpectedAnswer ? (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Đáp án kỳ vọng: {item.knockoutExpectedAnswer}
                      </p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Cover Letter */}
          {application.coverLetter ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{t("ats.coverLetterTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                  {application.coverLetter}
                </p>
              </CardContent>
            </Card>
          ) : null}

          {/* M5 Placeholder Card: AI Screening Summary & 5-Question Interview Kit */}
          <Card className="border-[var(--border-default)] bg-[var(--bg-subtle)]/70">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <CardTitle className="text-sm">{t("ats.aiPlaceholderTitle")}</CardTitle>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  Milestone 5
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {t("ats.aiPlaceholderDescription")}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Reject Dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("ats.rejectDialogTitle")}</DialogTitle>
            <DialogDescription>{t("ats.rejectConfirmNote")}</DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleRejectSubmit(e)} className="mt-4 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reject-reason-select">{t("ats.rejectReasonLabel")}</Label>
              <select
                id="reject-reason-select"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value as RejectionReasonCode | "")}
                className="h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                <option value="">-- Chọn lý do từ chối --</option>
                {REJECTION_REASON_CODES.map((code) => (
                  <option key={code} value={code}>
                    {REJECTION_REASON_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="reject-note-textarea">{t("ats.rejectNoteLabel")}</Label>
                <span
                  className={cn(
                    "font-mono text-xs tabular-nums",
                    rejectNote.trim().length > MAX_REJECTION_NOTE_LENGTH
                      ? "text-[var(--status-danger)]"
                      : "text-[var(--text-muted)]"
                  )}
                >
                  {rejectNote.trim().length}/{MAX_REJECTION_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                id="reject-note-textarea"
                rows={4}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder={t("ats.rejectNotePlaceholder")}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            {rejectError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger-soft)] p-3 text-xs text-[var(--status-danger-text)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{rejectError}</span>
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={rejectBusy}
                onClick={() => setRejectOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" variant="destructive" disabled={rejectBusy}>
                {t("ats.rejectAction")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
