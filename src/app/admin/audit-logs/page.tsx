import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ScrollText } from "lucide-react";
import { AuditLogsTable } from "@/features/admin/components/audit-logs-table";
import { queryAuditLogs } from "@/features/admin/ops-service";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("adminOps.navAuditLogs")} | ${t("nav.admin")}`,
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminAuditLogsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{
    action?: string;
    targetType?: string;
    actor?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: string;
  }>;
}>) {
  try {
    await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin%2Faudit-logs");
    }
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const rawParams = await searchParams;
  const pageNumber = Number(rawParams.page);
  const safePage = Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1;

  const dateToEndOfDay = rawParams.dateTo?.trim()
    ? `${rawParams.dateTo.trim()}T23:59:59.999Z`
    : undefined;

  const result = await queryAuditLogs({
    action: rawParams.action,
    targetType: rawParams.targetType,
    actorQuery: rawParams.actor,
    dateFrom: rawParams.dateFrom?.trim() || undefined,
    dateTo: dateToEndOfDay,
    page: safePage,
    pageSize: 25,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="inline-flex items-center gap-2 font-display text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          <ScrollText
            className="h-6 w-6 text-[var(--accent-sky)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("adminOps.auditLogsTitle")}</span>
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {t("adminOps.auditLogsSubtitle")}
        </p>
      </div>

      <AuditLogsTable
        items={result.items}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        filters={{
          action: rawParams.action ?? "",
          targetType: rawParams.targetType ?? "",
          actorQuery: rawParams.actor ?? "",
          dateFrom: rawParams.dateFrom ?? "",
          dateTo: rawParams.dateTo ?? "",
        }}
      />
    </div>
  );
}
