import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  Building2,
  ClipboardList,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAdminModerationSummary, listRecentAuditLogs } from "@/features/admin/queries";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("moderation.overviewTitle")} | ${t("nav.admin")}`,
  robots: {
    index: false,
    follow: false,
  },
};

const AUDIT_DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatAuditTime(date: Date): string {
  return Number.isNaN(date.getTime()) ? "—" : AUDIT_DATE_FORMATTER.format(date);
}

function extractAuditDetail(metadataJson: Record<string, unknown> | null): string {
  if (!metadataJson) {
    return "—";
  }
  const reason = typeof metadataJson.reason === "string" ? metadataJson.reason.trim() : "";
  if (reason.length > 0) {
    return reason;
  }
  const note = typeof metadataJson.note === "string" ? metadataJson.note.trim() : "";
  if (note.length > 0) {
    return note;
  }
  const domain = typeof metadataJson.domain === "string" ? metadataJson.domain.trim() : "";
  if (domain.length > 0) {
    return `@${domain}`;
  }
  return "—";
}

export default async function AdminDashboardPage() {
  let session;
  try {
    session = await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin");
    }
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const [summary, recentLogs] = await Promise.all([
    getAdminModerationSummary(),
    listRecentAuditLogs(20),
  ]);

  const roleDisplayLabel =
    session.user.platformRole === "superadmin" ? "Quản trị cấp cao" : "Quản trị viên";

  const metrics = [
    {
      label: t("moderation.pendingOrgsCount"),
      value: summary.pendingOrgsCount,
      subtext: `Tổng ${summary.totalOrgsCount} tổ chức`,
      icon: Building2,
      tone:
        summary.pendingOrgsCount > 0
          ? "text-[var(--accent-coral)]"
          : "text-[var(--accent-sky)]",
    },
    {
      label: t("moderation.pendingJobsCount"),
      value: summary.pendingJobsCount,
      subtext: `${summary.pausedJobsCount} tin đang tạm dừng`,
      icon: ShieldAlert,
      tone:
        summary.pendingJobsCount > 0
          ? "text-[var(--accent-coral)]"
          : "text-[var(--accent-sky)]",
    },
    {
      label: t("moderation.verifiedOrgsCount"),
      value: summary.verifiedOrgsCount,
      subtext: `${summary.suspendedOrgsCount} đang tạm khóa`,
      icon: ShieldCheck,
      tone: "text-[var(--accent-sky)]",
    },
    {
      label: t("moderation.activeJobsCount"),
      value: summary.activeJobsCount,
      subtext: `Tổng ${summary.totalJobsCount} tin · ${summary.totalUsersCount} người dùng`,
      icon: FileCheck2,
      tone: "text-[var(--accent-primary)]",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Trung tâm Quản trị Hệ thống
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Phiên quản trị:{" "}
            <span className="font-medium text-[var(--text-primary)]">{roleDisplayLabel}</span> (
            {session.user.email}) · Đã xác thực 2FA.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/organizations?status=pending"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Building2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Duyệt Công ty</span>
            <span className="font-mono tabular-nums">({summary.pendingOrgsCount})</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link
            href="/admin/jobs?status=pending_moderation"
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            <Briefcase className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Duyệt Tin tuyển dụng</span>
            <span className="font-mono tabular-nums">({summary.pendingJobsCount})</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(({ label, value, subtext, icon: Icon, tone }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-medium">{label}</CardDescription>
              <Icon className={`h-4 w-4 ${tone}`} strokeWidth={1.75} aria-hidden="true" />
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              <p className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {value}
              </p>
              <p className="font-mono text-xs text-[var(--text-muted)] tabular-nums">{subtext}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="inline-flex items-center gap-2">
              <ClipboardList
                className="h-4 w-4 text-[var(--accent-sky)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Nhật ký kiểm toán gần đây</span>
            </CardTitle>
            <CardDescription>
              20 thao tác kiểm duyệt và bảo mật mới nhất trên hệ thống.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{recentLogs.length} bản ghi</span>
          </Badge>
        </CardHeader>
        <CardContent>
          {recentLogs.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Chưa có bản ghi nhật ký kiểm toán nào trong hệ thống.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
                    <th className="px-3.5 py-2.5">Thời gian</th>
                    <th className="px-3.5 py-2.5">Hành động</th>
                    <th className="px-3.5 py-2.5">Đối tượng</th>
                    <th className="px-3.5 py-2.5">Người thực hiện</th>
                    <th className="px-3.5 py-2.5">Ghi chú / Lý do</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] bg-[var(--bg-surface)]">
                  {recentLogs.map((log) => (
                    <tr
                      key={log.id}
                      className="transition-colors duration-150 hover:bg-[var(--bg-subtle)]/50"
                    >
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatAuditTime(log.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <Badge variant="sky" className="font-mono text-[11px]">
                          {log.action}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                        <div className="font-medium">
                          {log.organizationName ?? log.targetType}
                        </div>
                        {log.targetId ? (
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {log.targetType}:{log.targetId.slice(0, 8)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                        <div className="font-medium text-[var(--text-primary)]">
                          {log.actorName ?? "Hệ thống"}
                        </div>
                        {log.actorEmail ? (
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {log.actorEmail}
                          </div>
                        ) : null}
                      </td>
                      <td className="max-w-[320px] truncate px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                        {extractAuditDetail(log.metadataJson)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
