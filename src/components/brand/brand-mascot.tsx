"use client";

import * as React from "react";
import Image from "next/image";
import {
  CalendarPinIcon,
  CopilotPrismIcon,
  SalaryCoinsIcon,
  VerifiedSealIcon,
} from "@/components/icons/craft-icons";
import { cn } from "@/lib/utils";

export type MascotMood = "idle" | "cheer" | "cool" | "jetpack";

export interface MascotStickerEvent {
  id: "salary" | "copilot" | "verified" | "calendar";
  label: string;
  quip: string;
}

export interface BrandMascotProps {
  /** Enable 3D cartoon float, poof clouds, shockwave, comic notes & confetti burst (reduced-motion safe). */
  animated?: boolean;
  /** Compact size for inline embeds, `lg` for medium stage, or `xl` for full-screen welcome stage. */
  size?: "md" | "lg" | "xl";
  /** Optional cartoon speech bubble popped above the mascot head. */
  speechBubble?: string | null;
  /** Enable click/tap 3-pose combo Easter eggs, 3D pointer tilt, and clickable orbiting stickers. */
  interactive?: boolean;
  /** Fired whenever the user clicks the mascot (passes the newly triggered mood & combo index 1..3). */
  onInteract?: (mood: Exclude<MascotMood, "idle">, comboStep: 1 | 2 | 3) => void;
  /** Fired whenever the user clicks one of the 4 orbiting Duotone craft stickers. */
  onStickerInteract?: (sticker: MascotStickerEvent) => void;
  className?: string;
}

interface ConfettiPiece {
  id: string;
  shape: "pill" | "diamond" | "dot" | "ring" | "tri";
  color: string;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
}

const CONFETTI_BURST: readonly ConfettiPiece[] = [
  { id: "c1", shape: "pill", color: "#10B981", tx: "-186px", ty: "-86px", rot: "-28deg", delay: "40ms" },
  { id: "c2", shape: "diamond", color: "#38BDF8", tx: "190px", ty: "-80px", rot: "42deg", delay: "70ms" },
  { id: "c3", shape: "dot", color: "#FB923C", tx: "-228px", ty: "16px", rot: "0deg", delay: "100ms" },
  { id: "c4", shape: "tri", color: "#FBBF24", tx: "232px", ty: "22px", rot: "22deg", delay: "120ms" },
  { id: "c5", shape: "ring", color: "#0284C7", tx: "-142px", ty: "92px", rot: "0deg", delay: "150ms" },
  { id: "c6", shape: "dot", color: "#059669", tx: "148px", ty: "88px", rot: "0deg", delay: "170ms" },
  { id: "c7", shape: "pill", color: "#FB923C", tx: "-78px", ty: "-112px", rot: "18deg", delay: "90ms" },
  { id: "c8", shape: "diamond", color: "#10B981", tx: "86px", ty: "-108px", rot: "-32deg", delay: "130ms" },
  { id: "c9", shape: "ring", color: "#EA580C", tx: "-164px", ty: "-30px", rot: "0deg", delay: "160ms" },
  { id: "c10", shape: "tri", color: "#38BDF8", tx: "168px", ty: "-24px", rot: "-26deg", delay: "190ms" },
  { id: "c11", shape: "pill", color: "#0284C7", tx: "-274px", ty: "-44px", rot: "14deg", delay: "140ms" },
  { id: "c12", shape: "diamond", color: "#FB923C", tx: "278px", ty: "-38px", rot: "-24deg", delay: "180ms" },
];

interface StickerConfig extends MascotStickerEvent {
  slotClass: string;
  borderClass: string;
  shadowClass: string;
  positionXl: string;
  positionLg: string;
  positionMd: string;
  lookX: number;
  lookY: number;
  renderIcon: (className: string) => React.ReactNode;
}

