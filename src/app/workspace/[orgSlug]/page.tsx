import type { Metadata } from "next";
import Link from "next/link";
import { and, count, eq, gte, isNull, lt } from "drizzle-orm";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  ShieldAlert,
  UserPlus,
  UserSearch,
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
import { db } from "@/db";
import {
  jobs,
  organizations,
  talentInvites,
  type OrgRole,
  type OrgVerificationStatus,
} from "@/db/schema";
import { ForbiddenError, requireOrgMember } from "@/features/auth/guards";
import {
  DAILY_TALENT_INVITE_CAP,
  FREE_ACTIVE_JOB_LIMIT,
  FREE_MONTHLY_PUBLISH_CAP,
} from "@/lib/constants";
import { t, type MessageKey } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("workspace.overview"),
};

interface WorkspaceOverviewPageProps {
  params: Promise<{ orgSlug: string }>;
}

const ROLE_LABEL_KEYS: Record<OrgRole, MessageKey> = {
  owner: "workspace.roles.owner",
  company_admin: "workspace.roles.company_admin",
  recruiter: "workspace.roles.recruiter",
  hiring_manager: "workspace.roles.hiring_manager",
};

function renderVerificationBadge(status: OrgVerificationStatus) {
  if (status === "verified") {
    return (
      <Badge variant="sky" className="gap-1">
        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        <span>Verified Domain</span>
      </Badge>
    );
  }
  if (status === "pending") {
    return (
      <Badge variant="warning" className="gap-1">
        <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        <span>Chờ xác minh doanh nghiệp</span>
      </Badge>
    );
  }
  if (status === "rejected" || status === "suspended") {
    return (
      <Badge variant="danger" className="gap-1">
        <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        <span>{status === "suspended" ? "Tạm khóa" : "Xác minh bị từ chối"}</span>
      </Badge>
    );
  }
  return <Badge variant="outline">Chưa xác minh doanh nghiệp</Badge>;
}

export default async function WorkspaceOverviewPage({ params }: WorkspaceOverviewPageProps) {
  const { orgSlug } = await params;
  let ctx;
  try {
    ctx = await requireOrgMember(orgSlug);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  const [[orgDetails], [activeJobsAgg], [monthlyPublishedAgg], [dailyInvitesAgg]] =
    await Promise.all([
      db
        .select({
          freeActiveJobLimit: organizations.freeActiveJobLimit,
          freeMonthlyPublishCap: organizations.freeMonthlyPublishCap,
          dailyTalentInviteCap: organizations.dailyTalentInviteCap,
          verifiedEmailDomains: organizations.verifiedEmailDomains,
        })
        .from(organizations)
        .where(eq(organizations.id, ctx.organization.id))
        .limit(1),
      db
        .select({ total: count() })
        .from(jobs)
        .where(
          and(
            eq(jobs.organizationId, ctx.organization.id),
            eq(jobs.status, "published"),
            isNull(jobs.deletedAt),
            lt(jobs.hiredCount, jobs.headcount),
          ),
        ),
      db
        .select({ total: count() })
        .from(jobs)
        .where(
          and(
            eq(jobs.organizationId, ctx.organization.id),
            gte(jobs.firstPublishedAt, thirtyDaysAgo),
          ),
        ),
      db
        .select({ total: count() })
        .from(talentInvites)
        .where(
          and(
            eq(talentInvites.organizationId, ctx.organization.id),
            gte(talentInvites.createdAt, startOfToday),
          ),
        ),
    ]);

  const activeJobLimit = orgDetails?.freeActiveJobLimit ?? FREE_ACTIVE_JOB_LIMIT;
  const monthlyPublishCap = orgDetails?.freeMonthlyPublishCap ?? FREE_MONTHLY_PUBLISH_CAP;
  const dailyInviteCap = orgDetails?.dailyTalentInviteCap ?? DAILY_TALENT_INVITE_CAP;

  const activeJobsCount = activeJobsAgg?.total ?? 0;
  const monthlyPublishedCount = monthlyPublishedAgg?.total ?? 0;
  const dailyInvitesCount = dailyInvitesAgg?.total ?? 0;

  const quotaMeters = [
    {
      label: "Tin tuyển dụng đang mở",
      used: activeJobsCount,
      limit: activeJobLimit,
      unitText: `${activeJobsCount}/${activeJobLimit} tin đang mở`,
      icon: Briefcase,
      iconColor: "text-[var(--accent-primary)]",
      barColor: "bg-[var(--accent-primary)]",
    },
    {
      label: "Lượt đăng mới trong 30 ngày",
      used: monthlyPublishedCount,
      limit: monthlyPublishCap,
      unitText: `${monthlyPublishedCount}/${monthlyPublishCap} lượt đăng / 30 ngày`,
      icon: CalendarClock,
      iconColor: "text-[var(--accent-coral)]",
      barColor: "bg-[var(--accent-coral)]",
    },
    {
      label: "Lời mời Talent Pool hôm nay",
      used: dailyInvitesCount,
      limit: dailyInviteCap,
      unitText: `${dailyInvitesCount}/${dailyInviteCap} lời mời Talent Pool / ngày`,
      icon: UserSearch,
      iconColor: "text-[var(--accent-sky)]",
      barColor: "bg-[var(--accent-sky)]",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-[var(--text-primary)]">
              {ctx.organization.name}
            </h1>
            {renderVerificationBadge(ctx.organization.verificationStatus)}
            <Badge variant="secondary">{t(ROLE_LABEL_KEYS[ctx.member.role])}</Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Hạn mức Phase 1 Free Beta và tình trạng vận hành của workspace{" "}
            <span className="font-mono text-xs">/workspace/{ctx.organization.slug}</span>.
          </p>
        </div>

        <Link
          href={`/workspace/${ctx.organization.slug}/team`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <UserPlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Quản lý thành viên</span>
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {quotaMeters.map(({ label, used, limit, unitText, icon: Icon, iconColor, barColor }) => {
          const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
          return (
            <Card key={label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription className="text-xs font-medium">{label}</CardDescription>
                <Icon className={`h-4 w-4 ${iconColor}`} strokeWidth={1.75} aria-hidden="true" />
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {unitText}
                </p>
                <div
                  role="progressbar"
                  aria-label={label}
                  aria-valuenow={used}
                  aria-valuemin={0}
                  aria-valuemax={limit}
                  className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]"
                >
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Xác minh tên miền doanh nghiệp (Verified Domain)</CardTitle>
          <CardDescription>
            Công ty đã xác minh tên miền email sẽ hiển thị huy hiệu Verified Domain và được xuất
            bản tin tuyển dụng ngay lập tức.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 text-sm">
          {orgDetails && orgDetails.verifiedEmailDomains.length > 0 ? (
            orgDetails.verifiedEmailDomains.map((domain) => (
              <Badge key={domain} variant="sky" className="font-mono">
                @{domain}
              </Badge>
            ))
          ) : (
            <span className="text-[var(--text-muted)]">
              Chưa có tên miền email doanh nghiệp nào được xác minh.
            </span>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
