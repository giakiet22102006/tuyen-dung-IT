"use client";

import * as React from "react";
import { ArrowRight } from "lucide-react";
import { BrandMark, BrandWordmark } from "@/components/brand/brand-mark";
import { BrandMascot } from "@/components/brand/brand-mascot";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { consumeLoginWelcome } from "@/lib/welcome-splash";

export type WelcomeSplashRole = "candidate" | "workspace" | "admin" | "member";

export interface LoginWelcomeSplashProps {
  /** Signed-in user display name for personalized greeting. */
  userName?: string | null;
  /** Workspace / role context badge shown beneath the mascot. */
  role?: WelcomeSplashRole;
  /** Optional custom role label override (e.g. `Workspace HR · FPT Software`). */
  roleLabel?: string;
  /** Auto-dismiss duration in ms under normal motion (default 1850ms). */
  durationMs?: number;
}

const ROLE_BADGE_CONFIG: Record<
  WelcomeSplashRole,
  { label: string; variant: "sky" | "success" | "coral" }
> = {
  candidate: { label: "Ứng viên IT", variant: "sky" },
  workspace: { label: "Workspace HR", variant: "success" },
  admin: { label: "Quản trị 2FA", variant: "coral" },
  member: { label: "Thành viên VN.ITJobs", variant: "success" },
};

const EXIT_ANIMATION_MS = 320;
const REDUCED_MOTION_DURATION_MS = 700;

/**
 * One-shot post-login welcome splash overlay (Option A).
 *
 * - Reads & consumes the welcome trigger strictly inside `useEffect` (client-only,
 *   zero `useSearchParams()` SSR/hydration hazard).
 * - Automatically strips `?welcome=1` and clears `sessionStorage` so F5 / back
 *   navigation never replays the splash.
 * - Uses `overscroll-behavior: contain` instead of mutating `body` overflow to
 *   prevent scrollbar removal layout shift.
 * - Immediately dismissible via "Vào ngay" button or `Escape` key.
 * - Respects `prefers-reduced-motion: reduce` by skipping spatial curtain motion
 *   and closing briskly without stalling on `animationend`.
 */
export function LoginWelcomeSplash({
  userName,
  role = "candidate",
  roleLabel,
  durationMs = 1850,
}: LoginWelcomeSplashProps) {
  const [splashState, setSplashState] = React.useState<{
    phase: "hidden" | "visible" | "exiting";
    reducedMotion: boolean;
  }>({
    phase: "hidden",
    reducedMotion: false,
  });
  const titleId = React.useId();
  const skipBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const consumedRef = React.useRef(false);
  const dismissedRef = React.useRef(false);

  const dismiss = React.useCallback((immediate = false) => {
    dismissedRef.current = true;
    setSplashState((current) => {
      if (current.phase === "hidden") {
        return current;
      }
      if (immediate || current.reducedMotion) {
        return { ...current, phase: "hidden" };
      }
      return current.phase === "visible" ? { ...current, phase: "exiting" } : current;
    });
  }, []);

  React.useEffect(() => {
    if (dismissedRef.current) {
      return;
    }

    if (!consumedRef.current) {
      consumedRef.current = consumeLoginWelcome();
    }

    if (!consumedRef.current) {
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const autoHoldMs = prefersReduced
      ? Math.min(durationMs, REDUCED_MOTION_DURATION_MS)
      : durationMs;

    const showTimer = window.setTimeout(() => {
      if (!dismissedRef.current) {
        setSplashState({ phase: "visible", reducedMotion: prefersReduced });
      }
    }, 0);

    const holdTimer = window.setTimeout(() => {
      if (dismissedRef.current) {
        return;
      }
      if (prefersReduced) {
        dismissedRef.current = true;
        setSplashState({ phase: "hidden", reducedMotion: true });
      } else {
        setSplashState((current) =>
          current.phase === "visible" ? { ...current, phase: "exiting" } : current,
        );
      }
    }, autoHoldMs);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(holdTimer);
    };
  }, [durationMs]);

  React.useEffect(() => {
    if (splashState.phase !== "exiting") {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissedRef.current = true;
      setSplashState((current) => ({ ...current, phase: "hidden" }));
    }, EXIT_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [splashState.phase]);

  React.useEffect(() => {
    if (splashState.phase === "hidden") {
      return;
    }

    // Move keyboard focus onto the skip action so screen readers & Esc/Enter work naturally.
    skipBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [splashState.phase, dismiss]);

  if (splashState.phase === "hidden") {
    return null;
  }

  const { phase, reducedMotion } = splashState;

  const trimmedName = userName?.trim() ?? "";
  const greeting = trimmedName
    ? `Chào mừng trở lại, ${trimmedName}!`
    : "Chào mừng đến với VN.ITJobs!";
  const roleMeta = ROLE_BADGE_CONFIG[role];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="login-welcome-splash"
      data-state={phase}
      className={cn(
        "vn-splash-overlay fixed inset-0 z-50 flex flex-col items-center justify-center overscroll-contain bg-white/95 px-4 backdrop-blur-md",
        phase === "exiting" && "vn-splash-exiting",
      )}
    >
      {/* Bright Tri-Tone Daylight atmospheric mesh */}
      <div
        aria-hidden="true"
        className="vn-daylight-mesh pointer-events-none absolute inset-0 opacity-90"
      />

      <div className="vn-splash-card relative z-10 flex w-full max-w-[460px] flex-col items-center rounded-3xl border border-[var(--border-default)] bg-white/92 px-6 py-8 text-center shadow-[0_24px_60px_-24px_rgba(9,9,11,0.18)] backdrop-blur-sm sm:px-8 sm:py-9">
        {/* Top Brand Identity */}
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 shadow-[var(--shadow-crisp)]">
          <BrandMark variant="light" size={22} animated={false} />
          <BrandWordmark className="text-[15px] text-[var(--text-primary)]" />
        </div>

        {/* Animated Brand Mascot */}
        <BrandMascot animated={!reducedMotion} size="lg" className="my-1" />

        {/* Role Context Badge */}
        <div className="mt-2">
          <Badge variant={roleMeta.variant} className="px-3 py-1 text-xs font-semibold">
            {roleLabel ?? roleMeta.label}
          </Badge>
        </div>

        {/* Personalized Greeting */}
        <h2
          id={titleId}
          className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-[-0.015em] text-[var(--text-primary)] sm:text-[26px]"
        >
          {greeting}
        </h2>
        <p className="mt-1.5 max-w-[36ch] text-sm text-[var(--text-secondary)]">
          Đang chuẩn bị không gian làm việc IT minh bạch của bạn...
        </p>

        {/* Smooth GPU-only Tri-Tone Progress Bar */}
        <div
          aria-hidden="true"
          className="mt-5 h-1.5 w-full max-w-[240px] overflow-hidden rounded-full bg-[var(--bg-subtle)]"
        >
          <div
            className="vn-splash-progress h-full w-full rounded-full"
            style={
              {
                "--vn-splash-duration": `${durationMs}ms`,
              } as React.CSSProperties
            }
          />
        </div>

        {/* Instant Skip Action */}
        <div className="mt-5 flex items-center gap-2">
          <button
            ref={skipBtnRef}
            type="button"
            onClick={() => dismiss(true)}
            className={cn(buttonVariants({ variant: "default", size: "sm" }), "gap-1.5 px-4")}
          >
            <span>Vào ngay</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
          <span className="hidden items-center gap-1 text-xs text-[var(--text-muted)] sm:inline-flex">
            hoặc nhấn{" "}
            <kbd className="rounded border border-[var(--border-default)] border-b-2 bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
              Esc
            </kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
