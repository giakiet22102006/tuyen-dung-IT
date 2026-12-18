"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Briefcase,
  Users,
  CalendarClock,
  UserSearch,
  UserPlus,
  Settings,
  Building2,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Check,
} from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { SignOutButton } from "@/components/layouts/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { t, type MessageKey } from "@/lib/i18n";

export type WorkspaceMemberRole = "owner" | "company_admin" | "recruiter" | "hiring_manager";

export interface WorkspaceOrgSummary {
  name: string;
  slug: string;
}

export interface WorkspaceShellProps {
  children: React.ReactNode;
  org: WorkspaceOrgSummary;
  memberRole: WorkspaceMemberRole;
  userOrgs?: readonly WorkspaceOrgSummary[];
  currentPath?: string;
}

const ROLE_LABEL_KEYS: Record<WorkspaceMemberRole, MessageKey> = {
  owner: "workspace.roles.owner",
  company_admin: "workspace.roles.company_admin",
  recruiter: "workspace.roles.recruiter",
  hiring_manager: "workspace.roles.hiring_manager",
};

const ROLE_BADGE_VARIANTS = {
  owner: "default",
  company_admin: "sky",
  recruiter: "coral",
  hiring_manager: "outline",
} as const;

export function WorkspaceShell({
  children,
  org,
  memberRole,
  userOrgs = [],
  currentPath,
}: WorkspaceShellProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const pathname = usePathname();
  const activePath = currentPath ?? pathname ?? "";

  const basePath = `/workspace/${org.slug}`;
  const navItems = [
    { href: basePath, labelKey: "workspace.overview" as const, icon: LayoutDashboard, exact: true },
    { href: `${basePath}/jobs`, labelKey: "workspace.jobs" as const, icon: Briefcase, exact: false },
    {
      href: `${basePath}/applicants`,
      labelKey: "workspace.applicants" as const,
      icon: Users,
      exact: false,
    },
    {
      href: `${basePath}/availability`,
      labelKey: "workspace.availability" as const,
      icon: CalendarClock,
      exact: false,
    },
    ...(memberRole !== "hiring_manager"
      ? [
          {
            href: `${basePath}/talent`,
            labelKey: "workspace.talentPool" as const,
            icon: UserSearch,
            exact: false,
          },
        ]
      : []),
    { href: `${basePath}/team`, labelKey: "workspace.team" as const, icon: UserPlus, exact: false },
    {
      href: `${basePath}/settings`,
      labelKey: "workspace.settings" as const,
      icon: Settings,
      exact: false,
    },
  ];

  const roleLabel = t(ROLE_LABEL_KEYS[memberRole]);
  const orgList = userOrgs.length > 0 ? userOrgs : [org];
  const isFullBleedAts =
    /(?:^|\/)applicants(?:\/|$)/.test(activePath) || /(?:^|\/)ats(?:\/|$)/.test(activePath);

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[1600px] border-x border-[var(--border-default)] bg-[var(--bg-canvas)]">
        <aside
          aria-label="Điều hướng Workspace"
          className={cn(
            "hidden shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)] transition-[width] duration-200 md:flex",
            collapsed ? "w-[64px]" : "w-[220px]",
          )}
        >
          <div className="flex h-14 items-center justify-between border-b border-[var(--border-default)] px-3">
            {!collapsed ? (
              <Link
                href="/"
                className="flex items-center gap-2 truncate font-display text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]"
              >
                <BrandMark variant="light" size={28} animated={false} />
                <span className="truncate">{t("common.brand")}</span>
              </Link>
            ) : null}

            <Button
              variant="ghost"
              size="icon"
              aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
              onClick={() => setCollapsed((prev) => !prev)}
              className="h-8 w-8"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </Button>
          </div>

          <nav className="flex flex-1 flex-col gap-1 p-2">
            {navItems.map(({ href, labelKey, icon: Icon, exact }) => {
              const isActive = exact
                ? activePath === href
                : activePath === href || activePath.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  title={collapsed ? t(labelKey) : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-9 items-center gap-2.5 rounded-lg border px-2.5 text-sm font-medium transition-colors duration-150",
                    collapsed && "justify-center px-0",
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
                  {!collapsed ? <span className="truncate">{t(labelKey)}</span> : null}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
            <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  href="/"
                  aria-label={t("common.brand")}
                  className="inline-flex shrink-0 items-center md:hidden"
                >
                  <BrandMark variant="light" size={28} animated={false} />
                </Link>

                <DropdownMenu>
                  <DropdownMenuTrigger className="inline-flex h-9 max-w-[240px] items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-sm font-semibold text-[var(--text-primary)] shadow-[0_1px_2px_rgba(9,9,11,0.04)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] sm:max-w-[260px]">
                    <Building2
                      className="h-4 w-4 shrink-0 text-[var(--accent-sky)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="truncate">{org.name}</span>
                    <ChevronDown
                      className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-[260px]">
                    <DropdownMenuLabel>{t("workspace.switchWorkspace")}</DropdownMenuLabel>
                    {orgList.map((item) => {
                      const isCurrent = item.slug === org.slug;
                      return (
                        <DropdownMenuItem key={item.slug} asChild>
                          <Link
                            href={`/workspace/${item.slug}`}
                            className="justify-between"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                                {item.name}
                              </div>
                              <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                                /workspace/{item.slug}
                              </div>
                            </div>
                            {isCurrent ? (
                              <Check
                                className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : null}
                          </Link>
                        </DropdownMenuItem>
                      );
                    })}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link
                        href="/workspace"
                        className="text-[var(--accent-primary)] hover:text-[var(--accent-primary-hover)]"
                      >
                        <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("workspace.createOrganization")}</span>
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <span className="hidden items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)]/80 px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)] sm:inline-flex">
                  /workspace/{org.slug}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={ROLE_BADGE_VARIANTS[memberRole]}>{roleLabel}</Badge>
                <SignOutButton compact />
              </div>
            </div>

            <nav
              aria-label="Điều hướng Workspace di động"
              className="flex items-center gap-1 overflow-x-auto border-t border-[var(--border-default)] px-4 py-1.5 md:hidden"
            >
              {navItems.map(({ href, labelKey, icon: Icon, exact }) => {
                const isActive = exact
                  ? activePath === href
                  : activePath === href || activePath.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors duration-150",
                      isActive
                        ? "border-[var(--accent-primary)]/20 bg-[var(--accent-primary-soft)] text-[var(--status-success-text)]"
                        : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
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
          </header>

          <main className={cn("flex-1", isFullBleedAts ? "p-0" : "p-4 sm:p-6")}>{children}</main>
        </div>
      </div>
    </div>
  );
}
