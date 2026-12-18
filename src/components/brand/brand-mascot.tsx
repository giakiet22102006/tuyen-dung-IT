"use client";

import * as React from "react";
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
  /** Enable physics hop, winking eyes, waving hand, radar pulse & confetti burst (reduced-motion safe). */
  animated?: boolean;
  /** Compact size for inline embeds, `lg` for medium stage, or `xl` for full-screen welcome stage. */
  size?: "md" | "lg" | "xl";
  /** Optional cartoon speech bubble popped above the mascot head. */
  speechBubble?: string | null;
  /** Enable click/tap combo Easter eggs, live eye-tracking, and clickable orbiting stickers. */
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
  { id: "c1", shape: "pill", color: "#10B981", tx: "-180px", ty: "-84px", rot: "-28deg", delay: "40ms" },
  { id: "c2", shape: "diamond", color: "#38BDF8", tx: "184px", ty: "-78px", rot: "42deg", delay: "70ms" },
  { id: "c3", shape: "dot", color: "#FB923C", tx: "-220px", ty: "14px", rot: "0deg", delay: "100ms" },
  { id: "c4", shape: "tri", color: "#FBBF24", tx: "224px", ty: "22px", rot: "22deg", delay: "120ms" },
  { id: "c5", shape: "ring", color: "#0284C7", tx: "-136px", ty: "88px", rot: "0deg", delay: "150ms" },
  { id: "c6", shape: "dot", color: "#059669", tx: "142px", ty: "84px", rot: "0deg", delay: "170ms" },
  { id: "c7", shape: "pill", color: "#FB923C", tx: "-76px", ty: "-104px", rot: "18deg", delay: "90ms" },
  { id: "c8", shape: "diamond", color: "#10B981", tx: "84px", ty: "-100px", rot: "-32deg", delay: "130ms" },
  { id: "c9", shape: "ring", color: "#EA580C", tx: "-158px", ty: "-28px", rot: "0deg", delay: "160ms" },
  { id: "c10", shape: "tri", color: "#38BDF8", tx: "162px", ty: "-22px", rot: "-26deg", delay: "190ms" },
  { id: "c11", shape: "pill", color: "#0284C7", tx: "-268px", ty: "-44px", rot: "14deg", delay: "140ms" },
  { id: "c12", shape: "diamond", color: "#FB923C", tx: "272px", ty: "-38px", rot: "-24deg", delay: "180ms" },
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

const CHEER_DURATION_MS = 920;
const SPECIAL_MOOD_DURATION_MS = 2800;
const MAX_LOOK_X = 5.2;
const MAX_LOOK_Y = 3.2;

