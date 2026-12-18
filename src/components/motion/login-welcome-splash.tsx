"use client";

import * as React from "react";
import { ArrowRight, Check } from "lucide-react";
import { BrandMark, BrandWordmark } from "@/components/brand/brand-mark";
import {
  BrandMascot,
  type MascotMood,
  type MascotStickerEvent,
} from "@/components/brand/brand-mascot";
import {
  CalendarPinIcon,
  CopilotPrismIcon,
  FitGaugeDialIcon,
  NavAuditLogsCraftIcon,
  NavOrgModerationCraftIcon,
  NavSecurityCraftIcon,
  SalaryCoinsIcon,
  ScorecardBoardIcon,
  SlaPulseStampIcon,
  VerifiedSealIcon,
} from "@/components/icons/craft-icons";
import { TechLogo } from "@/components/icons/tech-logos";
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

const COMBO_LINES: Record<Exclude<MascotMood, "idle">, string> = {
  cheer: "Hết mình hôm nay nha!",
  cool: "Trùm IT lên sóng!",
  jetpack: "Full năng lượng, săn offer xịn thôi!",
};

interface AmbientCardConfig {
  id: string;
  slot: "top-left" | "bottom-left" | "top-right" | "bottom-right";
  badge: string;
  title: string;
  subtitle: string;
  toneClass: string;
  badgeClass: string;
  renderIcon: () => React.ReactNode;
}

