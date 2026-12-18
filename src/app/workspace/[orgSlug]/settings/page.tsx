import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { ForbiddenError, requireOrgMember, UnauthorizedError } from "@/features/auth/guards";
import { CompanySettingsForm } from "@/features/workspace/verification/components/company-settings-form";
import { VerifiedDomainCard } from "@/features/workspace/verification/components/verified-domain-card";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("workspace.settings"),
};

interface WorkspaceSettingsPageProps {
  params: Promise<{ orgSlug: string }>;
}

const SETTINGS_ALLOWED_ROLES = ["owner", "company_admin"] as const;

export default async function WorkspaceSettingsPage({ params }: WorkspaceSettingsPageProps) {
  const { orgSlug } = await params;

  let ctx;
  try {
    ctx = await requireOrgMember(orgSlug, SETTINGS_ALLOWED_ROLES);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/${orgSlug}/settings`)}`);
    }
    if (error instanceof ForbiddenError) {
      return (
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-4 py-16 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
            <ShieldAlert className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              403 — Không có quyền cài đặt công ty
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Chỉ Chủ sở hữu (Owner) hoặc Company Admin mới có quyền cập nhật hồ sơ công ty và xác
              minh tên miền doanh nghiệp.
            </p>
          </div>
          <Link
            href={`/workspace/${orgSlug}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Quay lại tổng quan Workspace</span>
          </Link>
        </div>
      );
    }
    throw error;
  }

  const [org] = await db
    .select({
      id: organizations.id,
      slug: organizations.slug,
      name: organizations.name,
      logoUrl: organizations.logoUrl,
      websiteUrl: organizations.websiteUrl,
      citySlug: organizations.citySlug,
      address: organizations.address,
      googleMapsUrl: organizations.googleMapsUrl,
      companyModel: organizations.companyModel,
      companySize: organizations.companySize,
      workingTime: organizations.workingTime,
      overtimePolicy: organizations.overtimePolicy,
      taxCode: organizations.taxCode,
      descriptionHtml: organizations.descriptionHtml,
      verificationStatus: organizations.verificationStatus,
      verifiedEmailDomains: organizations.verifiedEmailDomains,
    })
    .from(organizations)
    .where(and(eq(organizations.id, ctx.organization.id), isNull(organizations.deletedAt)))
    .limit(1);

  if (!org) {
    notFound();
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          {t("verification.title")}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {t("verification.subtitle")}
        </p>
      </div>

      <VerifiedDomainCard
        orgSlug={org.slug}
        initialVerifiedDomains={org.verifiedEmailDomains}
        initialWorkEmail={ctx.member.workEmail}
      />

      <CompanySettingsForm orgSlug={org.slug} organization={org} />
    </div>
  );
}
