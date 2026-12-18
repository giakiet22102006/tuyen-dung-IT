import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { AdminNavLinks } from "@/components/layouts/admin-nav-links";
import { SignOutButton } from "@/components/layouts/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getAdminModerationSummary } from "@/features/admin/queries";
import {
  ForbiddenError,
  requirePlatformAdmin,
  UnauthorizedError,
} from "@/features/auth/guards";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("nav.admin"),
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  let session;
  try {
    session = await requirePlatformAdmin({ allowRedirect: true });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fadmin");
    }
    if (error instanceof ForbiddenError) {
      return (
        <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
            <ShieldAlert className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              403 — Không có quyền Quản trị hệ thống
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Khu vực này chỉ dành cho Platform Admin đã bật xác thực hai lớp (2FA).
            </p>
          </div>
          <Link href="/candidate" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Quay lại tài khoản</span>
          </Link>
        </main>
      );
    }
    throw error;
  }

  const summary = await getAdminModerationSummary();

  const roleDisplayLabel =
    session.user.platformRole === "superadmin" ? "Quản trị cấp cao" : "Quản trị viên";

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 font-display text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
            >
              <BrandMark variant="light" size={28} animated={false} />
              <span>{t("common.brand")}</span>
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              /
            </span>
            <Link
              href="/admin"
              className="inline-flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
            >
              <Shield
                className="h-4 w-4 shrink-0 text-[var(--accent-sky)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="truncate">{t("nav.admin")}</span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="success" className="hidden gap-1 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Đã bật 2FA</span>
            </Badge>
            <Badge variant="sky" className="font-medium">
              {roleDisplayLabel}
            </Badge>
            <SignOutButton compact />
          </div>
        </div>

        <AdminNavLinks
          pendingOrgsCount={summary.pendingOrgsCount}
          pendingJobsCount={summary.pendingJobsCount}
          openReportsCount={summary.openReportsCount}
        />
      </header>

      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