const ROLE_AMBIENT_CARDS: Record<WelcomeSplashRole, readonly AmbientCardConfig[]> = {
  candidate: [
    {
      id: "cand-salary",
      slot: "top-left",
      badge: "Minh bạch",
      title: "45 – 65 triệu",
      subtitle: "Gross / Net Luật Thuế 2026",
      toneClass: "border-[#a7f3d0] shadow-[0_14px_30px_-14px_rgba(5,150,105,0.28)]",
      badgeClass: "bg-[#ecfdf5] text-[#065f46]",
      renderIcon: () => <SalaryCoinsIcon className="h-9 w-9" />,
    },
    {
      id: "cand-sla",
      slot: "bottom-left",
      badge: "Không ghost CV",
      title: "94% · ~18h",
      subtitle: "Tốc độ phản hồi thật từ HR",
      toneClass: "border-[#fed7aa] shadow-[0_14px_30px_-14px_rgba(234,88,12,0.24)]",
      badgeClass: "bg-[#fff7ed] text-[#9a3412]",
      renderIcon: () => <SlaPulseStampIcon className="h-8 w-8" />,
    },
    {
      id: "cand-ai",
      slot: "top-right",
      badge: "Copilot AI",
      title: "88% Fit AI",
      subtitle: "Gợi ý nâng điểm CV tức thì",
      toneClass: "border-[#bae6fd] shadow-[0_14px_30px_-14px_rgba(2,132,199,0.28)]",
      badgeClass: "bg-[#e0f2fe] text-[#075985]",
      renderIcon: () => <FitGaugeDialIcon className="h-8 w-8" />,
    },
    {
      id: "cand-cal",
      slot: "bottom-right",
      badge: "1 chạm",
      title: "Chốt lịch .ics",
      subtitle: "Tự chọn slot phỏng vấn IT",
      toneClass: "border-[#fed7aa] shadow-[0_14px_30px_-14px_rgba(234,88,12,0.24)]",
      badgeClass: "bg-[#fff7ed] text-[#9a3412]",
      renderIcon: () => <CalendarPinIcon className="h-9 w-9" />,
    },
  ],
  workspace: [
    {
      id: "hr-ats",
      slot: "top-left",
      badge: "Mini-ATS",
      title: "3-Pane Realtime",
      subtitle: "Duyệt CV & Scorecard nhanh",
      toneClass: "border-[#a7f3d0] shadow-[0_14px_30px_-14px_rgba(5,150,105,0.28)]",
      badgeClass: "bg-[#ecfdf5] text-[#065f46]",
      renderIcon: () => <ScorecardBoardIcon className="h-9 w-9" />,
    },
    {
      id: "hr-sla",
      slot: "bottom-left",
      badge: "Uy tín tuyển dụng",
      title: "94% · ~18h",
      subtitle: "Điểm SLA công khai trên JD",
      toneClass: "border-[#fed7aa] shadow-[0_14px_30px_-14px_rgba(234,88,12,0.24)]",
      badgeClass: "bg-[#fff7ed] text-[#9a3412]",
      renderIcon: () => <SlaPulseStampIcon className="h-8 w-8" />,
    },
    {
      id: "hr-ai",
      slot: "top-right",
      badge: "AI JD & CV",
      title: "Sàng lọc tức thì",
      subtitle: "Chấm độ khớp kỹ năng IT",
      toneClass: "border-[#bae6fd] shadow-[0_14px_30px_-14px_rgba(2,132,199,0.28)]",
      badgeClass: "bg-[#e0f2fe] text-[#075985]",
      renderIcon: () => <CopilotPrismIcon className="h-9 w-9" />,
    },
    {
      id: "hr-cal",
      slot: "bottom-right",
      badge: "Tự động",
      title: "Lịch phỏng vấn",
      subtitle: "Gửi slot rảnh & tải file .ics",
      toneClass: "border-[#fed7aa] shadow-[0_14px_30px_-14px_rgba(234,88,12,0.24)]",
      badgeClass: "bg-[#fff7ed] text-[#9a3412]",
      renderIcon: () => <CalendarPinIcon className="h-9 w-9" />,
    },
  ],
  admin: [
    {
      id: "adm-2fa",
      slot: "top-left",
      badge: "Bảo mật 2FA",
      title: "TOTP Đã xác thực",
      subtitle: "Phiên quản trị bảo vệ đa lớp",
      toneClass: "border-[#fed7aa] shadow-[0_14px_30px_-14px_rgba(234,88,12,0.24)]",
      badgeClass: "bg-[#fff7ed] text-[#9a3412]",
      renderIcon: () => <NavSecurityCraftIcon className="h-8 w-8" />,
    },
    {
      id: "adm-org",
      slot: "bottom-left",
      badge: "Kiểm duyệt",
      title: "Xác thực Domain",
      subtitle: "Lọc DN IT chính chủ 100%",
      toneClass: "border-[#bae6fd] shadow-[0_14px_30px_-14px_rgba(2,132,199,0.28)]",
      badgeClass: "bg-[#e0f2fe] text-[#075985]",
      renderIcon: () => <NavOrgModerationCraftIcon className="h-8 w-8" />,
    },
    {
      id: "adm-verified",
      slot: "top-right",
      badge: "39/39 Bảng RLS",
      title: "Cách ly Tenant",
      subtitle: "Bảo mật chuẩn PostgreSQL",
      toneClass: "border-[#a7f3d0] shadow-[0_14px_30px_-14px_rgba(5,150,105,0.28)]",
      badgeClass: "bg-[#ecfdf5] text-[#065f46]",
      renderIcon: () => <VerifiedSealIcon className="h-8 w-8" />,
    },
    {
      id: "adm-audit",
      slot: "bottom-right",
      badge: "Realtime",
      title: "Nhật ký Audit",
      subtitle: "Ghi vết đầy đủ lượt duyệt tin",
      toneClass: "border-[#bae6fd] shadow-[0_14px_30px_-14px_rgba(2,132,199,0.24)]",
      badgeClass: "bg-[#e0f2fe] text-[#075985]",
      renderIcon: () => <NavAuditLogsCraftIcon className="h-8 w-8" />,
    },
  ],
  member: [
    {
      id: "mem-salary",
      slot: "top-left",
      badge: "Minh bạch",
      title: "45 – 65 triệu",
      subtitle: "100% tin IT công khai lương",
      toneClass: "border-[#a7f3d0] shadow-[0_14px_30px_-14px_rgba(5,150,105,0.28)]",
      badgeClass: "bg-[#ecfdf5] text-[#065f46]",
      renderIcon: () => <SalaryCoinsIcon className="h-9 w-9" />,
    },
    {
      id: "mem-verified",
      slot: "bottom-left",
      badge: "Tin thật",
      title: "Verified Domain",
      subtitle: "Xác thực email tên miền DN",
      toneClass: "border-[#bae6fd] shadow-[0_14px_30px_-14px_rgba(2,132,199,0.28)]",
      badgeClass: "bg-[#e0f2fe] text-[#075985]",
      renderIcon: () => <VerifiedSealIcon className="h-8 w-8" />,
    },
    {
      id: "mem-ai",
      slot: "top-right",
      badge: "Copilot AI",
      title: "88% Fit AI",
      subtitle: "So khớp CV & lộ trình PV",
      toneClass: "border-[#bae6fd] shadow-[0_14px_30px_-14px_rgba(2,132,199,0.28)]",
      badgeClass: "bg-[#e0f2fe] text-[#075985]",
      renderIcon: () => <FitGaugeDialIcon className="h-8 w-8" />,
    },
    {
      id: "mem-sla",
      slot: "bottom-right",
      badge: "SLA thật",
      title: "94% · ~18h",
      subtitle: "Phản hồi rõ theo Timeline",
      toneClass: "border-[#fed7aa] shadow-[0_14px_30px_-14px_rgba(234,88,12,0.24)]",
      badgeClass: "bg-[#fff7ed] text-[#9a3412]",
      renderIcon: () => <SlaPulseStampIcon className="h-8 w-8" />,
    },
  ],
};

