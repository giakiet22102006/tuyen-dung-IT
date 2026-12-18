"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  NavApplicationsCraftIcon,
  NavCvVaultCraftIcon,
  NavInvitesCraftIcon,
  NavPrivacyCraftIcon,
  NavProfileCraftIcon,
  NavSavedCraftIcon,
  NavSecurityCraftIcon,
} from "@/components/icons/craft-icons";
import { BrandMark, BrandWordmark } from "@/components/brand/brand-mark";
import { LoginWelcomeSplash } from "@/components/motion/login-welcome-splash";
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
  initialWelcomeOpen?: boolean;
}

type NavTone = "emerald" | "sky" | "coral";

const NAV_ACTIVE_TONE_CLASSES: Record<NavTone, string> = {
  emerald:
    "border-[#a7f3d0] bg-[var(--accent-primary-soft)] text-[var(--status-success-text)] shadow-[0_1px_2px_rgba(5,150,105,0.10)]",
  sky: "border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky-text)] shadow-[0_1px_2px_rgba(2,132,199,0.10)]",
  coral:
    "border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral-text)] shadow-[0_1px_2px_rgba(234,88,12,0.10)]",
};

const CANDIDATE_NAV_ITEMS = [
  {
    href: "/candidate/profile",
    labelKey: "candidate.profileAndCv" as const,
    icon: NavProfileCraftIcon,
    tone: "emerald" as const,
  },
  {
    href: "/candidate/cvs",
    labelKey: "candidate.cvVault" as const,
    icon: NavCvVaultCraftIcon,
    tone: "sky" as const,
  },
  {
    href: "/candidate/applications",
    labelKey: "candidate.applications" as const,
    icon: NavApplicationsCraftIcon,
    tone: "coral" as const,
  },
  {
    href: "/candidate/invites",
    labelKey: "candidate.invites" as const,
    icon: NavInvitesCraftIcon,
    tone: "sky" as const,
  },
  {
    href: "/candidate/saved",
    labelKey: "candidate.saved" as const,
    icon: NavSavedCraftIcon,
    tone: "coral" as const,
  },
  {
    href: "/candidate/settings/privacy",
    labelKey: "candidate.privacy" as const,
    icon: NavPrivacyCraftIcon,
    tone: "coral" as const,
  },
  {
    href: "/candidate/settings/security",
    labelKey: "candidate.security" as const,
    icon: NavSecurityCraftIcon,
    tone: "emerald" as const,
  },
];

export function CandidateShell({
  children,
  user,
  currentPath,
  initialWelcomeOpen = false,
}: CandidateShellProps) {
  const pathname = usePathname();
  const activePath = currentPath ?? pathname ?? "";
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2.5 text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
            >
              <BrandMark variant="light" size={30} animated={false} />
              <BrandWordmark className="text-[17px]" />
            </Link>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              /
            </span>
            <Link href="/candidate" className="inline-flex min-w-0 items-center">
              <Badge variant="sky" className="truncate font-medium transition-colors hover:border-[#7dd3fc]">
                {t("nav.candidate")}
              </Badge>
            </Link>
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

        <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)]/90">
          <nav
            aria-label="Điều hướng ứng viên"
            className="mx-auto flex w-full max-w-[1200px] items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8"
          >
            {CANDIDATE_NAV_ITEMS.map(({ href, labelKey, icon: Icon, tone }) => {
              const isActive = activePath === href || activePath.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150",
                    isActive
                      ? NAV_ACTIVE_TONE_CLASSES[tone]
                      : "border-transparent text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)]/80 hover:text-[var(--text-primary)]",
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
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
      <LoginWelcomeSplash
        userName={user.name}
        role="candidate"
        initialOpen={initialWelcomeOpen}
      />
    </div>
  );
}
