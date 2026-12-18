"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Inbox,
  Loader2,
  MapPin,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { SalaryCurrency, SalaryType, TalentInviteStatus } from "@/db/schema";
import {
  acceptTalentInviteAction,
  declineTalentInviteAction,
} from "@/features/talent-pool/actions";
import type { CandidateTalentInviteItem } from "@/features/talent-pool/schemas";
import { getCompanyMonogramTone } from "@/lib/brand-color";
import { COOLDOWN_DAYS } from "@/lib/constants";
import { t } from "@/lib/i18n";
import { formatCityLabel } from "@/lib/locations";
import { cn } from "@/lib/utils";

export interface CandidateCvOption {
  id: string;
  label: string;
  originalFilename: string;
  isDefault: boolean;
  fileSizeBytes: number;
}

export interface CandidateInvitesListProps {
  initialInvites: readonly CandidateTalentInviteItem[];
  candidateCvs: readonly CandidateCvOption[];
}

function buildOrgMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "IT";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function getInviteStatusBadge(status: TalentInviteStatus): {
  label: string;
  variant: NonNullable<BadgeProps["variant"]>;
} {
  switch (status) {
    case "pending":
      return { label: t("invites.statuses.pending"), variant: "coral" };
    case "accepted":
      return { label: t("invites.statuses.accepted"), variant: "success" };
    case "declined":
      return { label: t("invites.statuses.declined"), variant: "danger" };
    case "expired":
      return { label: t("invites.statuses.expired"), variant: "secondary" };
    case "cancelled_by_employer":
      return { label: t("invites.statuses.cancelled"), variant: "outline" };
    case "cancelled_by_block":
      return { label: t("invites.statuses.cancelled_by_block"), variant: "danger" };
  }
}

function formatJobSalary(job: {
  isNegotiable: boolean;
  salaryCurrency: SalaryCurrency;
  salaryType: SalaryType;
  salaryMin: number | null;
  salaryMax: number | null;
}): string {
  if (job.isNegotiable || (job.salaryMin === null && job.salaryMax === null)) {
    return t("jobs.salaryNegotiable");
  }

  const typeLabel = job.salaryType === "net" ? "Net" : "Gross";
  if (job.salaryCurrency === "USD") {
    const fmt = (val: number) => `$${val.toLocaleString("en-US")}`;
    if (job.salaryMin !== null && job.salaryMax !== null) {
      return `${fmt(job.salaryMin)} – ${fmt(job.salaryMax)} (${typeLabel})`;
    }
    return job.salaryMin !== null
      ? `Từ ${fmt(job.salaryMin)} (${typeLabel})`
      : `Đến ${fmt(job.salaryMax ?? 0)} (${typeLabel})`;
  }

  const fmtVnd = (val: number) => {
    const millions = val / 1_000_000;
    const formatted = Number.isInteger(millions)
      ? String(millions)
      : millions.toFixed(1).replace(/\.0$/, "");
    return `${formatted} triệu`;
  };

  if (job.salaryMin !== null && job.salaryMax !== null) {
    return `${fmtVnd(job.salaryMin)} – ${fmtVnd(job.salaryMax)} VND (${typeLabel})`;
  }
  return job.salaryMin !== null
    ? `Từ ${fmtVnd(job.salaryMin)} VND (${typeLabel})`
    : `Đến ${fmtVnd(job.salaryMax ?? 0)} VND (${typeLabel})`;
}