const AMBIENT_SLOT_CLASSES: Record<AmbientCardConfig["slot"], string> = {
  "top-left": "left-7 top-[21%] -rotate-2 vn-float-a 2xl:left-14",
  "bottom-left": "bottom-[21%] left-10 rotate-2 vn-float-b 2xl:left-20",
  "top-right": "right-7 top-[21%] rotate-2 vn-float-b 2xl:right-14",
  "bottom-right": "bottom-[21%] right-10 -rotate-2 vn-float-a 2xl:right-20",
};

const AMBIENT_DEV_GLYPHS = [
  { id: "g1", text: ">_", pos: "left-[16%] top-[15%]", tone: "text-[#059669]/55 border-[#a7f3d0]/70", delay: "0ms" },
  { id: "g2", text: "200 OK", pos: "right-[17%] top-[14%]", tone: "text-[#0284C7]/60 border-[#bae6fd]/75", delay: "600ms" },
  { id: "g3", text: "{ }", pos: "left-[24%] bottom-[16%]", tone: "text-[#0284C7]/55 border-[#bae6fd]/70", delay: "1200ms" },
  { id: "g4", text: "=>", pos: "right-[23%] bottom-[17%]", tone: "text-[#EA580C]/55 border-[#fed7aa]/75", delay: "900ms" },
  { id: "g5", text: "0ms", pos: "left-[7%] top-[50%]", tone: "text-[#059669]/50 border-[#a7f3d0]/65", delay: "400ms" },
  { id: "g6", text: "[ ]", pos: "right-[7%] top-[49%]", tone: "text-[#EA580C]/50 border-[#fed7aa]/65", delay: "1500ms" },
] as const;

const SPLASH_TECH_RIBBON = [
  "TypeScript",
  "Next.js",
  "React",
  "Go",
  "PostgreSQL",
  "Docker",
  "Kubernetes",
  "AWS",
  "Rust",
  "Redis",
] as const;

