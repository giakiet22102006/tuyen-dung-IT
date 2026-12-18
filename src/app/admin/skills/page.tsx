import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Tag } from "lucide-react";
import { SkillsManager } from "@/features/admin/components/skills-manager";
import { listSkillsAdminFilterSchema } from "@/features/admin/ops-schemas";
import { listSkillsForAdmin } from "@/features/admin/ops-service";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("adminOps.navSkills")} | ${t("nav.admin")}`,
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminSkillsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ q?: string; category?: string }>;
}>) {
  try {
    await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin%2Fskills");
    }
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }

  const rawParams = await searchParams;
  const parsed = listSkillsAdminFilterSchema.safeParse({
    query: rawParams.q,
    category: rawParams.category,
    limit: 300,
  });

  const skills = await listSkillsForAdmin({ limit: 300 });
  const initialQuery = parsed.success ? parsed.data.query ?? "" : "";
  const initialCategory = parsed.success ? parsed.data.category ?? "all" : "all";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="inline-flex items-center gap-2 font-display text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          <Tag
            className="h-6 w-6 text-[var(--accent-sky)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("adminOps.skillsTitle")}</span>
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {t("adminOps.skillsSubtitle")}
        </p>
      </div>

      <SkillsManager
        skills={skills}
        initialQuery={initialQuery}
        initialCategory={initialCategory}
      />
    </div>
  );
}
