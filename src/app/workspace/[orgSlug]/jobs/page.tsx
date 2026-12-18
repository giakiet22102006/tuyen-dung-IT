import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Info, Plus, ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ForbiddenError, requireOrgMember, UnauthorizedError } from "@/features/auth/guards";
import { WorkspaceJobsTable } from "@/features/workspace/jobs/components/workspace-jobs-table";
import {
  getWorkspaceQuotaUsage,
  listWorkspaceJobs,
} from "@/features/workspace/jobs/service";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("workspace.jobs"),
};

interface WorkspaceJobsPageProps {
  params: Promise<{ orgSlug: string }>;
}

export default async function WorkspaceJobsPage({ params }: WorkspaceJobsPageProps) {
  const { orgSlug } = await params;

  let ctx;
  try {
    ctx = await requireOrgMember(orgSlug);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${orgSlug}/jobs`)}`);
    }
    if (error instanceof ForbiddenError) {
      return (
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-4 py-16 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
            <ShieldAlert className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              403 — Không có quyền truy cập tin tuyển dụng
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Bạn không có quyền xem danh sách tin tuyển dụng của workspace này.
            </p>
          </div>
          <Link href="/workspace" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Quay lại danh sách Workspace</span>
          </Link>
        </div>
      );
    }
    throw error;
  }

  const [jobsList, quota] = await Promise.all([
    listWorkspaceJobs(ctx),
    getWorkspaceQuotaUsage(ctx.organization.id),
  ]);

  const canWrite = ctx.member.role !== "hiring_manager";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            {t("workspace.jobs")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Quản lý tin tuyển dụng, trạng thái kiểm duyệt và hạn mức đăng tin của{" "}
            <span className="font-semibold text-[var(--text-primary)]">
              {ctx.organization.name}
            </span>
            .
          </p>
        </div>

        {canWrite ? (
          <Link
            href={`/workspace/${ctx.organization.slug}/jobs/new`}
            className={buttonVariants({ variant: "default" })}
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Tạo tin mới</span>
          </Link>
        ) : null}
      </div>

      {!canWrite ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5 text-sm text-[var(--text-secondary)]"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>
            Vai trò <strong>Hiring Manager</strong> chỉ xem các tin tuyển dụng được phân công và
            không có quyền tạo mới hoặc chỉnh sửa tin.
          </span>
        </div>
      ) : null}

      <WorkspaceJobsTable
        orgSlug={ctx.organization.slug}
        jobs={jobsList}
        quota={quota}
        canWrite={canWrite}
      />
    </div>
  );
}