const EXIT_ANIMATION_MS = 420;
const REDUCED_MOTION_DURATION_MS = 900;
const MIN_RESUME_MS = 950;
const TAP_EXTEND_MS = 1800;
const STAGE_PARALLAX_X = 20;
const STAGE_PARALLAX_Y = 14;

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
  const [comboStep, setComboStep] = React.useState<0 | 1 | 2 | 3>(0);

  const titleId = React.useId();
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const skipBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const consumedRef = React.useRef(false);
  const dismissedRef = React.useRef(false);
  const parallaxRafRef = React.useRef<number | null>(null);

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

  // 2.5D pointer counter-parallax across stage backdrop layers (rAF, zero React re-renders)
  React.useEffect(() => {
    if (splashState.phase !== "visible" || splashState.reducedMotion) {
      return;
    }

    let pendingX = 0;
    let pendingY = 0;

    const applyStageOffset = (x: number, y: number) => {
      const el = overlayRef.current;
      if (!el) {
        return;
      }
      el.style.setProperty("--vn-stage-x", `${x.toFixed(2)}px`);
      el.style.setProperty("--vn-stage-y", `${y.toFixed(2)}px`);
    };

    const flushParallax = () => {
      parallaxRafRef.current = null;
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const nx = Math.max(-1, Math.min(1, (pendingX - vw / 2) / (vw / 2)));
      const ny = Math.max(-1, Math.min(1, (pendingY - vh / 2) / (vh / 2)));
      applyStageOffset(nx * STAGE_PARALLAX_X, ny * STAGE_PARALLAX_Y);
    };

    const onPointerMove = (event: PointerEvent) => {
      pendingX = event.clientX;
      pendingY = event.clientY;
      if (parallaxRafRef.current === null) {
        parallaxRafRef.current = window.requestAnimationFrame(flushParallax);
      }
    };

    const onReset = () => applyStageOffset(0, 0);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("blur", onReset);
    document.addEventListener("mouseleave", onReset);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", onReset);
      document.removeEventListener("mouseleave", onReset);
      if (parallaxRafRef.current !== null) {
        window.cancelAnimationFrame(parallaxRafRef.current);
        parallaxRafRef.current = null;
      }
    };
  }, [splashState.phase, splashState.reducedMotion]);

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

  function extendDismissTimer() {
    // Extend timer on touch devices or rapid combo taps so the splash doesn't vanish mid-combo
    if (!isPaused) {
      const elapsed = startedAtRef.current !== null ? Date.now() - startedAtRef.current : 0;
      const nextRemaining = Math.max(MIN_RESUME_MS, remainingMsRef.current - elapsed + TAP_EXTEND_MS);
      startHoldTimer(nextRemaining);
    } else {
      remainingMsRef.current = Math.max(remainingMsRef.current, TAP_EXTEND_MS);
    }
  }

  function handleMascotInteract(mood: Exclude<MascotMood, "idle">, nextCombo: 1 | 2 | 3) {
    if (splashState.phase !== "visible" || dismissedRef.current) {
      return;
    }
    setComboStep(nextCombo);
    setSplashState((current) => ({ ...current, bubbleText: COMBO_LINES[mood] }));
    extendDismissTimer();
  }

  function handleStickerInteract(sticker: MascotStickerEvent) {
    if (splashState.phase !== "visible" || dismissedRef.current) {
      return;
    }
    setSplashState((current) => ({ ...current, bubbleText: sticker.quip }));
    extendDismissTimer();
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
  const ambientCards = ROLE_AMBIENT_CARDS[role];

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="login-welcome-splash"
      data-state={phase}
      data-paused={isPaused ? "true" : "false"}
      className={cn(
        "vn-splash-overlay fixed inset-0 z-50 flex flex-col items-center justify-between overflow-x-clip overflow-y-auto overscroll-contain bg-[#fafaf9] px-5 py-7 sm:px-10 sm:py-9",
        phase === "exiting" && "vn-splash-exiting",
      )}
    >
      {/* Full-bleed Stage Backdrop Enclosure (strictly clipped so parallax/oversized layers never add scrollbars) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Layer 0: Full-bleed Drifting Daylight Tri-Tone Mesh, Dot Matrix & Concentric Orbital Rings */}
        <div className="vn-splash-backdrop absolute -inset-10" />
        <div className="vn-splash-dots absolute inset-0 opacity-60" />
        <div
          data-testid="splash-orbital-rings"
          className="vn-splash-parallax-far absolute inset-0 flex items-center justify-center"
        >
          {/* Outer rotating architectural dashed orbit */}
          <div className="vn-splash-orbit-outer relative h-[640px] w-[640px] rounded-full border border-dashed border-[#10B981]/24 sm:h-[780px] sm:w-[780px]">
            <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-[#10B981]/60 shadow-[0_0_0_4px_rgba(16,185,129,0.14)]" />
            <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#38BDF8]/65 shadow-[0_0_0_4px_rgba(56,189,248,0.14)]" />
          </div>
          {/* Inner counter-rotating sky/coral dashed orbit */}
          <div className="vn-splash-orbit-inner absolute h-[430px] w-[430px] rounded-full border border-dashed border-[#0284C7]/20 sm:h-[520px] sm:w-[520px]">
            <span className="absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 translate-x-1/2 rounded-full bg-[#FB923C]/70 shadow-[0_0_0_4px_rgba(251,146,60,0.15)]" />
          </div>
        </div>

        {/* Layer 1: Mid-depth Parallax Floating Dev Syntax Tokens (tablet & desktop) */}
        <div
          data-testid="splash-ambient-glyphs"
          className="vn-splash-parallax-mid absolute inset-0 hidden md:block"
        >
          {AMBIENT_DEV_GLYPHS.map((glyph) => (
            <span
              key={glyph.id}
              style={{ animationDelay: glyph.delay }}
              className={cn(
                "vn-splash-glyph absolute rounded-full border bg-white/65 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-tight shadow-[0_6px_16px_-10px_rgba(9,9,11,0.18)]",
                glyph.pos,
                glyph.tone,
              )}
            >
              {glyph.text}
            </span>
          ))}
        </div>

        {/* Layer 2: Foreground 2.5D Role-Aware Floating Context Cards on Desktop Flanks */}
        <div
          data-testid="splash-ambient-cards"
          className="vn-splash-parallax-near absolute inset-0 hidden xl:block"
        >
          {ambientCards.map((card) => (
            <div
              key={card.id}
              className={cn(
                "absolute flex w-[244px] items-center gap-3 rounded-2xl border bg-white/90 px-3.5 py-3 text-left",
                AMBIENT_SLOT_CLASSES[card.slot],
                card.toneClass,
              )}
            >
              <div className="shrink-0">{card.renderIcon()}</div>
              <div className="min-w-0 flex-1">
                <span
                  className={cn(
                    "inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    card.badgeClass,
                  )}
                >
                  {card.badge}
                </span>
                <p className="mt-1 truncate font-display text-sm font-extrabold tabular-nums text-[var(--text-primary)]">
                  {card.title}
                </p>
                <p className="truncate text-[11px] font-medium text-[var(--text-muted)]">
                  {card.subtitle}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Bar: Full-width brand header + quick Escape hint */}
      <header className="relative z-10 flex w-full max-w-[1160px] items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2.5 rounded-full border border-[var(--border-default)] bg-white/90 px-4 py-1.5 shadow-[var(--shadow-crisp)]">
          <BrandMark variant="light" size={26} animated={false} />
          <BrandWordmark className="text-[17px] text-[var(--text-primary)]" />
        </div>

        <div className="flex items-center gap-3">
          <Badge variant={roleMeta.variant} className="px-3.5 py-1 text-xs font-semibold">
            {roleLabel ?? roleMeta.label}
          </Badge>
          <button
            type="button"
            onClick={() => dismiss(true)}
            className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-white/85 px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-white hover:text-[var(--text-primary)] sm:inline-flex"
          >
            <span>Bỏ qua</span>
            <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
              Esc
            </kbd>
          </button>
        </div>
      </header>

      {/* Center Full-Bleed Hero Stage (no boxed modal container) */}
      <div
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        className="vn-splash-card relative z-10 my-auto flex w-full max-w-[920px] flex-col items-center py-6 text-center"
      >
        {/* Full-Stage Interactive Animated Brand Mascot */}
        <BrandMascot
          animated={!reducedMotion}
          size="xl"
          speechBubble={bubbleText}
          interactive
          onInteract={handleMascotInteract}
          onStickerInteract={handleStickerInteract}
          className="mb-2"
        />

        {/* Hero-Scale Personalized Greeting */}
        <h2
          id={titleId}
          className="mt-2 max-w-[22ch] font-display text-3xl font-extrabold leading-[1.16] tracking-[-0.015em] text-[var(--text-primary)] sm:max-w-none sm:text-5xl"
        >
          {greeting}
        </h2>

        {/* Act 2: Wide Horizontal Readiness Checklist Pills */}
        <ul
          aria-label="Tiến trình chuẩn bị không gian làm việc"
          className="mt-6 flex w-full max-w-[820px] flex-wrap items-center justify-center gap-2.5 sm:gap-3"
        >
          {roleMeta.steps.map((stepText, idx) => {
            const done = completedSteps > idx;
            return (
              <li
                key={stepText}
                data-done={done ? "true" : "false"}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs shadow-[var(--shadow-crisp)] transition-colors duration-200 sm:text-sm",
                  done
                    ? "border-[#a7f3d0] bg-white font-semibold text-[var(--text-primary)]"
                    : "border-[var(--border-default)] bg-white/75 text-[var(--text-muted)]",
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
                <span>{stepText}</span>
              </li>
            );
          })}
        </ul>

        {/* Primary CTA + Interactive Hint */}
        <div className="mt-7 flex flex-col items-center gap-3">
          <button
            ref={skipBtnRef}
            type="button"
            onClick={() => dismiss(true)}
            className={cn(
              buttonVariants({ variant: "default", size: "lg" }),
              "h-11 gap-2 rounded-full px-7 text-sm font-semibold shadow-[0_12px_28px_-10px_rgba(5,150,105,0.45)]",
            )}
          >
            <span>Vào ngay</span>
            <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>

          <p className="text-xs font-medium text-[var(--text-muted)]">
            {comboStep === 1
              ? "Combo 1/3 · Chạm thêm phát nữa để lên kính râm pixel!"
              : comboStep === 2
                ? "Combo 2/3 · Quá ngầu! Chạm phát thứ 3 bật Turbo Jetpack!"
                : comboStep === 3
                  ? "Combo 3/3 · Turbo Jetpack kích hoạt! Bấm Vào ngay khi bạn sẵn sàng"
                  : isPaused
                    ? "Đang tạm dừng để bạn nghịch Dev-Bot · Chạm linh vật hoặc sticker xung quanh nhé!"
                    : "Mẹo: Di chuột xem Dev-Bot nghiêng 3D · Chạm liên tiếp 3 lần để đổi tư thế!"}
          </p>
        </div>
      </div>

      {/* Bottom Edge: Ambient Tech Stack Ticker + Wide Tri-Tone Progress Track */}
      <footer className="relative z-10 flex w-full max-w-[820px] flex-col items-center gap-3 pt-2">
        <div
          aria-hidden="true"
          data-testid="splash-tech-ribbon"
          data-axis="x"
          data-paused={isPaused ? "true" : "false"}
          style={{ "--vn-marquee-duration": "32s" } as React.CSSProperties}
          className="vn-marquee vn-splash-ribbon-mask w-full overflow-hidden"
        >
          <div className="vn-marquee-track flex w-max items-center gap-2.5 py-0.5">
            {[0, 1].map((dupIndex) => (
              <div
                key={dupIndex}
                className="flex shrink-0 items-center gap-2.5 pr-2.5"
              >
                {SPLASH_TECH_RIBBON.map((tech) => (
                  <span
                    key={`${dupIndex}-${tech}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)]/90 bg-white/80 px-3 py-1 text-xs font-medium text-[var(--text-secondary)] shadow-[0_4px_12px_-8px_rgba(9,9,11,0.12)]"
                  >
                    <TechLogo name={tech} className="h-3.5 w-3.5 shrink-0" />
                    <span>{tech}</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="h-1.5 w-full max-w-[520px] overflow-hidden rounded-full bg-black/[0.06]"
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
      </footer>
    </div>
  );
}
