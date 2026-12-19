import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireSession } from "@/features/auth/guards";
import { listCandidateCvs } from "@/features/candidate/cvs/service";
import { getCandidateAiCvConsentStatus } from "@/features/candidate/privacy/ai-consent";
import { CandidateProfileForm } from "@/features/candidate/profile/components/candidate-profile-form";
import { getCandidateProfile } from "@/features/candidate/profile/service";
import { listSkillsWithActiveCounts } from "@/features/jobs/queries";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("candidateProfile.title"),
};

export default async function CandidateProfilePage() {
  const session = await requireSession();

  const [profileView, skills, candidateCvs, aiConsentStatus] = await Promise.all([
    getCandidateProfile(session.user.id),
    listSkillsWithActiveCounts(),
    listCandidateCvs(session.user.id),
    getCandidateAiCvConsentStatus(session.user.id),
  ]);

  const skillOptions = skills.map((item) => ({
    name: item.name,
    canonicalSlug: item.canonicalSlug,
    category: item.category,
  }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-[var(--text-primary)]">
            {t("candidateProfile.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {t("candidateProfile.subtitle")}
          </p>
        </div>

        <Link
          href="/candidate/cvs"
          className={buttonVariants({ variant: "outline", size: "default" })}
        >
          <FolderKanban className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>{t("candidate.cvVault")}</span>
        </Link>
      </div>

      <CandidateProfileForm
        initialView={profileView}
        availableSkills={skillOptions}
        availableCvs={candidateCvs}
        initialHasAiConsent={aiConsentStatus.granted}
      />
    </div>
  );
}
