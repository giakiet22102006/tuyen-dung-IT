"use client";

import * as React from "react";
import { ArrowRight, Check } from "lucide-react";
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
  /** Auto-dismiss duration in ms under normal motion (default 3200ms). */
  durationMs?: number;
}

const ROLE_CONFIG: Record<
  WelcomeSplashRole,
  {
    label: string;
    variant: "sky" | "success" | "coral";
    steps: readonly [string, string, string];
  }
> = {
  candidate: {
    label: "Ứng viên IT",
    variant: "sky",
    steps: [
      "Nạp hồ sơ IT & mức độ hoàn thiện",
      "Đồng bộ Kho CV & Job Alerts",
      "Sẵn sàng chinh chiến!",
    ],
  },
  workspace: {
    label: "Workspace HR",
    variant: "success",
    steps: [
      "Mở không gian tuyển dụng",
      "Đồng bộ 3-Pane Mini-ATS",
      "Sẵn sàng đón nhân tài!",
    ],
  },
  admin: {
    label: "Quản trị 2FA",
    variant: "coral",
    steps: [
      "Xác thực phiên bảo mật 2FA",
      "Nạp bảng kiểm duyệt thời gian thực",
      "Hệ thống đã sẵn sàng!",
    ],
  },
  member: {
    label: "Thành viên VN.ITJobs",
    variant: "success",
    steps: [
      "Xác thực phiên đăng nhập",
      "Đồng bộ việc làm IT minh bạch",
      "Chào mừng bạn trở lại!",
    ],
  },
};

const CHEER_LINES = [
  "Hết mình hôm nay nha!",
  "Chạm cái nữa coi, vui quá!",
  "Chúc bạn chốt deal thật xịn!",
] as const;

const EXIT_ANIMATION_MS = 420;
const REDUCED_MOTION_DURATION_MS = 900;
const MIN_RESUME_MS = 950;
const TAP_EXTEND_MS = 1200;

function getTimeOfDayBubble(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) {
    return "Chào buổi sáng, săn job xịn thôi!";
  }
  if (hour >= 11 && hour < 14) {
    return "Nạp năng lượng buổi trưa nào!";
  }
  if (hour >= 14 && hour < 18) {
    return "Buổi chiều năng suất tối đa nhé!";
  }
  if (hour >= 18 && hour < 22) {
    return "Tối rồi vẫn cực kỳ chăm chỉ nha!";
  }
  return "Cú đêm code xịn hết nấc!";
}

/**
 * One-shot post-login 3-act welcome splash overlay (Option A, ~3.2s).
 *
 * - Reads & consumes the welcome trigger strictly inside `useEffect` (client-only,
 *   zero `useSearchParams()` SSR/hydration hazard).
 * - Uses solid compositor-only Daylight Mesh background (no full-screen backdrop-blur)
 *   so entrance, physics mascot motion, and curtain exit stay locked at 60fps.
 * - Pauses auto-dismiss while the user hovers/interacts with the mascot card and
 *   resumes cleanly on pointer leave; always dismissible immediately via "Vào ngay" or `Esc`.
 * - Automatically strips `?welcome=1` and clears `sessionStorage` so F5 never replays it.
 * - Respects `prefers-reduced-motion: reduce` by skipping spatial motion and closing briskly.
 */
