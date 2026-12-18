"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  FolderKanban,
  Briefcase,
  Mail,
  Bookmark,
  EyeOff,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { SignOutButton } from "@/components/layouts/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface CandidateShellUser {
  name: string;
  email: string;
}

export interface CandidateShellProps {
  children: React.ReactNode;
  user: CandidateShellUser;
  currentPath?: string;
}

const CANDIDATE_NAV_ITEMS = [
  { href: "/candidate/profile", labelKey: "candidate.profileAndCv" as const, icon: FileText },
  { href: "/candidate/cvs", labelKey: "candidate.cvVault" as const, icon: FolderKanban },
  { href: "/candidate/applications", labelKey: "candidate.applications" as const, icon: Briefcase },
  { href: "/candidate/invites", labelKey: "candidate.invites" as const, icon: Mail },
  { href: "/candidate/saved", labelKey: "candidate.saved" as const, icon: Bookmark },
  {
    href: "/candidate/settings/privacy",
    labelKey: "candidate.privacy" as const,
    icon: EyeOff,
  },
  {
    href: "/candidate/settings/security",
    labelKey: "candidate.security" as const,
    icon: ShieldCheck,
  },
];

export function CandidateShell({ children, user, currentPath }: CandidateShellProps) {
  const pathname = usePathname();
  const activePath = currentPath ?? pathname ?? "";
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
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
            <Badge variant="sky" className="truncate font-medium">
              {t("nav.candidate")}
            </Badge>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-right">
            <div className="hidden sm:block">
              <div className="text-sm font-medium leading-tight text-[var(--text-primary)]">
                {user.name}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{user.email}</div>
            </div>
            <SignOutButton compact />
          </div>
        </div>

        <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)]">
          <nav
            aria-label="Điều hướng ứng viên"
            className="mx-auto flex w-full max-w-[1200px] items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8"
          >
            {CANDIDATE_NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => {
              const isActive = activePath === href || activePath.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150",
                    isActive
                      ? "border-[var(--accent-primary)]/20 bg-[var(--accent-primary-soft)] text-[var(--status-success-text)]"
                      : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-[var(--accent-primary)]" : "text-[var(--text-muted)]",
                    )}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t(labelKey)}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
