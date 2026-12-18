"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Briefcase,
  Building2,
  Calculator,
  User,
  LayoutDashboard,
  Shield,
  ChevronDown,
  LogOut,
} from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand/brand-mark";
import { buttonVariants } from "@/components/ui/button";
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
import { authClient } from "@/lib/auth-client";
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
  /**
   * `dark`: the page opens on an Obsidian hero (homepage). The header blends
   * into the stage at y = 0, then turns into crisp light glass once scrolled,
   * and <main> becomes full-bleed so sections own their own containers.
   */
  heroTone?: "dark" | "light";
  /** Render <main> full-bleed without max-w container padding (used by homepage). */
  fullBleed?: boolean;
}

const PUBLIC_NAV_ITEMS = [
  { href: "/search", labelKey: "nav.jobs" as const, icon: Briefcase },
  { href: "/companies", labelKey: "nav.companies" as const, icon: Building2 },
  { href: "/salary", labelKey: "nav.salary" as const, icon: Calculator },
];

const SCROLL_THRESHOLD_PX = 12;

function subscribeToScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/**
 * useSyncExternalStore instead of useEffect+setState: no tearing, no extra
 * render on mount, and the server snapshot (false) keeps SSR markup stable.
 * The boolean snapshot means React only re-renders when the threshold flips.
 */
function useIsScrolled(): boolean {
  return React.useSyncExternalStore(
    subscribeToScroll,
    () => window.scrollY > SCROLL_THRESHOLD_PX,
    () => false,
  );
}