const ORBIT_STICKERS: readonly StickerConfig[] = [
  {
    id: "salary",
    label: "Lương IT minh bạch",
    quip: "Lương Gross – Net rõ ràng, chuẩn Luật Thuế 2026!",
    slotClass: "vn-mascot-sticker-1",
    borderClass: "border-[#a7f3d0]",
    shadowClass: "shadow-[0_10px_24px_-8px_rgba(5,150,105,0.28)]",
    positionXl: "left-1 top-2 sm:left-10 sm:top-4",
    positionLg: "left-2 top-2 sm:left-3",
    positionMd: "left-1 top-1",
    lookX: -5,
    lookY: -2.8,
    renderIcon: (cls) => <SalaryCoinsIcon className={cls} />,
  },
  {
    id: "copilot",
    label: "Trợ lý nghề nghiệp AI",
    quip: "Bấm Ctrl+K bất cứ lúc nào để gọi Copilot AI nhé!",
    slotClass: "vn-mascot-sticker-2",
    borderClass: "border-[#bae6fd]",
    shadowClass: "shadow-[0_10px_24px_-8px_rgba(2,132,199,0.28)]",
    positionXl: "right-1 top-2 sm:right-10 sm:top-4",
    positionLg: "right-2 top-2 sm:right-3",
    positionMd: "right-1 top-1",
    lookX: 5,
    lookY: -2.8,
    renderIcon: (cls) => <CopilotPrismIcon className={cls} />,
  },
  {
    id: "verified",
    label: "Công ty xác thực domain",
    quip: "100% doanh nghiệp xác thực domain, nói không với job ảo!",
    slotClass: "vn-mascot-sticker-3",
    borderClass: "border-[#bae6fd]",
    shadowClass: "shadow-[0_10px_24px_-8px_rgba(2,132,199,0.24)]",
    positionXl: "bottom-2 left-3 sm:bottom-5 sm:left-20",
    positionLg: "bottom-3 left-4 sm:left-6",
    positionMd: "bottom-1 left-2",
    lookX: -4.8,
    lookY: 2.6,
    renderIcon: (cls) => <VerifiedSealIcon className={cls} />,
  },
  {
    id: "calendar",
    label: "Chốt lịch phỏng vấn 1 chạm",
    quip: "Đặt lịch phỏng vấn 1 chạm, tải ngay file lịch .ics!",
    slotClass: "vn-mascot-sticker-4",
    borderClass: "border-[#fed7aa]",
    shadowClass: "shadow-[0_10px_24px_-8px_rgba(234,88,12,0.24)]",
    positionXl: "bottom-2 right-2 sm:bottom-5 sm:right-16",
    positionLg: "bottom-3 right-3 sm:right-5",
    positionMd: "bottom-1 right-2",
    lookX: 4.8,
    lookY: 2.6,
    renderIcon: (cls) => <CalendarPinIcon className={cls} />,
  },
];

const POSE_ASSETS = {
  idle: {
    src: "/images/mascot/devbot-idle.webp",
    testId: "brand-mascot-pose-idle",
  },
  cool: {
    src: "/images/mascot/devbot-cool.webp",
    testId: "brand-mascot-pose-cool",
  },
  jetpack: {
    src: "/images/mascot/devbot-jetpack.webp",
    testId: "brand-mascot-pose-jetpack",
  },
} as const;

const CHEER_DURATION_MS = 920;
const SPECIAL_MOOD_DURATION_MS = 2800;
const MAX_LOOK_X = 5.2;
const MAX_LOOK_Y = 3.2;

/**
 * Animated 3D Clay VN.ITJobs Dev-Bot Mascot:
 * - Pre-matted 512×512 transparent WebP 3D clay renders (26–30 KB each) featuring pearl-white
 *   floating capsule silhouette, Emerald/Sky ear-fins, glossy dark visor, and embossed `>_` chest shield
 * - 60fps 3D perspective tilt tracking (`--vn-tilt-x/y` + `--vn-look-x/y`) via rAF with zero React re-renders
 * - Cartoon FX layers: landing puff clouds ("poof!"), shockwave ring, floating musical/code notes,
 *   comic hand-wave arcs, Jetpack speed lines, and 12-piece 360-degree Tri-Tone confetti burst
 * - 3-pose interactive combo: (1) Cheer jump → (2) 3D Pixel Sunglasses + Thumbs-up → (3) Turbo Jetpack Launch
 * - 4 stationary-target orbiting Duotone stickers that tilt Dev-Bot toward them and quip
 */
