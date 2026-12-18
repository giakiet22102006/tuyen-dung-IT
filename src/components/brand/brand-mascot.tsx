"use client";

import * as React from "react";
import {
  CalendarPinIcon,
  CopilotPrismIcon,
  SalaryCoinsIcon,
  VerifiedSealIcon,
} from "@/components/icons/craft-icons";
import { cn } from "@/lib/utils";

export interface BrandMascotProps {
  /** Enable physics hop, winking eyes, waving hand, radar pulse & confetti burst (reduced-motion safe). */
  animated?: boolean;
  /** Compact size for inline embeds, `lg` for medium stage, or `xl` for full-screen welcome stage. */
  size?: "md" | "lg" | "xl";
  /** Optional cartoon speech bubble popped above the mascot head. */
  speechBubble?: string | null;
  /** Enable click/tap cheer interaction (happy squint jump + fresh confetti burst). */
  interactive?: boolean;
  /** Fired whenever the user taps/clicks the mascot to cheer it on. */
  onInteract?: () => void;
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

const CHEER_DURATION_MS = 780;

/**
 * Animated VN.ITJobs Brand Mascot evolved directly from `<BrandMark />`:
 * - Obsidian rounded-square body (`#09090B`) with physics-based squash-and-stretch hop
 * - Prompt chevron `>` + bright Sky eye that wink playfully (turns into happy `> ^` on click)
 * - Signal Emerald `_` underscore curved into an energetic smile
 * - Top-right Emerald dot evolved into an idea antenna with radar signal ripples
 * - Two cheering waving hands + 10-piece 360-degree Tri-Tone confetti burst + 4 Duotone stickers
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
  className,
}: BrandMascotProps) {
  const isXl = size === "xl";
  const isLarge = size === "lg" || isXl;
  const [burstKey, setBurstKey] = React.useState(0);
  const [cheering, setCheering] = React.useState(false);
  const cheerTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
      }
    };
  }, []);

  function handleCheer() {
    setBurstKey((prev) => prev + 1);
    setCheering(true);
    if (cheerTimerRef.current !== null) {
      window.clearTimeout(cheerTimerRef.current);
    }
    cheerTimerRef.current = window.setTimeout(() => {
      setCheering(false);
      cheerTimerRef.current = null;
    }, CHEER_DURATION_MS);
    onInteract?.();
  }

  const mascotSvg = (
    <svg
      viewBox="0 -22 160 180"
      fill="none"
      focusable="false"
      aria-hidden="true"
      className={cn(
        "relative z-10 shrink-0 overflow-visible",
        isXl
          ? "h-[184px] w-[176px] sm:h-[224px] sm:w-[214px]"
          : isLarge
            ? "h-[158px] w-[150px] sm:h-[168px] sm:w-[160px]"
            : "h-[116px] w-[112px]",
      )}
    >
      {/* Dynamic ground shadow synced with gravity hop */}
      <ellipse
        className="vn-mascot-shadow"
        cx="80"
        cy="142"
        rx="36"
        ry="7"
        fill="#09090B"
        fillOpacity="0.12"
      />

      {/* Whole hopping mascot body */}
      <g className="vn-mascot-body">
        {/* Left waving little hand (gentle counter-bob) */}
        <g className="vn-mascot-hand-left">
          <path
            d="M36 90C26 94 20 89 18.5 81.5"
            stroke="#18181B"
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          <circle cx="18" cy="79" r="7" fill="#18181B" />
          <circle cx="18" cy="79" r="3" fill="#38BDF8" />
        </g>

        {/* Right cheering waving hand */}
        <g className="vn-mascot-hand-right">
          <path
            d="M124 84C134 78 140 67 142 54"
            stroke="#18181B"
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          <circle cx="142.5" cy="51" r="7.5" fill="#18181B" />
          <circle cx="142.5" cy="51" r="3.2" fill="#10B981" />
        </g>

        {/* Little hopping sneakers / feet */}
        <rect x="54" y="121" width="17" height="10" rx="5" fill="#18181B" />
        <rect x="89" y="121" width="17" height="10" rx="5" fill="#18181B" />
        <rect x="57" y="124" width="7" height="2.6" rx="1.3" fill="#10B981" />
        <rect x="92" y="124" width="7" height="2.6" rx="1.3" fill="#38BDF8" />

        {/* Top-right Emerald Idea Antenna + expanding radar ripple */}
        <g className="vn-mascot-antenna">
          <path
            d="M106 38L113 21"
            stroke="#18181B"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <circle
            className="vn-mascot-signal-ring"
            cx="115"
            cy="16"
            r="10"
            stroke="#10B981"
            strokeWidth="2.2"
            fill="none"
          />
          <circle
            className="vn-mascot-bulb-glow"
            cx="115"
            cy="16"
            r="11.5"
            fill="#10B981"
            fillOpacity="0.22"
          />
          <circle
            cx="115"
            cy="16"
            r="7.2"
            fill="#10B981"
            stroke="#18181B"
            strokeWidth="2.4"
          />
          <circle cx="112.8" cy="13.6" r="2" fill="#ECFDF5" />
        </g>

        {/* Signature BrandMark Obsidian Rounded-Square Body */}
        <rect
          x="35"
          y="36"
          width="90"
          height="90"
          rx="24"
          fill="#09090B"
          stroke="#27272A"
          strokeWidth="2.5"
        />
        {/* Subtle top glass sheen */}
        <path
          d="M52 44H108"
          stroke="#FFFFFF"
          strokeOpacity="0.16"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Warm cheek blushes (brighter when cheering) */}
        <ellipse
          cx="52"
          cy="94"
          rx={cheering ? 6.5 : 5.5}
          ry={cheering ? 3.8 : 3.2}
          fill="#FB923C"
          fillOpacity={cheering ? 0.72 : 0.45}
        />
        <ellipse
          cx="108"
          cy="94"
          rx={cheering ? 6.5 : 5.5}
          ry={cheering ? 3.8 : 3.2}
          fill="#38BDF8"
          fillOpacity={cheering ? 0.72 : 0.45}
        />

        {/* Expressive Eyes: Left ">" chevron + Right blinking eye (happy "^" arc when cheering) */}
        <g className="vn-mascot-eyes">
          <path
            d="M53 69L66 78L53 87"
            fill="none"
            stroke="#FAFAFA"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {cheering ? (
            <path
              d="M90 80C93 72 103 72 106 80"
              fill="none"
              stroke="#FAFAFA"
              strokeWidth="5.6"
              strokeLinecap="round"
            />
          ) : (
            <>
              <rect x="92" y="68" width="12" height="19" rx="6" fill="#FAFAFA" />
              <circle cx="96" cy="73.5" r="2.4" fill="#38BDF8" />
            </>
          )}
        </g>

        {/* Signature Emerald "_" evolved into a happy smiling arc (opens into joyful grin when cheering) */}
        {cheering ? (
          <path
            d="M65 97C71 111 89 111 95 97Z"
            fill="#10B981"
            stroke="#10B981"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M67 99C73 107.5 87 107.5 93 99"
            fill="none"
            stroke="#10B981"
            strokeWidth="5.8"
            strokeLinecap="round"
          />
        )}
      </g>
    </svg>
  );

  return (
    <div
      data-testid="brand-mascot"
      data-animate={animated ? "true" : "false"}
      data-cheering={cheering ? "true" : "false"}
      className={cn(
        "vn-mascot relative inline-flex select-none flex-col items-center justify-center",
        isXl
          ? "min-h-[246px] w-full max-w-[340px] sm:min-h-[296px] sm:max-w-[680px]"
          : isLarge
            ? "min-h-[214px] w-[280px] sm:min-h-[228px] sm:w-[316px]"
            : "min-h-[144px] w-[204px]",
        className,
      )}
    >
      {/* Animated cartoon speech bubble */}
      {speechBubble ? (
        <div
          data-testid="brand-mascot-bubble"
          className={cn(
            "vn-mascot-bubble relative z-20 mb-2 inline-flex items-center rounded-2xl border border-[#a7f3d0] bg-white font-semibold text-[#065f46] shadow-[0_10px_26px_-10px_rgba(5,150,105,0.34)]",
            isXl ? "px-4 py-2 text-sm sm:px-5 sm:py-2.5 sm:text-[15px]" : "px-3.5 py-1.5 text-xs",
          )}
        >
          <span>{speechBubble}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-[#a7f3d0] bg-white"
          />
        </div>
      ) : null}

      <div
        className={cn(
          "relative inline-flex items-center justify-center",
          isXl
            ? "h-[206px] w-full sm:h-[244px]"
            : isLarge
              ? "h-[178px] w-full sm:h-[190px]"
              : "h-[132px] w-full",
        )}
      >
        {/* 360-degree Tri-Tone geometric confetti burst (re-triggers on cheer) */}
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

        {/* Orbiting Duotone Craft Stickers */}
        <span
          aria-hidden="true"
          className={cn(
            "vn-mascot-sticker-1 pointer-events-none absolute inline-flex items-center justify-center rounded-2xl border border-[#a7f3d0] bg-white shadow-[0_10px_24px_-8px_rgba(5,150,105,0.28)]",
            isXl
              ? "left-1 top-2 p-2 sm:left-10 sm:top-4 sm:p-2.5"
              : isLarge
                ? "left-2 top-2 p-1.5 sm:left-3"
                : "left-1 top-1 p-1",
          )}
        >
          <SalaryCoinsIcon className={isXl ? "h-8 w-8 sm:h-11 sm:w-11" : isLarge ? "h-8 w-8" : "h-6 w-6"} />
        </span>

        <span
          aria-hidden="true"
          className={cn(
            "vn-mascot-sticker-2 pointer-events-none absolute inline-flex items-center justify-center rounded-2xl border border-[#bae6fd] bg-white shadow-[0_10px_24px_-8px_rgba(2,132,199,0.28)]",
            isXl
              ? "right-1 top-2 p-2 sm:right-10 sm:top-4 sm:p-2.5"
              : isLarge
                ? "right-2 top-2 p-1.5 sm:right-3"
                : "right-1 top-1 p-1",
          )}
        >
          <CopilotPrismIcon className={isXl ? "h-8 w-8 sm:h-11 sm:w-11" : isLarge ? "h-8 w-8" : "h-6 w-6"} />
        </span>

        <span
          aria-hidden="true"
          className={cn(
            "vn-mascot-sticker-3 pointer-events-none absolute inline-flex items-center justify-center rounded-2xl border border-[#bae6fd] bg-white shadow-[0_10px_24px_-8px_rgba(2,132,199,0.24)]",
            isXl
              ? "bottom-2 left-3 p-2 sm:bottom-5 sm:left-20 sm:p-2.5"
              : isLarge
                ? "bottom-3 left-4 rounded-xl p-1.5 sm:left-6"
                : "bottom-1 left-2 rounded-xl p-1",
          )}
        >
          <VerifiedSealIcon className={isXl ? "h-7 w-7 sm:h-9 sm:w-9" : isLarge ? "h-6 w-6" : "h-4 w-4"} />
        </span>

        <span
          aria-hidden="true"
          className={cn(
            "vn-mascot-sticker-4 pointer-events-none absolute inline-flex items-center justify-center rounded-2xl border border-[#fed7aa] bg-white shadow-[0_10px_24px_-8px_rgba(234,88,12,0.24)]",
            isXl
              ? "bottom-2 right-2 p-2 sm:bottom-5 sm:right-16 sm:p-2.5"
              : isLarge
                ? "bottom-3 right-3 p-1.5 sm:right-5"
                : "bottom-1 right-2 p-1",
          )}
        >
          <CalendarPinIcon className={isXl ? "h-8 w-8 sm:h-11 sm:w-11" : isLarge ? "h-8 w-8" : "h-6 w-6"} />
        </span>

        {/* Core Mascot Character (clickable cheer button when interactive) */}
        {interactive ? (
          <button
            type="button"
            onClick={handleCheer}
            aria-label="Chạm vào linh vật VN.ITJobs để cổ vũ"
            title="Chạm thử tôi đi!"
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
