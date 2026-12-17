import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Briefcase } from "lucide-react";
import { JobModerationList } from "@/features/admin/components/job-moderation-list";
import { getAdminModerationSummary, listJobsForAdmin } from "@/features/admin/queries";
import { jobStatusFilterSchema } from "@/features/admin/schemas";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("moderation.jobsQueue")} | ${t("nav.admin")}`,
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminJobsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ status?: string }>;
}>) {
  try {
    await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin%2Fjobs");
    }
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const rawParams = await searchParams;
  const parsedStatus = jobStatusFilterSchema.safeParse(rawParams.status);
  const activeStatus =
    parsedStatus.success && parsedStatus.data ? parsedStatus.data : "pending_moderation";

  const [jobs, summary] = await Promise.all([
    listJobsForAdmin(activeStatus, 100),
    getAdminModerationSummary(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="inline-flex items-center gap-2 text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          <Briefcase
            className="h-6 w-6 text-[var(--accent-primary)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("moderation.jobsQueue")}</span>
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Rà soát cảnh báo lừa đảo từ khóa tất định & AI, phê duyệt, từ chối hoặc tạm ẩn tin tuyển
          dụng vi phạm.
        </p>
      </div>

      <JobModerationList
        jobs={jobs}
        activeStatus={activeStatus}
        pendingCount={summary.pendingJobsCount}
      />
    </div>
  );
}
