"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Briefcase,
  Building2,
  Flag,
  LayoutDashboard,
  ScrollText,
  Tag,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface AdminNavLinksProps {
  pendingOrgsCount: number;
  pendingJobsCount: number;
  openReportsCount: number;
}

export function AdminNavLinks({
  pendingOrgsCount,
  pendingJobsCount,
  openReportsCount,
}: AdminNavLinksProps) {
  const pathname = usePathname() ?? "";

  const items = [
    { href: "/admin", label: "Tổng quan", icon: LayoutDashboard, exact: true, count: null },
    {
      href: "/admin/organizations",
      label: "Duyệt Công ty",
      icon: Building2,
      exact: false,
      count: pendingOrgsCount,
    },
    {
      href: "/admin/jobs",
      label: "Duyệt Tin tuyển dụng",
      icon: Briefcase,
      exact: false,
      count: pendingJobsCount,
    },
    {
      href: "/admin/skills",
      label: t("adminOps.navSkills"),
      icon: Tag,
      exact: false,
      count: null,
    },
    {
      href: "/admin/reports",
      label: t("adminOps.navReports"),
      icon: Flag,
      exact: false,
      count: openReportsCount,
    },
    {
      href: "/admin/audit-logs",
      label: t("adminOps.navAuditLogs"),
      icon: ScrollText,
      exact: false,
      count: null,
    },
  ] as const;

  return (
    <nav
      aria-label="Điều hướng quản trị hệ thống"
      className="border-t border-[var(--border-default)] bg-[var(--bg-surface)]"
    >
      <div className="mx-auto flex w-full max-w-[1400px] items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
        {items.map(({ href, label, icon: Icon, exact, count }) => {
          const isActive = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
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
              <span>{label}</span>
              {count !== null ? (
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums",
                    count > 0
                      ? "border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral-text)]"
                      : "border-transparent bg-[var(--bg-subtle)] font-medium text-[var(--text-muted)]",
                  )}
                >
                  {count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
