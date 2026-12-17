import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bookmark,
  Briefcase,
  Building2,
  CheckCircle2,
  EyeOff,
  FileText,
  FolderKanban,
  LogOut,
  Mail,
  MailWarning,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { listCandidateApplications } from "@/features/applications/queries";
import { requireSession } from "@/features/auth/guards";
import { listCandidateCvs } from "@/features/candidate/cvs/service";
import { listSavedJobs } from "@/features/candidate/engagement/queries";
import { getCandidateProfile } from "@/features/candidate/profile/service";
import { listCandidateTalentInvites } from "@/features/talent-pool/queries";
import { auth } from "@/lib/auth";
import {
  APPLY_LIMIT_HIGH_24H,
  APPLY_LIMIT_LOW_24H,
  MAX_CV_COUNT_PER_CANDIDATE,
} from "@/lib/constants";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("nav.candidate"),
};

export default async function CandidateHomePage() {
  const session = await requireSession();
  const isAdmin =
    session.user.platformRole === "admin" || session.user.platformRole === "superadmin";

  const [profileView, cvs, applications, invites, savedJobs] = await Promise.all([
    getCandidateProfile(session.user.id),
    listCandidateCvs(session.user.id),
    listCandidateApplications(session.user.id),
    listCandidateTalentInvites(session.user.id),
    listSavedJobs(session.user.id),
  ]);

  const activeApplicationsCount = applications.filter(
    (item) => item.lifecycleState === "active"
  ).length;
  const pendingInvitesCount = invites.filter((item) => item.status === "pending").length;
  const savedJobsCount = savedJobs.length;
  const completeness = profileView.completeness;

  async function handleSignOut() {
    "use server";
    await auth.api.signOut({
      headers: await headers(),
    });
    redirect("/auth/sign-in");
  }

  const kpiCards = [
    {
      href: "/candidate/profile",
      label: "Độ hoàn thiện hồ sơ",
      value: `${completeness.score}%`,
      hint: completeness.highTierUnlocked
        ? `${APPLY_LIMIT_HIGH_24H} đơn/24h đã mở`
        : `Đạt 60% để mở ${APPLY_LIMIT_HIGH_24H} đơn/24h (hiện ${APPLY_LIMIT_LOW_24H})`,
      badgeVariant: completeness.highTierUnlocked ? ("success" as const) : ("warning" as const),
      badgeText: completeness.highTierUnlocked ? "Hạn mức cao" : "Cần bổ sung",
      icon: FileText,
    },
    {
      href: "/candidate/cvs",
      label: t("candidate.cvVault"),
      value: `${cvs.length}/${MAX_CV_COUNT_PER_CANDIDATE}`,
      hint:
        cvs.length > 0
          ? "Sẵn sàng ứng tuyển 1 chạm"
          : "Chưa có CV PDF trong kho",
      badgeVariant: cvs.length > 0 ? ("default" as const) : ("warning" as const),
      badgeText: cvs.length >= MAX_CV_COUNT_PER_CANDIDATE ? "Đã đầy kho" : "PDF riêng tư",
      icon: FolderKanban,
    },
    {
      href: "/candidate/applications",
      label: "Đơn đang xử lý",
      value: String(activeApplicationsCount),
      hint: `Tổng ${applications.length} đơn đã nộp`,
      badgeVariant: activeApplicationsCount > 0 ? ("default" as const) : ("secondary" as const),
      badgeText: "Timeline minh bạch",
      icon: Briefcase,
    },
    {
      href: "/candidate/invites",
      label: "Lời mời chờ phản hồi",
      value: String(pendingInvitesCount),
      hint: profileView.profile.openToWork
        ? "Đang bật Sẵn sàng nhận việc"
        : "Đang tắt Talent Pool",
      badgeVariant: pendingInvitesCount > 0 ? ("success" as const) : ("secondary" as const),
      badgeText: profileView.profile.openToWork ? "Open to work" : "Đang ẩn",
      icon: Mail,
    },
    {
      href: "/candidate/saved",
      label: "Việc làm đã lưu",
      value: String(savedJobsCount),
      hint: "Theo dõi tin & nhận Job Alerts",
      badgeVariant: "secondary" as const,
      badgeText: "Đã lưu",
      icon: Bookmark,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            {t("common.welcome", { name: session.user.name })}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Quản lý hồ sơ IT thông minh, Kho CV riêng tư, quyền riêng tư doanh nghiệp và tiến trình
            ứng tuyển minh bạch.
          </p>
        </div>

        <form action={handleSignOut}>
          <Button type="submit" variant="outline" size="default" className="min-h-10">
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("common.signOut")}</span>
          </Button>
        </form>
      </div>

      <section aria-label="Chỉ số hồ sơ ứng viên" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="group block rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors duration-150 hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] group-hover:bg-[var(--accent-primary-soft)] group-hover:text-[var(--accent-primary)]">
                  <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <Badge variant={card.badgeVariant}>{card.badgeText}</Badge>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                {card.label}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{card.hint}</p>
            </Link>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <span className="mr-1 text-sm font-semibold text-[var(--text-primary)]">
          Thao tác nhanh:
        </span>
        <Link
          href="/candidate/profile"
          className={buttonVariants({ variant: "default", size: "default" })}
        >
          <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Chỉnh sửa Hồ sơ IT</span>
        </Link>
        <Link
          href="/candidate/cvs"
          className={buttonVariants({ variant: "outline", size: "default" })}
        >
          <FolderKanban className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Quản lý Kho CV</span>
        </Link>
        <Link
          href="/candidate/settings/privacy"
          className={buttonVariants({ variant: "outline", size: "default" })}
        >
          <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Quyền riêng tư & Chặn công ty</span>
        </Link>
        <Link
          href="/search"
          className={buttonVariants({ variant: "ghost", size: "default" })}
        >
          <span>Tìm việc làm IT</span>
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              <span>Trạng thái tài khoản</span>
              <Badge variant={session.user.twoFactorEnabled ? "success" : "warning"}>
                {session.user.twoFactorEnabled ? "2FA đã bật" : "Chưa bật 2FA"}
              </Badge>
            </CardTitle>
            <CardDescription>{session.user.email}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                {session.user.emailVerified ? (
                  <CheckCircle2
                    className="h-4 w-4 text-[var(--status-success)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <MailWarning
                    className="h-4 w-4 text-[var(--status-warning)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <span>Xác thực email</span>
              </span>
              {session.user.emailVerified ? (
                <Badge variant="success">Đã xác thực</Badge>
              ) : (
                <Link
                  href={`/auth/verify-email?email=${encodeURIComponent(session.user.email)}`}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Xác thực ngay
                </Link>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/candidate/settings/security"
                className={buttonVariants({ variant: "default", size: "default" })}
              >
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Cài đặt bảo mật 2FA</span>
              </Link>
              {isAdmin ? (
                <Link
                  href="/admin"
                  className={buttonVariants({ variant: "outline", size: "default" })}
                >
                  <Shield className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("nav.admin")}</span>
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Không gian tuyển dụng (Workspace HR)</span>
            </CardTitle>
            <CardDescription>
              Đăng tin tuyển dụng IT, quản lý ứng viên 3-Pane Mini-ATS và phân quyền thành viên
              theo URL công ty.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-[var(--text-secondary)]">
              Phase 1 Free Beta miễn phí 100% với hạn mức{" "}
              <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                5
              </span>{" "}
              tin đang mở và{" "}
              <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                10
              </span>{" "}
              lượt đăng / 30 ngày.
            </p>
            <div>
              <Link
                href="/workspace"
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                <span>Mở Workspace HR</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