/** Isolated so `useRouter` is only required when a signed-in user is rendered. */
function SignOutMenuItem() {
  const router = useRouter();

  async function handleSignOut() {
    try {
      await authClient.signOut();
    } catch {
      toast.error("Không thể đăng xuất lúc này. Vui lòng thử lại.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <DropdownMenuItem
      onClick={handleSignOut}
      className="text-[var(--status-danger-text)] hover:bg-[var(--status-danger-soft)] focus-visible:bg-[var(--status-danger-soft)]"
    >
      <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <span>{t("common.signOut")}</span>
    </DropdownMenuItem>
  );
}

export function PublicShell({
  children,
  user,
  heroTone = "light",
  fullBleed = false,
}: PublicShellProps) {
  const [copilotOpen, setCopilotOpen] = React.useState(false);
  const isScrolled = useIsScrolled();
  const isDark = heroTone === "dark" && !isScrolled;

  React.useEffect(() => {
    const onOpenCopilot = () => setCopilotOpen(true);
    window.addEventListener("vnitjobs:open-copilot", onOpenCopilot);
    return () => window.removeEventListener("vnitjobs:open-copilot", onOpenCopilot);
  }, []);

  const navLinkClass = cn(
    "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors duration-150",
    isDark
      ? "text-[var(--stage-text-muted)] hover:bg-white/[0.06] hover:text-[var(--stage-text)]"
      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
  );

  const chromeButtonClass = cn(
    "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.985] motion-reduce:active:scale-100",
    isDark
      ? "border-[var(--stage-border)] bg-[var(--stage-surface)] text-[var(--stage-text)] hover:border-[var(--stage-border-strong)] hover:bg-[var(--stage-elevated)]"
      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(9,9,11,0.05)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]",
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header
        data-tone={isDark ? "dark" : "light"}
        className={cn(
          "vn-header sticky top-0 z-30 border-b",
          isDark
            ? "vn-stage border-white/[0.08] bg-[var(--stage-bg)] text-[var(--stage-text)]"
            : "border-[var(--border-default)] bg-white/90 text-[var(--text-primary)] backdrop-blur-md",
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-6">
            <Link
              href="/"
              className={cn(
                "flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md font-display text-[17px] font-bold tracking-[-0.025em]",
                isDark ? "text-[var(--stage-text)]" : "text-[var(--text-primary)]",
              )}
            >
              <BrandMark variant={isDark ? "dark" : "light"} size={30} viewTransitionName />
              <span>{t("common.brand")}</span>
            </Link>

            <nav aria-label="Điều hướng chính" className="hidden items-center gap-0.5 md:flex">
              {PUBLIC_NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => (
                <Link key={href} href={href} className={navLinkClass}>
                  <Icon className="h-4 w-4 opacity-80" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t(labelKey)}</span>
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              className={cn(chromeButtonClass, "h-9 w-9 justify-center px-0 sm:w-auto sm:px-3")}
            >
              <Sparkles
                className={cn(
                  "h-4 w-4 shrink-0",
                  isDark ? "text-[var(--accent-sky-bright)]" : "text-[var(--accent-sky)]",
                )}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="sr-only sm:not-sr-only">{t("nav.aiCopilot")}</span>
              {/* Thin 3D keycap: heavier bottom border reads as key depth. */}
              <kbd
                className={cn(
                  "hidden min-w-[30px] items-center justify-center rounded-[5px] border border-b-2 px-1.5 py-px font-mono text-[11px] font-medium leading-4 sm:inline-flex",
                  isDark
                    ? "border-white/15 border-b-white/25 bg-[var(--stage-elevated)] text-[var(--stage-text-muted)]"
                    : "border-[var(--border-default)] border-b-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)]",
                )}
              >
                {t("nav.aiShortcut")}
              </kbd>
            </button>

            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger className={chromeButtonClass}>
                  <User className="h-4 w-4 shrink-0 opacity-70" strokeWidth={1.75} aria-hidden="true" />
                  <span className="max-w-[96px] truncate sm:max-w-[120px]">{user.name}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" strokeWidth={1.75} aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>
                    <div className="truncate font-medium text-[var(--text-primary)]">{user.name}</div>
                    <div className="truncate text-xs font-normal text-[var(--text-muted)]">{user.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/candidate">
                      <User className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t("nav.candidate")}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/workspace">
                      <LayoutDashboard className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t("nav.workspace")}</span>
                    </Link>
                  </DropdownMenuItem>
                  {user.platformRole === "admin" || user.platformRole === "superadmin" ? (
                    <DropdownMenuItem asChild>
                      <Link href="/admin">
                        <Shield className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("nav.admin")}</span>
                      </Link>
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <SignOutMenuItem />
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/auth/sign-in"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                    isDark &&
                      "text-[var(--stage-text-muted)] hover:bg-white/[0.06] hover:text-[var(--stage-text)]",
                  )}
                >
                  {t("common.signIn")}
                </Link>
                <Link href="/auth/sign-up" className={buttonVariants({ variant: "default", size: "sm" })}>
                  {t("common.signUp")}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main
        className={cn(
          "w-full flex-1",
          heroTone === "dark" || fullBleed
            ? null
            : "mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8",
        )}
      >
        {children}
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
          <div className="flex max-w-sm flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <BrandMark size={28} animated={false} />
              <span className="font-display text-base font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                {t("common.brand")}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{t("footer.tagline")}</p>
            <Badge variant="success" className="self-start">
              {t("common.freeBeta")}
            </Badge>
          </div>

          <nav aria-label="Sản phẩm" className="flex flex-col gap-2.5 text-sm">
            <span className="font-semibold text-[var(--text-primary)]">{t("footer.groupProduct")}</span>
            {PUBLIC_NAV_ITEMS.map(({ href, labelKey }) => (
              <Link
                key={href}
                href={href}
                className="self-start text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
              >
                {t(labelKey)}
              </Link>
            ))}
          </nav>

          <nav aria-label="Liên kết chân trang" className="flex flex-col gap-2.5 text-sm">
            <span className="font-semibold text-[var(--text-primary)]">{t("footer.groupCompany")}</span>
            <Link
              href="/about"
              className="self-start text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.about")}
            </Link>
            <Link
              href="/contact"
              className="self-start text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.contact")}
            </Link>
            <Link
              href="/docs"
              className="self-start text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.docs")}
            </Link>
            <Link
              href="/privacy"
              className="self-start text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--accent-primary)]"
            >
              {t("footer.privacy")}
            </Link>
          </nav>
        </div>
        <div className="border-t border-[var(--border-default)]">
          <p className="mx-auto w-full max-w-[1200px] px-4 py-4 text-[13px] text-[var(--text-muted)] sm:px-6 lg:px-8">
            {t("footer.copyright")}
          </p>
        </div>
      </footer>

      <CopilotDrawer open={copilotOpen} onOpenChange={setCopilotOpen} />
    </div>
  );
}
