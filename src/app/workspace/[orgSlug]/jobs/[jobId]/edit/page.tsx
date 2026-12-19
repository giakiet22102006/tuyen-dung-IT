import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { skills } from "@/db/schema";
import { ForbiddenError, requireOrgMember, UnauthorizedError } from "@/features/auth/guards";
import { JobForm } from "@/features/workspace/jobs/components/job-form";
import { getWorkspaceJobDetail, JOB_WRITE_ROLES } from "@/features/workspace/jobs/service";
import { getServerEnv } from "@/lib/env";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export const metadata: Metadata = {
  title: t("jobs.editJob"),
};

interface EditWorkspaceJobPageProps {
  params: Promise<{ orgSlug: string; jobId: string }>;
}

export default async function EditWorkspaceJobPage({ params }: EditWorkspaceJobPageProps) {
  const { orgSlug, jobId } = await params;

  let ctx;
  try {
    ctx = await requireOrgMember(orgSlug, JOB_WRITE_ROLES);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect(
        `/auth/sign-in?next=${encodeURIComponent(`/workspace/${orgSlug}/jobs/${jobId}/edit`)}`
      );
    }
    if (error instanceof ForbiddenError) {
      return (
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-4 py-16 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
            <ShieldAlert className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              403 — Không có quyền chỉnh sửa tin tuyển dụng
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Chỉ Chủ sở hữu, Company Admin hoặc HR Recruiter mới có quyền tạo và chỉnh sửa tin
              tuyển dụng.
            </p>
          </div>
          <Link
            href={`/workspace/${orgSlug}/jobs`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Quay lại danh sách tin</span>
          </Link>
        </div>
      );
    }
    throw error;
  }

  const [job, skillsCatalog] = await Promise.all([
    getWorkspaceJobDetail(ctx, jobId),
    db
      .select({
        id: skills.id,
        name: skills.name,
        canonicalSlug: skills.canonicalSlug,
        category: skills.category,
      })
      .from(skills)
      .orderBy(asc(skills.name)),
  ]);

  if (!job) {
    notFound();
  }

  const env = getServerEnv();

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.01em] text-[var(--text-primary)]">
          {t("jobs.editJob")}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Cập nhật nội dung, mức lương và câu hỏi sàng lọc cho vị trí{" "}
          <span className="font-semibold text-[var(--text-primary)]">{job.title}</span>.
        </p>
      </div>

      <JobForm
        orgSlug={ctx.organization.slug}
        mode="edit"
        initialJob={job}
        skillsCatalog={skillsCatalog}
        usdToVndRate={env.USD_TO_VND_RATE}
      />
    </div>
  );
}