export function LoginWelcomeSplash({
  userName,
  role = "candidate",
  roleLabel,
  durationMs = 3200,
}: LoginWelcomeSplashProps) {
  const [splashState, setSplashState] = React.useState<{
    phase: "hidden" | "visible" | "exiting";
    reducedMotion: boolean;
    bubbleText: string;
  }>({
    phase: "hidden",
    reducedMotion: false,
    bubbleText: "Chào bạn trở lại!",
  });
  const [completedSteps, setCompletedSteps] = React.useState(0);
  const [isPaused, setIsPaused] = React.useState(false);
  const [cheerCount, setCheerCount] = React.useState(0);

  const titleId = React.useId();
  const skipBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const consumedRef = React.useRef(false);
  const dismissedRef = React.useRef(false);

  // Pausable auto-dismiss bookkeeping
  const remainingMsRef = React.useRef(durationMs);
  const startedAtRef = React.useRef<number | null>(null);
  const holdTimerRef = React.useRef<number | null>(null);
  const reducedMotionRef = React.useRef(false);

  const clearHoldTimer = React.useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const dismiss = React.useCallback(
    (immediate = false) => {
      dismissedRef.current = true;
      clearHoldTimer();
      setSplashState((current) => {
        if (current.phase === "hidden") {
          return current;
        }
        if (immediate || current.reducedMotion) {
          return { ...current, phase: "hidden" };
        }
        return current.phase === "visible" ? { ...current, phase: "exiting" } : current;
      });
    },
    [clearHoldTimer],
  );

  const startHoldTimer = React.useCallback(
    (ms: number) => {
      clearHoldTimer();
      if (dismissedRef.current) {
        return;
      }
      remainingMsRef.current = Math.max(200, ms);
      startedAtRef.current = Date.now();
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        startedAtRef.current = null;
        if (dismissedRef.current) {
          return;
        }
        if (reducedMotionRef.current) {
          dismissedRef.current = true;
          setSplashState((current) => ({ ...current, phase: "hidden" }));
        } else {
          setSplashState((current) =>
            current.phase === "visible" ? { ...current, phase: "exiting" } : current,
          );
        }
      }, remainingMsRef.current);
    },
    [clearHoldTimer],
  );

  // Initial one-shot consume + show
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

    reducedMotionRef.current = prefersReduced;

    const autoHoldMs = prefersReduced
      ? Math.min(durationMs, REDUCED_MOTION_DURATION_MS)
      : durationMs;
    remainingMsRef.current = autoHoldMs;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || dismissedRef.current) {
        return;
      }
      setSplashState({
        phase: "visible",
        reducedMotion: prefersReduced,
        bubbleText: getTimeOfDayBubble(),
      });
      if (prefersReduced) {
        setCompletedSteps(3);
      }
      startHoldTimer(autoHoldMs);
    });

    return () => {
      cancelled = true;
      clearHoldTimer();
    };
  }, [durationMs, startHoldTimer, clearHoldTimer]);

  // Act 2: Staggered terminal checklist ticks
  React.useEffect(() => {
    if (splashState.phase !== "visible" || splashState.reducedMotion) {
      return;
    }

    const t1 = window.setTimeout(() => setCompletedSteps(1), 360);
    const t2 = window.setTimeout(() => setCompletedSteps(2), 1150);
    const t3 = window.setTimeout(() => setCompletedSteps(3), 1980);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [splashState.phase, splashState.reducedMotion]);

  // Act 3: Unmount cleanly after curtain exit finishes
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

  // Keyboard accessibility: focus skip action & allow Escape to close immediately
  React.useEffect(() => {
    if (splashState.phase === "hidden") {
      return;
    }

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

  function handlePointerEnter() {
    if (splashState.phase !== "visible" || splashState.reducedMotion || dismissedRef.current) {
      return;
    }
    if (startedAtRef.current !== null) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingMsRef.current = Math.max(MIN_RESUME_MS, remainingMsRef.current - elapsed);
      startedAtRef.current = null;
    }
    clearHoldTimer();
    setIsPaused(true);
  }

  function handlePointerLeave() {
    if (splashState.phase !== "visible" || splashState.reducedMotion || dismissedRef.current) {
      return;
    }
    setIsPaused(false);
    startHoldTimer(Math.max(MIN_RESUME_MS, remainingMsRef.current));
  }

  function handleMascotInteract() {
    if (splashState.phase !== "visible" || dismissedRef.current) {
      return;
    }
    const nextCheer = cheerCount + 1;
    setCheerCount(nextCheer);
    const cheerLine = CHEER_LINES[(nextCheer - 1) % CHEER_LINES.length] ?? CHEER_LINES[0];
    setSplashState((current) => ({ ...current, bubbleText: cheerLine }));

    // Extend timer on touch devices where pointerEnter/Leave may not hold state
    if (!isPaused) {
      const elapsed = startedAtRef.current !== null ? Date.now() - startedAtRef.current : 0;
      const nextRemaining = Math.max(MIN_RESUME_MS, remainingMsRef.current - elapsed + TAP_EXTEND_MS);
      startHoldTimer(nextRemaining);
    } else {
      remainingMsRef.current = Math.max(remainingMsRef.current, TAP_EXTEND_MS);
    }
  }

  if (splashState.phase === "hidden") {
    return null;
  }

  const { phase, reducedMotion, bubbleText } = splashState;
  const trimmedName = userName?.trim() ?? "";
  const greeting = trimmedName
    ? `Chào mừng trở lại, ${trimmedName}!`
    : "Chào mừng đến với VN.ITJobs!";
  const roleMeta = ROLE_CONFIG[role];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="login-welcome-splash"
      data-state={phase}
      data-paused={isPaused ? "true" : "false"}
      className={cn(
        "vn-splash-overlay fixed inset-0 z-50 flex flex-col items-center justify-center overscroll-contain bg-[#fafaf9] px-4",
        phase === "exiting" && "vn-splash-exiting",
      )}
    >
      {/* Compositor-friendly static Daylight Tri-Tone Mesh backdrop (no heavy full-screen blur) */}
      <div
        aria-hidden="true"
        className="vn-splash-backdrop pointer-events-none absolute inset-0"
      />

      <div
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        className="vn-splash-card relative z-10 flex w-full max-w-[476px] flex-col items-center rounded-3xl border border-[var(--border-default)] bg-white px-6 py-7 text-center shadow-[0_24px_60px_-24px_rgba(9,9,11,0.16)] sm:px-8 sm:py-8"
      >
        {/* Top Brand Identity */}
        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 shadow-[var(--shadow-crisp)]">
          <BrandMark variant="light" size={22} animated={false} />
          <BrandWordmark className="text-[15px] text-[var(--text-primary)]" />
        </div>

        {/* Interactive Animated Brand Mascot */}
        <BrandMascot
          animated={!reducedMotion}
          size="lg"
          speechBubble={bubbleText}
          interactive
          onInteract={handleMascotInteract}
          className="my-1"
        />

        {/* Role Context Badge */}
        <div className="mt-1">
          <Badge variant={roleMeta.variant} className="px-3 py-1 text-xs font-semibold">
            {roleLabel ?? roleMeta.label}
          </Badge>
        </div>

        {/* Personalized Greeting */}
        <h2
          id={titleId}
          className="mt-2.5 font-display text-2xl font-extrabold leading-tight tracking-[-0.015em] text-[var(--text-primary)] sm:text-[26px]"
        >
          {greeting}
        </h2>

        {/* Act 2: Staggered Terminal Readiness Checklist */}
        <ul
          aria-label="Tiến trình chuẩn bị không gian làm việc"
          className="mt-4 flex w-full max-w-[330px] flex-col gap-1.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-left"
        >
          {roleMeta.steps.map((stepText, idx) => {
            const done = completedSteps > idx;
            return (
              <li
                key={stepText}
                data-done={done ? "true" : "false"}
                className={cn(
                  "flex items-center gap-2 text-xs transition-colors duration-200",
                  done ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-muted)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
                    done
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                      : "border-[var(--border-strong)] bg-white",
                  )}
                >
                  {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                </span>
                <span className="truncate">{stepText}</span>
              </li>
            );
          })}
        </ul>

        {/* Smooth GPU-only Tri-Tone Progress Bar (pauses while hovering/playing with mascot) */}
        <div
          aria-hidden="true"
          className="mt-4 h-1.5 w-full max-w-[260px] overflow-hidden rounded-full bg-[var(--bg-subtle)]"
        >
          <div
            data-paused={isPaused ? "true" : "false"}
            className="vn-splash-progress h-full w-full rounded-full"
            style={
              {
                "--vn-splash-duration": `${durationMs}ms`,
              } as React.CSSProperties
            }
          />
        </div>

        {/* Interactive hint + Instant Skip Action */}
        <p className="mt-2.5 text-[11px] font-medium text-[var(--text-muted)]">
          {isPaused
            ? "Đang tạm dừng để bạn nghịch linh vật · Rời chuột hoặc bấm Vào ngay"
            : cheerCount > 0
              ? "Linh vật khoái chí lắm rồi! Bấm Vào ngay khi bạn sẵn sàng"
              : "Mẹo: Chạm vào linh vật để cổ vũ nhé!"}
        </p>

        <div className="mt-3.5 flex items-center gap-2">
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