export function BrandMascot({
  animated = true,
  size = "lg",
  speechBubble,
  interactive = false,
  onInteract,
  onStickerInteract,
  className,
}: BrandMascotProps) {
  const isXl = size === "xl";
  const isLarge = size === "lg" || isXl;

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const moodTimerRef = React.useRef<number | null>(null);
  const rafIdRef = React.useRef<number | null>(null);
  const glanceLockedRef = React.useRef(false);

  const [burstKey, setBurstKey] = React.useState(0);
  const [mood, setMood] = React.useState<MascotMood>("idle");
  const [comboCount, setComboCount] = React.useState(0);
  const [activeStickerId, setActiveStickerId] = React.useState<MascotStickerEvent["id"] | null>(
    null,
  );

  const setLookOffset = React.useCallback((x: number, y: number) => {
    const el = rootRef.current;
    if (!el) {
      return;
    }
    const tiltY = (x / MAX_LOOK_X) * 15;
    const tiltX = -(y / MAX_LOOK_Y) * 10;
    el.style.setProperty("--vn-look-x", `${x.toFixed(2)}px`);
    el.style.setProperty("--vn-look-y", `${y.toFixed(2)}px`);
    el.style.setProperty("--vn-tilt-x", `${tiltX.toFixed(2)}deg`);
    el.style.setProperty("--vn-tilt-y", `${tiltY.toFixed(2)}deg`);
  }, []);

  React.useEffect(() => {
    return () => {
      if (moodTimerRef.current !== null) {
        window.clearTimeout(moodTimerRef.current);
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  // 60fps compositor-only 3D tilt tracking via CSS custom properties (zero React re-renders)
  React.useEffect(() => {
    if (!interactive || !animated) {
      setLookOffset(0, 0);
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setLookOffset(0, 0);
      return;
    }

    let pendingX = 0;
    let pendingY = 0;

    const flushLook = () => {
      rafIdRef.current = null;
      if (glanceLockedRef.current) {
        return;
      }
      const stage = stageRef.current;
      if (!stage) {
        return;
      }
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = pendingX - cx;
      const dy = pendingY - cy;
      const nx = Math.max(-1, Math.min(1, dx / 260));
      const ny = Math.max(-1, Math.min(1, dy / 220));
      setLookOffset(nx * MAX_LOOK_X, ny * MAX_LOOK_Y);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (glanceLockedRef.current) {
        return;
      }
      pendingX = event.clientX;
      pendingY = event.clientY;
      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(flushLook);
      }
    };

    const onPointerLeave = () => {
      if (!glanceLockedRef.current) {
        setLookOffset(0, 0);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("blur", onPointerLeave);
    document.addEventListener("mouseleave", onPointerLeave);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", onPointerLeave);
      document.removeEventListener("mouseleave", onPointerLeave);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [interactive, animated, setLookOffset]);

  function scheduleMoodReset(delayMs: number) {
    if (moodTimerRef.current !== null) {
      window.clearTimeout(moodTimerRef.current);
    }
    moodTimerRef.current = window.setTimeout(() => {
      setMood("idle");
      moodTimerRef.current = null;
    }, delayMs);
  }

  function handleCheer() {
    const nextCombo = ((comboCount % 3) + 1) as 1 | 2 | 3;
    const nextMood: Exclude<MascotMood, "idle"> =
      nextCombo === 1 ? "cheer" : nextCombo === 2 ? "cool" : "jetpack";

    setComboCount(nextCombo);
    setMood(nextMood);
    setBurstKey((prev) => prev + 1);
    setActiveStickerId(null);
    glanceLockedRef.current = false;

    scheduleMoodReset(nextMood === "cheer" ? CHEER_DURATION_MS : SPECIAL_MOOD_DURATION_MS);
    onInteract?.(nextMood, nextCombo);
  }

  function handleStickerHover(sticker: StickerConfig) {
    if (!interactive || !animated) {
      return;
    }
    glanceLockedRef.current = true;
    setLookOffset(sticker.lookX, sticker.lookY);
  }

  function handleStickerLeave() {
    glanceLockedRef.current = false;
  }

  function handleStickerClick(sticker: StickerConfig) {
    glanceLockedRef.current = true;
    setLookOffset(sticker.lookX, sticker.lookY);
    setActiveStickerId(sticker.id);
    setBurstKey((prev) => prev + 1);
    setMood("cheer");
    scheduleMoodReset(CHEER_DURATION_MS);
    onStickerInteract?.({
      id: sticker.id,
      label: sticker.label,
      quip: sticker.quip,
    });
  }

  const isCheering = mood !== "idle";
  const isCool = mood === "cool";
  const isJetpack = mood === "jetpack";
  const activePose: keyof typeof POSE_ASSETS = isCool
    ? "cool"
    : isJetpack
      ? "jetpack"
      : "idle";

  const characterBoxClass = isXl
    ? "h-[212px] w-[212px] sm:h-[268px] sm:w-[268px]"
    : isLarge
      ? "h-[172px] w-[172px] sm:h-[188px] sm:w-[188px]"
      : "h-[126px] w-[126px]";

  const mascotCharacter = (
    <div
      ref={stageRef}
      data-testid="brand-mascot-3d-stage"
      className={cn(
        "relative z-10 inline-flex shrink-0 items-center justify-center overflow-visible",
        characterBoxClass,
      )}
    >
      {/* Re-triggerable cartoon shockwave ring & puff ("poof!") landing clouds */}
      <div
        key={`fx-${burstKey}`}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible"
      >
        <span
          className={cn(
            "vn-mascot-shockwave absolute h-36 w-36 rounded-full border-2 sm:h-44 sm:w-44",
            isCool
              ? "border-[#38BDF8]/70"
              : isJetpack
                ? "border-[#FB923C]/75"
                : "border-[#10B981]/65",
          )}
        />
        {/* Left cartoon poof cloud */}
        <svg
          viewBox="0 0 48 30"
          fill="none"
          className="vn-mascot-poof-left absolute bottom-5 left-4 h-7 w-11 sm:bottom-6 sm:left-6 sm:h-8 sm:w-12"
        >
          <path
            d="M12 24H37C41.4 24 45 20.6 45 16.4C45 12.5 42 9.3 38.2 8.9C36.9 4.4 32.7 1 27.6 1C22.2 1 17.8 4.9 16.9 10.1C15.8 9.6 14.5 9.3 13.2 9.3C8.7 9.3 5 12.7 5 16.9C5 20.8 8.1 24 12 24Z"
            fill="#FFFFFF"
            fillOpacity="0.92"
            stroke="#BAE6FD"
            strokeWidth="1.8"
          />
        </svg>
        {/* Right cartoon poof cloud */}
        <svg
          viewBox="0 0 48 30"
          fill="none"
          className="vn-mascot-poof-right absolute bottom-5 right-4 h-7 w-11 sm:bottom-6 sm:right-6 sm:h-8 sm:w-12"
        >
          <path
            d="M12 24H37C41.4 24 45 20.6 45 16.4C45 12.5 42 9.3 38.2 8.9C36.9 4.4 32.7 1 27.6 1C22.2 1 17.8 4.9 16.9 10.1C15.8 9.6 14.5 9.3 13.2 9.3C8.7 9.3 5 12.7 5 16.9C5 20.8 8.1 24 12 24Z"
            fill="#FFFFFF"
            fillOpacity="0.92"
            stroke="#A7F3D0"
            strokeWidth="1.8"
          />
        </svg>
      </div>

      {/* Cartoon ambient music note & code spark floating near headphones */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        className="vn-mascot-note-1 pointer-events-none absolute -right-1 top-3 h-5 w-5 text-[#0284C7] sm:right-0 sm:top-4 sm:h-6 sm:w-6"
      >
        <path
          d="M9 18V6L19 4V16"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="6.5" cy="18" r="2.8" fill="#10B981" />
        <circle cx="16.5" cy="16" r="2.8" fill="#38BDF8" />
      </svg>

      <svg
        aria-hidden="true"
        viewBox="0 0 28 20"
        fill="none"
        className="vn-mascot-note-2 pointer-events-none absolute left-1 top-2 h-5 w-7 text-[#059669] sm:left-2 sm:top-3"
      >
        <path
          d="M9 5L4 10L9 15M19 5L24 10L19 15M15.5 3.5L12.5 16.5"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Comic waving motion arcs beside raised waving hand (idle/cheer) */}
      {activePose === "idle" ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 28 36"
          fill="none"
          className="vn-mascot-comic-wave pointer-events-none absolute left-0 top-[44%] h-8 w-6 text-[#10B981] sm:-left-1 sm:h-9 sm:w-7"
        >
          <path
            d="M18 6C12 12 12 24 18 30"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M10 10C6 14.5 6 21.5 10 26"
            stroke="#38BDF8"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      ) : null}

      {/* Comic vertical speedlines flanking Dev-Bot in Combo 3 Turbo Jetpack */}
      {isJetpack ? (
        <svg
          aria-hidden="true"
          data-testid="brand-mascot-jetpack"
          viewBox="0 0 220 220"
          fill="none"
          className="vn-mascot-speedlines pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <path
            d="M16 42V94M28 118V166M204 38V92M192 114V162"
            stroke="#38BDF8"
            strokeOpacity="0.72"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M8 96V132M212 92V128"
            stroke="#FB923C"
            strokeOpacity="0.65"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      ) : null}

      {/* Soft Tri-Tone pedestal reflection + dynamic oval ground shadow synced 1:1 (2.4s) with float */}
      <div
        aria-hidden="true"
        data-testid="brand-mascot-floor-glow"
        className={cn(
          "vn-mascot-floor-glow pointer-events-none absolute bottom-0.5 h-6 w-40 rounded-full blur-md sm:bottom-1 sm:h-7 sm:w-48",
          isCool
            ? "bg-[#38BDF8]/30"
            : isJetpack
              ? "bg-[#FB923C]/35"
              : "bg-[#10B981]/28",
        )}
      />
      <div
        aria-hidden="true"
        className="vn-mascot-shadow pointer-events-none absolute bottom-1.5 h-3.5 w-28 rounded-full bg-[#09090B]/12 blur-[2px] sm:bottom-2 sm:h-4 sm:w-36"
      />

      {/* Floating + 3D perspective-tilted 3D Clay Dev-Bot sprite container */}
      <div className="vn-mascot-body relative z-10 h-full w-full">
        <div
          className="vn-mascot-3d-tilt relative h-full w-full"
          data-testid={isCool ? "brand-mascot-sunglasses" : "brand-mascot-headphones"}
        >
          {(["idle", "cool", "jetpack"] as const).map((poseKey) => {
            const isCurrent = activePose === poseKey;
            const asset = POSE_ASSETS[poseKey];
            return (
              <div
                key={isCurrent ? `${poseKey}-${burstKey}` : poseKey}
                data-testid={asset.testId}
                data-active={isCurrent ? "true" : "false"}
                aria-hidden={!isCurrent}
                className={cn(
                  "absolute inset-0 flex items-center justify-center",
                  isCurrent
                    ? "vn-mascot-3d-pose-active opacity-100"
                    : "pointer-events-none opacity-0",
                )}
              >
                <Image
                  src={asset.src}
                  alt=""
                  width={512}
                  height={512}
                  priority
                  unoptimized
                  draggable={false}
                  className="h-full w-full select-none object-contain drop-shadow-[0_14px_22px_rgba(9,9,11,0.12)]"
                />
              </div>
            );
          })}

          {/* Living glass visor glint sweep & subtle LED aura (compositor-only, reduced-motion safe) */}
          <div
            aria-hidden="true"
            data-testid="brand-mascot-visor-sheen"
            className="pointer-events-none absolute left-[25%] top-[23%] h-[25%] w-[50%] overflow-hidden rounded-[44%]"
          >
            <span
              className={cn(
                "vn-mascot-visor-aura absolute inset-0 rounded-[44%]",
                isCool
                  ? "bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22),transparent_70%)]"
                  : isJetpack
                    ? "bg-[radial-gradient(ellipse_at_center,rgba(251,146,60,0.22),transparent_70%)]"
                    : "bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.2),transparent_70%)]",
              )}
            />
            <span className="vn-mascot-visor-sheen-bar absolute -inset-y-2 left-0 w-10 bg-gradient-to-r from-transparent via-white/55 to-transparent" />
          </div>

          {/* Pulsing radial thruster aura beneath jetpack nozzle in Combo 3 */}
          {isJetpack ? (
            <span
              aria-hidden="true"
              data-testid="brand-mascot-thruster-aura"
              className="vn-mascot-jetpack-aura pointer-events-none absolute bottom-[4%] left-1/2 h-10 w-16 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(251,146,60,0.55)_0%,rgba(251,191,36,0.28)_50%,transparent_75%)] blur-[3px]"
            />
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={rootRef}
      data-testid="brand-mascot"
      data-animate={animated ? "true" : "false"}
      data-cheering={isCheering ? "true" : "false"}
      data-mood={mood}
      data-combo={String(comboCount)}
      className={cn(
        "vn-mascot relative inline-flex select-none flex-col items-center justify-center",
        isXl
          ? "min-h-[268px] w-full max-w-[348px] sm:min-h-[328px] sm:max-w-[680px]"
          : isLarge
            ? "min-h-[214px] w-[280px] sm:min-h-[236px] sm:w-[316px]"
            : "min-h-[144px] w-[204px]",
        className,
      )}
    >
      {/* Animated cartoon speech bubble */}
      {speechBubble ? (
        <div
          key={speechBubble}
          data-testid="brand-mascot-bubble"
          className={cn(
            "vn-mascot-bubble relative z-20 mb-2 inline-flex items-center rounded-2xl border bg-white font-semibold shadow-[0_10px_26px_-10px_rgba(5,150,105,0.34)]",
            isCool
              ? "border-[#bae6fd] text-[#075985]"
              : isJetpack
                ? "border-[#fed7aa] text-[#9a3412]"
                : "border-[#a7f3d0] text-[#065f46]",
            isXl ? "px-4 py-2 text-sm sm:px-5 sm:py-2.5 sm:text-[15px]" : "px-3.5 py-1.5 text-xs",
          )}
        >
          <span>{speechBubble}</span>
          <span
            aria-hidden="true"
            className={cn(
              "absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r bg-white",
              isCool
                ? "border-[#bae6fd]"
                : isJetpack
                  ? "border-[#fed7aa]"
                  : "border-[#a7f3d0]",
            )}
          />
        </div>
      ) : null}

      <div
        className={cn(
          "relative inline-flex items-center justify-center",
          isXl
            ? "h-[224px] w-full sm:h-[278px]"
            : isLarge
              ? "h-[184px] w-full sm:h-[200px]"
              : "h-[134px] w-full",
        )}
      >
        {/* 360-degree Tri-Tone geometric confetti burst (re-triggers on cheer & combo) */}
        <div
          key={burstKey}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible"
        >
          {CONFETTI_BURST.map((piece) => (
            <span
              key={piece.id}
              className="vn-mascot-confetti-piece absolute"
              style={
                {
                  "--vn-tx": piece.tx,
                  "--vn-ty": piece.ty,
                  "--vn-rot": piece.rot,
                  "--vn-delay": piece.delay,
                } as React.CSSProperties
              }
            >
              {piece.shape === "pill" ? (
                <span
                  className="block h-1.5 w-3.5 rounded-full"
                  style={{ backgroundColor: piece.color }}
                />
              ) : null}
              {piece.shape === "diamond" ? (
                <span
                  className="block h-2.5 w-2.5 rounded-[2px]"
                  style={{ backgroundColor: piece.color }}
                />
              ) : null}
              {piece.shape === "dot" ? (
                <span
                  className="block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: piece.color }}
                />
              ) : null}
              {piece.shape === "ring" ? (
                <span
                  className="block h-2.5 w-2.5 rounded-full border-2"
                  style={{ borderColor: piece.color }}
                />
              ) : null}
              {piece.shape === "tri" ? (
                <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none">
                  <path d="M6 1L11 10H1L6 1Z" fill={piece.color} />
                </svg>
              ) : null}
            </span>
          ))}
        </div>

        {/* Orbiting Duotone Craft Stickers (stationary hit-targets + floating inner badges) */}
        {ORBIT_STICKERS.map((sticker) => {
          const iconSizeClass =
            sticker.id === "verified"
              ? isXl
                ? "h-7 w-7 sm:h-9 sm:w-9"
                : isLarge
                  ? "h-6 w-6"
                  : "h-4 w-4"
              : isXl
                ? "h-8 w-8 sm:h-11 sm:w-11"
                : isLarge
                  ? "h-8 w-8"
                  : "h-6 w-6";

          const badgeClass = cn(
            sticker.slotClass,
            "vn-mascot-sticker-badge inline-flex items-center justify-center rounded-2xl border bg-white",
            sticker.borderClass,
            sticker.shadowClass,
            isXl ? "p-2 sm:p-2.5" : isLarge ? "p-1.5" : "p-1",
          );

          const slotPositionClass = isXl
            ? sticker.positionXl
            : isLarge
              ? sticker.positionLg
              : sticker.positionMd;

          if (!interactive) {
            return (
              <span
                key={sticker.id}
                aria-hidden="true"
                className={cn("pointer-events-none absolute", slotPositionClass)}
              >
                <span className={badgeClass}>{sticker.renderIcon(iconSizeClass)}</span>
              </span>
            );
          }

          const isSelected = activeStickerId === sticker.id;
          return (
            <button
              key={sticker.id}
              type="button"
              data-testid={`brand-mascot-sticker-${sticker.id}`}
              aria-label={`Khám phá sticker: ${sticker.label}`}
              title={sticker.label}
              onPointerEnter={() => handleStickerHover(sticker)}
              onPointerLeave={handleStickerLeave}
              onFocus={() => handleStickerHover(sticker)}
              onBlur={handleStickerLeave}
              onClick={() => handleStickerClick(sticker)}
              className={cn(
                "vn-mascot-sticker-btn group absolute z-20 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]",
                slotPositionClass,
              )}
            >
              <span
                className={cn(
                  badgeClass,
                  isSelected && "ring-2 ring-[var(--accent-primary)] ring-offset-2",
                )}
              >
                {sticker.renderIcon(iconSizeClass)}
              </span>
            </button>
          );
        })}

        {/* Core 3D Mascot Character (clickable 3-combo Easter egg button when interactive) */}
        {interactive ? (
          <button
            type="button"
            onClick={handleCheer}
            aria-label="Chạm vào linh vật VN.ITJobs để cổ vũ"
            title="Chạm liên tiếp 3 lần để mở combo 3D!"
            className="group relative z-10 inline-flex cursor-pointer items-center justify-center rounded-3xl p-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-primary)]"
          >
            {mascotCharacter}
          </button>
        ) : (
          mascotCharacter
        )}
      </div>
    </div>
  );
}
