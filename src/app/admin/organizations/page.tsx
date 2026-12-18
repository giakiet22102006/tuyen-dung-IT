import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { OrgModerationList } from "@/features/admin/components/org-moderation-list";
import { getAdminModerationSummary, listOrganizationsForAdmin } from "@/features/admin/queries";
import { orgStatusFilterSchema } from "@/features/admin/schemas";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("moderation.organizationsQueue")} | ${t("nav.admin")}`,
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminOrganizationsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ status?: string }>;
}>) {
  try {
    await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin%2Forganizations");
    }
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const rawParams = await searchParams;
  const parsedStatus = orgStatusFilterSchema.safeParse(rawParams.status);
  const activeStatus = parsedStatus.success && parsedStatus.data ? parsedStatus.data : "pending";

  const [organizations, summary] = await Promise.all([
    listOrganizationsForAdmin(activeStatus, 100),
    getAdminModerationSummary(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="inline-flex items-center gap-2 font-display text-2xl font-bold tracking-[-0.01em] text-[var(--text-primary)]">
          <Building2
            className="h-6 w-6 text-[var(--accent-sky)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("moderation.organizationsQueue")}</span>
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Kiểm tra mã số thuế, tên miền doanh nghiệp đã xác minh và phê duyệt hoặc tạm khóa tổ chức.
        </p>
      </div>

      <OrgModerationList
        organizations={organizations}
        activeStatus={activeStatus}
        pendingCount={summary.pendingOrgsCount}
      />
    </div>
  );
}
