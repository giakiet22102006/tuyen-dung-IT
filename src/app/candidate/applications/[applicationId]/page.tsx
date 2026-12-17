import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApplicationTimelineView } from "@/features/applications/components/application-timeline-view";
import { getCandidateApplicationDetail } from "@/features/applications/queries";
import { requireSession } from "@/features/auth/guards";
import { listCandidateCvs } from "@/features/candidate/cvs/service";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type ApplicationDetailParams = Promise<{ applicationId: string }>;

export const metadata: Metadata = {
  title: t("applications.timelineTitle"),
};

export default async function CandidateApplicationDetailPage({
  params,
}: {
  params: ApplicationDetailParams;
}) {
  const { applicationId } = await params;
  const session = await requireSession();

  const [detail, availableCvs] = await Promise.all([
    getCandidateApplicationDetail(session.user.id, applicationId),
    listCandidateCvs(session.user.id),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link
          href="/candidate/applications"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>{t("applications.title")}</span>
        </Link>
      </div>

      <ApplicationTimelineView application={detail} availableCvs={availableCvs} />
    </div>
  );
}
