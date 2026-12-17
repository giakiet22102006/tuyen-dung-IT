import type { Metadata } from "next";
import { count, eq, isNull } from "drizzle-orm";
import { Building2, FileCheck2, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db } from "@/db";
import { jobs, organizations, users } from "@/db/schema";
import { ForbiddenError, requirePlatformAdmin } from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("nav.admin"),
};

export default async function AdminDashboardPage() {
  let session;
  try {
    session = await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const [[usersAgg], [orgsAgg], [pendingOrgsAgg], [jobsAgg]] = await Promise.all([
    db.select({ total: count() }).from(users).where(isNull(users.deletedAt)),
    db.select({ total: count() }).from(organizations).where(isNull(organizations.deletedAt)),
    db
      .select({ total: count() })
      .from(organizations)
      .where(eq(organizations.verificationStatus, "pending")),
    db.select({ total: count() }).from(jobs).where(isNull(jobs.deletedAt)),
  ]);

  const metrics = [
    {
      label: "Tổng người dùng hoạt động",
      value: usersAgg?.total ?? 0,
      icon: Users,
    },
    {
      label: "Tổ chức / Công ty",
      value: orgsAgg?.total ?? 0,
      icon: Building2,
    },
    {
      label: "Công ty chờ xác minh",
      value: pendingOrgsAgg?.total ?? 0,
      icon: ShieldCheck,
    },
    {
      label: "Tin tuyển dụng trong hệ thống",
      value: jobsAgg?.total ?? 0,
      icon: FileCheck2,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Admin Console — VN.ITJobs v2
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Đăng nhập với quyền <span className="font-mono">{session.user.platformRole}</span> (
            {session.user.email}) — đã xác thực 2FA.
          </p>
        </div>
        <Badge variant="secondary">Milestone 1 Foundation Shell</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription className="text-xs font-medium">{label}</CardDescription>
              <Icon
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </CardHeader>
            <CardContent>
              <p className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Phạm vi kiểm duyệt & vận hành</CardTitle>
          <CardDescription>
            Khung điều hành M1 xác nhận cổng bảo vệ Admin 2FA và chỉ số nền tảng trực tiếp từ
            PostgreSQL 16.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-[var(--text-secondary)]">
          Các luồng duyệt doanh nghiệp Verified Domain, kiểm duyệt tin tuyển dụng và nhật ký
          Audit Log sẽ được nối trực tiếp vào console này ở Milestone 2–5.
        </CardContent>
      </Card>
    </div>
  );
}
