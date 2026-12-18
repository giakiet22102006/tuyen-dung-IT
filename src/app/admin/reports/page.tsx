import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Flag } from "lucide-react";
import {
  ReportsTriageList,
  type ReportStatusFilter,
} from "@/features/admin/components/reports-triage-list";
import { listReportsAdminFilterSchema } from "@/features/admin/ops-schemas";
import { getOpenReportsCount, listReportsForAdmin } from "@/features/admin/ops-service";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("adminOps.navReports")} | ${t("nav.admin")}`,
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminReportsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ status?: string; page?: string }>;
}>) {
  try {
    await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin%2Freports");
    }
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const rawParams = await searchParams;
  const parsed = listReportsAdminFilterSchema.safeParse({
    status: rawParams.status ?? "open",
    page: rawParams.page ?? 1,
    pageSize: 25,
  });

  const activeStatus: ReportStatusFilter =
    parsed.success && parsed.data.status ? parsed.data.status : "open";
  const page = parsed.success ? parsed.data.page : 1;

  const [reportsResult, openCount] = await Promise.all([
    listReportsForAdmin({
      status: activeStatus,
      page,
      pageSize: 25,
    }),
    getOpenReportsCount(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="inline-flex items-center gap-2 font-display text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          <Flag
            className="h-6 w-6 text-[var(--accent-coral)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("adminOps.reportsTitle")}</span>
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {t("adminOps.reportsSubtitle")}
        </p>
      </div>

      <ReportsTriageList
        items={reportsResult.items}
        activeStatus={activeStatus}
        openCount={openCount}
        total={reportsResult.total}
        page={reportsResult.page}
        pageSize={reportsResult.pageSize}
      />
    </div>
  );
}