/**
 * Animated VN.ITJobs "Dev-Bot Đeo Tai Nghe" Brand Mascot evolved from `<BrandMark />`:
 * - Obsidian rounded-square body (`#09090B`) with glossy OLED visor bezel + micro terminal LEDs
 * - Over-ear Electric Sky developer headphones, Emerald EQ ear-cups & curved boom mic
 * - Live 60fps pointer eye-tracking via rAF + CSS custom properties (`--vn-look-x/y`, zero React re-renders)
 * - 3-tier Easter-Egg click combo: (1) Cheer `> ^` hop → (2) 8-bit Pixel Sunglasses → (3) Turbo Jetpack flames
 * - 4 clickable/hoverable Duotone craft stickers that make Dev-Bot glance toward them and quip
 *
 * All keyframes live in `globals.css` using ONLY compositor-friendly `transform` and `opacity`
 * behind `@media (prefers-reduced-motion: no-preference)`.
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
  const svgRef = React.useRef<SVGSVGElement | null>(null);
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
    el.style.setProperty("--vn-look-x", `${x.toFixed(2)}px`);
    el.style.setProperty("--vn-look-y", `${y.toFixed(2)}px`);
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

  // 60fps compositor-only eye tracking via CSS custom properties (zero React re-renders)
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
      const svg = svgRef.current;
      if (!svg) {
        return;
      }
      const rect = svg.getBoundingClientRect();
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

  const mascotSvg = (
    <svg
      ref={svgRef}
      viewBox="-24 -26 208 194"
      fill="none"
      focusable="false"
      aria-hidden="true"
      className={cn(
        "relative z-10 shrink-0 overflow-visible",
        isXl
          ? "h-[196px] w-[206px] sm:h-[238px] sm:w-[250px]"
          : isLarge
            ? "h-[164px] w-[172px] sm:h-[176px] sm:w-[186px]"
            : "h-[120px] w-[126px]",
      )}
    >
      {/* Dynamic ground shadow synced with gravity hop / jetpack hover */}
      <ellipse
        className="vn-mascot-shadow"
        cx="80"
        cy="148"
        rx="40"
        ry="7"
        fill="#09090B"
        fillOpacity="0.12"
      />

      {/* Whole hopping / hovering mascot body */}
      <g className="vn-mascot-body">
        {/* Combo 3: Turbo Jetpack Booster Pods + Tri-Tone Thruster Flames */}
        {isJetpack ? (
          <g data-testid="brand-mascot-jetpack">
            {/* Speed streaks */}
            <path
              d="M6 52V78M154 50V76M14 96V112M146 94V110"
              stroke="#38BDF8"
              strokeOpacity="0.55"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {/* Left & right metallic thruster nozzles */}
            <rect
              x="44"
              y="114"
              width="16"
              height="16"
              rx="5"
              fill="#18181B"
              stroke="#38BDF8"
              strokeWidth="2"
            />
            <rect
              x="100"
              y="114"
              width="16"
              height="16"
              rx="5"
              fill="#18181B"
              stroke="#38BDF8"
              strokeWidth="2"
            />
            {/* Left thruster flame */}
            <g className="vn-mascot-thruster-flame">
              <path d="M46 130C46 144 50 154 52 158C54 154 58 144 58 130Z" fill="#FB923C" />
              <path d="M48.5 130C48.5 139 50.8 147 52 150C53.2 147 55.5 139 55.5 130Z" fill="#FBBF24" />
              <path d="M50.3 130C50.3 135 51.4 140 52 142C52.6 140 53.7 135 53.7 130Z" fill="#34D399" />
            </g>
            {/* Right thruster flame */}
            <g className="vn-mascot-thruster-flame">
              <path d="M102 130C102 144 106 154 108 158C110 154 114 144 114 130Z" fill="#FB923C" />
              <path d="M104.5 130C104.5 139 106.8 147 108 150C109.2 147 111.5 139 111.5 130Z" fill="#FBBF24" />
              <path d="M106.3 130C106.3 135 107.4 140 108 142C108.6 140 109.7 135 109.7 130Z" fill="#34D399" />
            </g>
          </g>
        ) : null}

        {/* Left expressive arm (raises up in triumph during Jetpack, bobs gently otherwise) */}
        <g className="vn-mascot-hand-left">
          {isJetpack ? (
            <>
              <path
                d="M35 92C18 82 10 66 7 49"
                stroke="#18181B"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <circle cx="6.5" cy="46" r="8" fill="#18181B" />
              <circle cx="6.5" cy="46" r="3.4" fill="#38BDF8" />
            </>
          ) : (
            <>
              <path
                d="M35 98C21 103 11 98 7.5 89"
                stroke="#18181B"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <circle cx="7" cy="86.5" r="7.5" fill="#18181B" />
              <circle cx="7" cy="86.5" r="3.2" fill="#38BDF8" />
            </>
          )}
        </g>

        {/* Right cheering waving hand */}
        <g className="vn-mascot-hand-right">
          <path
            d={isJetpack ? "M125 90C142 80 150 64 153 47" : "M126 94C141 86 149 71 152 54"}
            stroke="#18181B"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <circle cx={isJetpack ? "153.5" : "152.5"} cy={isJetpack ? "44" : "51"} r="8" fill="#18181B" />
          <circle cx={isJetpack ? "153.5" : "152.5"} cy={isJetpack ? "44" : "51"} r="3.4" fill="#10B981" />
        </g>

        {/* Little hopping sneakers / feet with crisp Tri-Tone accents */}
        <g>
          <rect x="52" y="122" width="19" height="11" rx="5.5" fill="#18181B" />
          <rect x="89" y="122" width="19" height="11" rx="5.5" fill="#18181B" />
          <rect x="55" y="125" width="8" height="2.8" rx="1.4" fill="#10B981" />
          <rect x="92" y="125" width="8" height="2.8" rx="1.4" fill="#38BDF8" />
          <circle cx="66.5" cy="126.4" r="1.4" fill="#FAFAFA" />
          <circle cx="103.5" cy="126.4" r="1.4" fill="#FAFAFA" />
        </g>

        {/* Top-right Emerald Idea Antenna + expanding radar ripple (peeking cleanly over headband) */}
        <g className="vn-mascot-antenna">
          <path
            d="M111 32L120 11"
            stroke="#18181B"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <circle
            className="vn-mascot-signal-ring"
            cx="122"
            cy="6"
            r="10"
            stroke="#10B981"
            strokeWidth="2.2"
            fill="none"
          />
          <circle
            className="vn-mascot-bulb-glow"
            cx="122"
            cy="6"
            r="11.5"
            fill="#10B981"
            fillOpacity="0.22"
          />
          <circle
            cx="122"
            cy="6"
            r="7"
            fill="#10B981"
            stroke="#18181B"
            strokeWidth="2.4"
          />
          <circle cx="119.8" cy="3.8" r="2" fill="#ECFDF5" />
        </g>

        {/* Signature Phong cách 1: Over-Ear Developer Headphones (subtle inverse parallax) */}
        <g className="vn-mascot-headset-track" data-testid="brand-mascot-headphones">
          {/* Outer ink headband arch */}
          <path
            d="M27 76C27 17 133 17 133 76"
            stroke="#18181B"
            strokeWidth="12"
            strokeLinecap="round"
            fill="none"
          />
          {/* Electric Sky main headband */}
          <path
            d="M27 76C27 17 133 17 133 76"
            stroke="#0284C7"
            strokeWidth="6.8"
            strokeLinecap="round"
            fill="none"
          />
          {/* Top comfort cushion & glossy highlight */}
          <path
            d="M57 25C71 19 89 19 103 25"
            stroke="#38BDF8"
            strokeWidth="5.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M64 22.5C74 19.5 86 19.5 96 22.5"
            stroke="#E0F2FE"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
          />

          {/* Left earcup shell + cushion + Emerald EQ indicator */}
          <rect
            x="19"
            y="63"
            width="16"
            height="34"
            rx="8"
            fill="#18181B"
            stroke="#38BDF8"
            strokeWidth="2.2"
          />
          <rect x="29" y="67" width="6" height="26" rx="3" fill="#27272A" />
          <rect className="vn-mascot-eq-bar" x="23.5" y="72" width="3" height="16" rx="1.5" fill="#10B981" />

          {/* Right earcup shell + cushion + Coral/Sky EQ indicator */}
          <rect
            x="125"
            y="63"
            width="16"
            height="34"
            rx="8"
            fill="#18181B"
            stroke="#38BDF8"
            strokeWidth="2.2"
          />
          <rect x="125" y="67" width="6" height="26" rx="3" fill="#27272A" />
          <rect
            className="vn-mascot-eq-bar"
            x="133.5"
            y="72"
            width="3"
            height="16"
            rx="1.5"
            fill="#FB923C"
          />
        </g>

        {/* Signature BrandMark Obsidian Rounded-Square Body */}
        <rect
          x="35"
          y="38"
          width="90"
          height="88"
          rx="25"
          fill="#09090B"
          stroke="#27272A"
          strokeWidth="2.5"
        />

        {/* Glossy OLED Terminal Visor Faceplate */}
        <rect
          x="42"
          y="46"
          width="76"
          height="72"
          rx="18"
          fill="#111827"
          stroke="#1F2937"
          strokeWidth="1.5"
        />
        {/* Diagonal glass sheen across OLED visor */}
        <path
          d="M52 47H78L55 72H43V56C43 51 47 47 52 47Z"
          fill="#FFFFFF"
          fillOpacity="0.08"
        />
        {/* Micro terminal window status dots (Emerald · Sky · Coral) */}
        <circle cx="52" cy="54" r="2.2" fill="#10B981" />
        <circle cx="59" cy="54" r="2.2" fill="#38BDF8" />
        <circle cx="66" cy="54" r="2.2" fill="#FB923C" />

        {/* Live Eye-Tracking Face Cluster (moves smoothly via --vn-look-x / --vn-look-y) */}
        <g className="vn-mascot-face-track">
          {/* Warm cheek blushes (brighter when cheering/jetpack) */}
          <ellipse
            cx="53"
            cy="95"
            rx={isCheering ? 6.5 : 5.2}
            ry={isCheering ? 3.6 : 2.9}
            fill="#FB923C"
            fillOpacity={isCheering ? 0.78 : 0.45}
          />
          <ellipse
            cx="107"
            cy="95"
            rx={isCheering ? 6.5 : 5.2}
            ry={isCheering ? 3.6 : 2.9}
            fill="#38BDF8"
            fillOpacity={isCheering ? 0.78 : 0.45}
          />

          {/* Expressive Eyes: Left ">" chevron + Right expressive eye */}
          <g className="vn-mascot-eyes">
            <path
              d="M54 69L66 78L54 87"
              fill="none"
              stroke="#FAFAFA"
              strokeWidth="5.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {mood === "cheer" ? (
              <path
                d="M90 80C93 72 103 72 106 80"
                fill="none"
                stroke="#FAFAFA"
                strokeWidth="5.6"
                strokeLinecap="round"
              />
            ) : isJetpack ? (
              <g className="vn-mascot-pupil-track">
                {/* Thrilled bright star-spark eye for Turbo Jetpack */}
                <path
                  d="M98 67L100.8 74.2L108 77L100.8 79.8L98 87L95.2 79.8L88 77L95.2 74.2Z"
                  fill="#38BDF8"
                />
                <circle cx="98" cy="77" r="2.4" fill="#FAFAFA" />
              </g>
            ) : (
              <g>
                <rect x="92" y="68" width="12.5" height="19" rx="6.25" fill="#FAFAFA" />
                <g className="vn-mascot-pupil-track">
                  <circle cx="98.2" cy="76.5" r="3.6" fill="#0284C7" />
                  <circle cx="96.8" cy="74.2" r="1.5" fill="#E0F2FE" />
                </g>
              </g>
            )}
          </g>

          {/* Combo 2: 8-bit Pixel "Deal With It" Sunglasses */}
          {isCool ? (
            <g className="vn-mascot-shades" data-testid="brand-mascot-sunglasses">
              {/* Bridge + outer temples */}
              <rect x="44" y="69" width="72" height="4.5" fill="#09090B" />
              {/* Left pixel lens */}
              <rect x="48" y="69" width="28" height="15" rx="2" fill="#09090B" stroke="#38BDF8" strokeWidth="1.5" />
              <rect x="52" y="84" width="20" height="3.5" fill="#09090B" />
              {/* Left diagonal pixel shine */}
              <rect x="52" y="72" width="4.5" height="4.5" fill="#FAFAFA" />
              <rect x="56.5" y="76.5" width="4.5" height="4.5" fill="#38BDF8" />
              {/* Right pixel lens */}
              <rect x="84" y="69" width="28" height="15" rx="2" fill="#09090B" stroke="#38BDF8" strokeWidth="1.5" />
              <rect x="88" y="84" width="20" height="3.5" fill="#09090B" />
              {/* Right diagonal pixel shine */}
              <rect x="88" y="72" width="4.5" height="4.5" fill="#FAFAFA" />
              <rect x="92.5" y="76.5" width="4.5" height="4.5" fill="#38BDF8" />
            </g>
          ) : null}

          {/* Signature Emerald "_" evolved into expressive mouth per mood */}
          {mood === "cheer" || isJetpack ? (
            <path
              d="M66 96C72 110 88 110 94 96Z"
              fill="#10B981"
              stroke="#10B981"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          ) : isCool ? (
            <path
              d="M68 100C76 105 87 103 94 97"
              fill="none"
              stroke="#10B981"
              strokeWidth="5.4"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M68 99C74 107 86 107 92 99"
              fill="none"
              stroke="#10B981"
              strokeWidth="5.6"
              strokeLinecap="round"
            />
          )}
        </g>

        {/* Curved Boom Mic sweeping from Left Earcup (in front of body rim) */}
        <g className="vn-mascot-headset-track">
          <path
            d="M27 94C29 110 43 114 57 112"
            stroke="#18181B"
            strokeWidth="3.8"
            strokeLinecap="round"
            fill="none"
          />
          <rect
            x="54"
            y="107.5"
            width="11"
            height="7.5"
            rx="3.75"
            fill="#18181B"
            stroke="#FB923C"
            strokeWidth="1.6"
          />
        </g>
      </g>
    </svg>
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
          ? "min-h-[258px] w-full max-w-[348px] sm:min-h-[308px] sm:max-w-[680px]"
          : isLarge
            ? "min-h-[214px] w-[280px] sm:min-h-[228px] sm:w-[316px]"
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
            ? "h-[216px] w-full sm:h-[254px]"
            : isLarge
              ? "h-[178px] w-full sm:h-[190px]"
              : "h-[132px] w-full",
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

        {/* Orbiting Duotone Craft Stickers (interactive buttons in splash, decorative spans when static) */}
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

        {/* Core Mascot Character (clickable 3-combo Easter egg button when interactive) */}
        {interactive ? (
          <button
            type="button"
            onClick={handleCheer}
            aria-label="Chạm vào linh vật VN.ITJobs để cổ vũ"
            title="Chạm liên tiếp 3 lần để mở combo!"
            className="group relative z-10 inline-flex cursor-pointer items-center justify-center rounded-3xl p-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-primary)]"
          >
            {mascotSvg}
          </button>
        ) : (
          mascotSvg
        )}
      </div>
    </div>
  );
}
