"use client";

import * as React from "react";
import Link from "next/link";
import {
  Sparkles,
  Briefcase,
  Building2,
  Calculator,
  User,
  LayoutDashboard,
  Shield,
  ChevronDown,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { CopilotDrawer } from "@/features/ai/components/copilot-drawer";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface PublicShellUser {
  name: string;
  email: string;
  platformRole?: "user" | "admin" | "superadmin";
}

export interface PublicShellProps {
  children: React.ReactNode;
  user?: PublicShellUser | null;
}

const PUBLIC_NAV_ITEMS = [
  { href: "/search", labelKey: "nav.jobs" as const, icon: Briefcase },
  { href: "/companies", labelKey: "nav.companies" as const, icon: Building2 },
  { href: "/salary", labelKey: "nav.salary" as const, icon: Calculator },
];

export function PublicShell({ children, user }: PublicShellProps) {
  const [copilotOpen, setCopilotOpen] = React.useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-base font-bold tracking-[-0.02em] text-[var(--text-primary)]"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-primary)] font-mono text-xs font-semibold text-[var(--on-primary)]">
                IT
              </span>
              <span>{t("common.brand")}</span>
            </Link>

            <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
              {PUBLIC_NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <Icon className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t(labelKey)}</span>
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCopilotOpen(true)}
              className="gap-2 font-medium"
            >
              <Sparkles
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("nav.aiCopilot")}</span>
              <kbd className="hidden rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-muted)] sm:inline-block">
                {t("nav.aiShortcut")}
              </kbd>
            </Button>

            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "gap-2 font-medium",
                  )}
                >
                  <User className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                  <span className="max-w-[120px] truncate">{user.name}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>
                    <div className="truncate font-medium text-[var(--text-primary)]">{user.name}</div>
                    <div className="truncate text-xs font-normal text-[var(--text-muted)]">{user.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="p-0">
                    <Link href="/candidate" className="flex w-full items-center gap-2 px-2.5 py-2">
                      <User className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t("nav.candidate")}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem className="p-0">
                    <Link href="/workspace" className="flex w-full items-center gap-2 px-2.5 py-2">
                      <LayoutDashboard className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t("nav.workspace")}</span>
                    </Link>
                  </DropdownMenuItem>
                  {user.platformRole === "admin" || user.platformRole === "superadmin" ? (
                    <DropdownMenuItem className="p-0">
                      <Link href="/admin" className="flex w-full items-center gap-2 px-2.5 py-2">
                        <Shield className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("nav.admin")}</span>
                      </Link>
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/auth/sign-in"
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  {t("common.signIn")}
                </Link>
                <Link
                  href="/auth/sign-up"
                  className={buttonVariants({ variant: "default", size: "sm" })}
                >
                  {t("common.signUp")}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {t("common.brand")}
              </span>
              <Badge variant="success">{t("common.freeBeta")}</Badge>
            </div>
            <p className="text-xs text-[var(--text-muted)]">{t("footer.copyright")}</p>
          </div>

          <nav aria-label="Liên kết chân trang" className="flex flex-wrap items-center gap-4 text-sm">
            <Link
              href="/about"
              className="text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.about")}
            </Link>
            <Link
              href="/contact"
              className="text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.contact")}
            </Link>
            <Link
              href="/docs"
              className="text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.docs")}
            </Link>
            <Link
              href="/privacy"
              className="text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.privacy")}
            </Link>
          </nav>
        </div>
      </footer>

      <CopilotDrawer open={copilotOpen} onOpenChange={setCopilotOpen} />
    </div>
  );
}