function formatDateVn(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function computeDaysRemaining(expiresAt: Date | string): number {
  const date = typeof expiresAt === "string" ? new Date(expiresAt) : expiresAt;
  const diffMs = date.getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function CandidateInvitesList({
  initialInvites,
  candidateCvs,
}: CandidateInvitesListProps) {
  const router = useRouter();
  const [inviteOverrides, setInviteOverrides] = React.useState<
    Record<
      string,
      {
        status: TalentInviteStatus;
        resultingApplicationId?: string | null;
        respondedAt: Date;
      }
    >
  >({});

  const invites = React.useMemo(
    () =>
      initialInvites.map((item) => {
        const override = inviteOverrides[item.id];
        if (!override) {
          return item;
        }
        return {
          ...item,
          status: override.status,
          resultingApplicationId:
            override.resultingApplicationId !== undefined
              ? override.resultingApplicationId
              : item.resultingApplicationId,
          respondedAt: override.respondedAt,
        };
      }),
    [initialInvites, inviteOverrides]
  );

  // Accept dialog state
  const [acceptTarget, setAcceptTarget] = React.useState<CandidateTalentInviteItem | null>(null);
  const [selectedCvId, setSelectedCvId] = React.useState<string>(() => {
    const defaultCv = candidateCvs.find((cv) => cv.isDefault);
    return defaultCv?.id ?? candidateCvs[0]?.id ?? "";
  });
  const [pdplConsent, setPdplConsent] = React.useState(false);
  const [cvRetentionConsent, setCvRetentionConsent] = React.useState(false);
  const [coverLetter, setCoverLetter] = React.useState("");
  const [acceptError, setAcceptError] = React.useState<string | null>(null);
  const [isAccepting, startAcceptTransition] = React.useTransition();

  // Decline dialog state
  const [declineTarget, setDeclineTarget] = React.useState<CandidateTalentInviteItem | null>(null);
  const [declineError, setDeclineError] = React.useState<string | null>(null);
  const [isDeclining, startDeclineTransition] = React.useTransition();

  // Success banner state
  const [acceptedBanner, setAcceptedBanner] = React.useState<{
    applicationId: string;
    jobTitle: string;
    orgName: string;
  } | null>(null);

  function openAcceptDialog(invite: CandidateTalentInviteItem) {
    const defaultCv = candidateCvs.find((cv) => cv.isDefault);
    setSelectedCvId(defaultCv?.id ?? candidateCvs[0]?.id ?? "");
    setPdplConsent(false);
    setCvRetentionConsent(false);
    setCoverLetter("");
    setAcceptError(null);
    setAcceptTarget(invite);
  }

  function openDeclineDialog(invite: CandidateTalentInviteItem) {
    setDeclineError(null);
    setDeclineTarget(invite);
  }

  function handleAcceptSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!acceptTarget) {
      return;
    }
    if (!selectedCvId) {
      setAcceptError("Vui lòng chọn CV từ Kho CV trước khi đồng ý lời mời.");
      return;
    }
    if (!pdplConsent) {
      setAcceptError(
        "Bạn cần đồng ý chia sẻ thông tin liên hệ và CV theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15."
      );
      return;
    }

    setAcceptError(null);
    const currentInvite = acceptTarget;

    startAcceptTransition(async () => {
      const response = await acceptTalentInviteAction({
        inviteId: currentInvite.id,
        cvId: selectedCvId,
        pdplConsent: true,
        cvRetentionConsent,
        coverLetter: coverLetter.trim() || undefined,
      });

      if (!response.ok) {
        setAcceptError(response.error);
        return;
      }

      setInviteOverrides((prev) => ({
        ...prev,
        [currentInvite.id]: {
          status: "accepted",
          resultingApplicationId: response.result.applicationId,
          respondedAt: response.result.respondedAt,
        },
      }));
      setAcceptedBanner({
        applicationId: response.result.applicationId,
        jobTitle: currentInvite.job.title,
        orgName: currentInvite.organization.name,
      });
      setAcceptTarget(null);
      router.refresh();
    });
  }

  function handleDeclineConfirm() {
    if (!declineTarget) {
      return;
    }

    setDeclineError(null);
    const currentInvite = declineTarget;

    startDeclineTransition(async () => {
      const response = await declineTalentInviteAction(currentInvite.id);
      if (!response.ok) {
        setDeclineError(response.error);
        return;
      }

      setInviteOverrides((prev) => ({
        ...prev,
        [currentInvite.id]: {
          status: "declined",
          respondedAt: response.result.respondedAt,
        },
      }));
      setDeclineTarget(null);
      router.refresh();
    });
  }

  const canConfirmAccept =
    !isAccepting && candidateCvs.length > 0 && selectedCvId.length > 0 && pdplConsent;

  return (
    <div className="flex flex-col gap-5">
      {acceptedBanner ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-[var(--status-success)]/30 bg-[var(--status-success-soft)] p-4 text-sm text-[var(--status-success-text)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <p className="font-semibold">
                Đã chấp nhận lời mời từ {acceptedBanner.orgName} cho vị trí {acceptedBanner.jobTitle}.
              </p>
              <p className="mt-0.5 text-xs opacity-90">
                Đơn ứng tuyển của bạn đã được tạo với bản chụp CV bất biến và thông tin liên hệ đã
                được mở cho doanh nghiệp.
              </p>
            </div>
          </div>
          <Link
            href={`/candidate/applications/${acceptedBanner.applicationId}`}
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            <span>Xem đơn ứng tuyển</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {invites.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
              <Inbox className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {t("invites.emptyTitle")}
              </h2>
              <p className="mt-1 max-w-md text-sm text-[var(--text-secondary)]">
                {t("invites.emptyDescription")}
              </p>
            </div>
            <Link
              href="/candidate/profile"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <span>Cập nhật Hồ sơ IT</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {invites.map((invite) => {
            const statusBadge = getInviteStatusBadge(invite.status);
            const daysRemaining = computeDaysRemaining(invite.expiresAt);
            const expiryDateLabel = formatDateVn(invite.expiresAt);
            const salaryLabel = formatJobSalary(invite.job);
            const monogramTone = getCompanyMonogramTone(
              invite.organization.slug || invite.organization.name,
            );

            return (
              <Card key={invite.id} data-testid={`candidate-invite-card-${invite.id}`}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={cn(
                          "mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border font-mono text-xs font-semibold",
                          invite.organization.logoUrl
                            ? "border-[var(--border-default)] bg-[var(--bg-surface)]"
                            : monogramTone.className,
                        )}
                        aria-hidden="true"
                      >
                        {invite.organization.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={invite.organization.logoUrl}
                            alt={invite.organization.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{buildOrgMonogram(invite.organization.name)}</span>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/companies/${invite.organization.slug}`}
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
                          >
                            <Building2
                              className="h-4 w-4 text-[var(--accent-sky)]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{invite.organization.name}</span>
                          </Link>
                          {invite.organization.hasVerifiedDomain ? (
                            <Badge variant="sky">
                              <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Verified Domain</span>
                            </Badge>
                          ) : null}
                        </div>

                        <CardTitle className="text-lg">
                          <Link
                            href={`/jobs/${invite.job.slug}`}
                            className="hover:text-[var(--accent-primary)] hover:underline"
                          >
                            {invite.job.title}
                          </Link>
                        </CardTitle>

                        <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span className="font-mono font-semibold text-[var(--status-success-text)] tabular-nums">
                            {salaryLabel}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Briefcase className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              {t(`jobs.levels.${invite.job.level}`)} ·{" "}
                              {t(`jobs.workingForms.${invite.job.workingForm}`)}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>{formatCityLabel(invite.job.citySlug)}</span>
                          </span>
                        </CardDescription>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          {t("invites.expiresLabel", { date: expiryDateLabel })}
                          {invite.status === "pending" ? ` (còn ${daysRemaining} ngày)` : ""}
                        </span>
                      </span>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-col gap-3 pb-4">
                  <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      Lời nhắn từ nhà tuyển dụng
                      {invite.invitedByName ? ` (${invite.invitedByName})` : ""}:
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]">
                      {invite.messagePlain}
                    </p>
                  </div>

                  {invite.status === "pending" && !invite.job.isAcceptingApplications ? (
                    <p className="text-xs text-[var(--status-warning-text)]">
                      Tin tuyển dụng này hiện không còn mở nhận hồ sơ nên bạn không thể chấp nhận
                      lời mời.
                    </p>
                  ) : null}
                </CardContent>

                <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4">
                  <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Thông tin liên hệ được bảo vệ theo cơ chế Opt-In.</span>
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {invite.status === "pending" ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDeclineDialog(invite)}
                        >
                          <XCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t("invites.declineAction")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!invite.job.isAcceptingApplications}
                          onClick={() => openAcceptDialog(invite)}
                        >
                          <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t("invites.acceptAction")}</span>
                        </Button>
                      </>
                    ) : invite.status === "accepted" && invite.resultingApplicationId ? (
                      <Link
                        href={`/candidate/applications/${invite.resultingApplicationId}`}
                        className={buttonVariants({ variant: "default", size: "sm" })}
                      >
                        <span>Xem đơn ứng tuyển</span>
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* Accept & Pick CV Dialog */}
      <Dialog
        open={acceptTarget !== null}
        onOpenChange={(open) => {
          if (!open) setAcceptTarget(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("invites.acceptDialogTitle")}</DialogTitle>
            {acceptTarget ? (
              <DialogDescription>
                {acceptTarget.organization.name} — {acceptTarget.job.title}
              </DialogDescription>
            ) : null}
          </DialogHeader>

          {acceptTarget ? (
            <form onSubmit={handleAcceptSubmit} className="mt-4 flex flex-col gap-4">
              {candidateCvs.length === 0 ? (
                <div className="flex flex-col gap-3 rounded-lg border border-[var(--status-warning)]/25 bg-[var(--status-warning-soft)] p-4 text-sm text-[var(--status-warning-text)]">
                  <div className="flex items-start gap-2">
                    <FileText
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("apply.noCvNotice")}</span>
                  </div>
                  <div>
                    <Link
                      href="/candidate/cvs"
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <span>{t("apply.goToCvVault")}</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="accept-invite-cv">{t("invites.selectCvLabel")}</Label>
                  <select
                    id="accept-invite-cv"
                    value={selectedCvId}
                    onChange={(event) => setSelectedCvId(event.target.value)}
                    disabled={isAccepting}
                    className="h-10 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/15"
                  >
                    {candidateCvs.map((cv) => (
                      <option key={cv.id} value={cv.id}>
                        {cv.label} ({cv.originalFilename} · {formatBytes(cv.fileSizeBytes)})
                        {cv.isDefault ? " — Mặc định" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="accept-invite-cover-letter">{t("apply.coverLetterLabel")}</Label>
                <textarea
                  id="accept-invite-cover-letter"
                  rows={3}
                  maxLength={2000}
                  value={coverLetter}
                  onChange={(event) => setCoverLetter(event.target.value)}
                  disabled={isAccepting}
                  placeholder={t("apply.coverLetterPlaceholder")}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/15"
                />
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={pdplConsent}
                    onChange={(event) => setPdplConsent(event.target.checked)}
                    disabled={isAccepting}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
                  />
                  <span className="leading-relaxed">
                    {t("invites.pdplConsentLabel")}{" "}
                    <span className="font-semibold text-[var(--status-danger)]">*</span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={cvRetentionConsent}
                    onChange={(event) => setCvRetentionConsent(event.target.checked)}
                    disabled={isAccepting}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
                  />
                  <span className="leading-relaxed">{t("invites.retentionConsentLabel")}</span>
                </label>
              </div>

              {acceptError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] p-3 text-sm text-[var(--status-danger-text)]"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{acceptError}</span>
                </div>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAcceptTarget(null)}
                  disabled={isAccepting}
                >
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={!canConfirmAccept}>
                  {isAccepting ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>Xác nhận đồng ý & Nộp CV</span>
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Decline Confirmation Dialog */}
      <Dialog
        open={declineTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeclineTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xác nhận từ chối lời mời</DialogTitle>
            {declineTarget ? (
              <DialogDescription>
                {declineTarget.organization.name} — {declineTarget.job.title}
              </DialogDescription>
            ) : null}
          </DialogHeader>

          <div className="mt-4 flex flex-col gap-4">
            <div className="rounded-lg border border-[var(--status-warning)]/25 bg-[var(--status-warning-soft)] p-3.5 text-sm text-[var(--status-warning-text)]">
              <p className="font-medium">
                Thời gian chờ{" "}
                <span className="font-mono font-semibold tabular-nums">{COOLDOWN_DAYS}</span> ngày
              </p>
              <p className="mt-1 text-xs leading-relaxed">{t("invites.declineConfirmNote")}</p>
            </div>

            {declineError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] p-3 text-sm text-[var(--status-danger-text)]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{declineError}</span>
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeclineTarget(null)}
                disabled={isDeclining}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isDeclining}
                onClick={handleDeclineConfirm}
              >
                {isDeclining ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>Xác nhận từ chối</span>
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
