import * as React from "react";
import {
  CalendarPinIcon,
  CopilotPrismIcon,
  SalaryCoinsIcon,
  VerifiedSealIcon,
} from "@/components/icons/craft-icons";
import { cn } from "@/lib/utils";

export interface BrandMascotProps {
  /** Enable spring bounce, winking eyes, waving hand & floating sticker motion (reduced-motion safe). */
  animated?: boolean;
  /** Compact size for inline embeds vs hero stage size for the welcome splash. */
  size?: "md" | "lg";
  className?: string;
}

/**
 * Animated VN.ITJobs Brand Mascot evolved directly from `<BrandMark />`:
 * - Obsidian rounded square body (`#09090B`) with GPU squash-and-stretch hop
 * - Prompt chevron `>` + bright eye that wink playfully
 * - Signal Emerald `_` underscore curved into an energetic smile
 * - Top-right Emerald dot evolved into a glowing idea antenna
 * - Two cheerful waving hands + orbiting Duotone craft stickers & Tri-Tone confetti
 *
 * All keyframes live in `globals.css` using ONLY `transform` and `opacity`
 * behind `@media (prefers-reduced-motion: no-preference)`.
 */
export function BrandMascot({
  animated = true,
  size = "lg",
  className,
}: BrandMascotProps) {
  const isLarge = size === "lg";

  return (
    <div
      data-testid="brand-mascot"
      data-animate={animated ? "true" : "false"}
      className={cn(
        "vn-mascot relative inline-flex select-none items-center justify-center",
        isLarge ? "h-[188px] w-[260px] sm:h-[204px] sm:w-[296px]" : "h-[136px] w-[196px]",
        className,
      )}
      aria-hidden="true"
    >
      {/* Tri-Tone geometric confetti particles orbiting the mascot */}
      <svg
        viewBox="0 0 280 200"
        fill="none"
        focusable="false"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {/* Emerald pill top-left */}
        <rect
          className="vn-mascot-confetti-a"
          x="62"
          y="34"
          width="12"
          height="5"
          rx="2.5"
          transform="rotate(-24 62 34)"
          fill="#10B981"
        />
        {/* Sky diamond top-right */}
        <rect
          className="vn-mascot-confetti-b"
          x="208"
          y="38"
          width="8"
          height="8"
          rx="2"
          transform="rotate(45 208 38)"
          fill="#38BDF8"
        />
        {/* Coral dot left-mid */}
        <circle className="vn-mascot-confetti-c" cx="46" cy="116" r="4.5" fill="#FB923C" />
        {/* Amber triangle right-mid */}
        <path
          className="vn-mascot-confetti-a"
          d="M230 112L238 117L231 123Z"
          fill="#FBBF24"
        />
        {/* Sky mini-ring bottom-left */}
        <circle
          className="vn-mascot-confetti-b"
          cx="82"
          cy="168"
          r="4"
          stroke="#0284C7"
          strokeWidth="2"
        />
        {/* Emerald dot bottom-right */}
        <circle className="vn-mascot-confetti-c" cx="198" cy="166" r="3.5" fill="#059669" />
      </svg>

      {/* Orbiting Duotone Craft Stickers */}
      <span
        className={cn(
          "vn-mascot-sticker-1 pointer-events-none absolute left-2 top-3 inline-flex items-center justify-center rounded-2xl border border-[#a7f3d0] bg-white/95 p-1.5 shadow-[0_6px_16px_-6px_rgba(5,150,105,0.28)]",
          isLarge ? "sm:left-3" : "left-1 top-2 p-1",
        )}
      >
        <SalaryCoinsIcon className={isLarge ? "h-8 w-8" : "h-6 w-6"} />
      </span>

      <span
        className={cn(
          "vn-mascot-sticker-2 pointer-events-none absolute right-2 top-3 inline-flex items-center justify-center rounded-2xl border border-[#bae6fd] bg-white/95 p-1.5 shadow-[0_6px_16px_-6px_rgba(2,132,199,0.28)]",
          isLarge ? "sm:right-3" : "right-1 top-2 p-1",
        )}
      >
        <CopilotPrismIcon className={isLarge ? "h-8 w-8" : "h-6 w-6"} />
      </span>

      <span
        className={cn(
          "vn-mascot-sticker-3 pointer-events-none absolute bottom-4 left-4 inline-flex items-center justify-center rounded-xl border border-[#bae6fd] bg-white/95 p-1.5 shadow-[0_6px_16px_-6px_rgba(2,132,199,0.24)]",
          isLarge ? "sm:left-6" : "bottom-2 left-2 p-1",
        )}
      >
        <VerifiedSealIcon className={isLarge ? "h-6 w-6" : "h-4 w-4"} />
      </span>

      <span
        className={cn(
          "vn-mascot-sticker-4 pointer-events-none absolute bottom-4 right-3 inline-flex items-center justify-center rounded-2xl border border-[#fed7aa] bg-white/95 p-1.5 shadow-[0_6px_16px_-6px_rgba(234,88,12,0.24)]",
          isLarge ? "sm:right-5" : "bottom-2 right-2 p-1",
        )}
      >
        <CalendarPinIcon className={isLarge ? "h-8 w-8" : "h-6 w-6"} />
      </span>

      {/* Core Mascot Character SVG (evolved directly from BrandMark) */}
      <svg
        viewBox="0 -14 160 172"
        fill="none"
        focusable="false"
        className={cn(
          "relative z-10 shrink-0 overflow-visible",
          isLarge ? "h-[154px] w-[148px] sm:h-[164px] sm:w-[158px]" : "h-[116px] w-[112px]",
        )}
      >
        {/* Dynamic ground shadow that compresses when mascot jumps */}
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
              d="M36 90C27 94 21 90 19 83"
              stroke="#18181B"
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <circle cx="18.5" cy="80.5" r="7" fill="#18181B" />
            <circle cx="18.5" cy="80.5" r="3" fill="#38BDF8" />
          </g>

          {/* Right cheering waving hand */}
          <g className="vn-mascot-hand-right">
            <path
              d="M124 84C134 78 140 68 142 56"
              stroke="#18181B"
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <circle cx="142.5" cy="53" r="7.5" fill="#18181B" />
            <circle cx="142.5" cy="53" r="3.2" fill="#10B981" />
          </g>

          {/* Little hopping sneakers / feet */}
          <rect x="54" y="121" width="17" height="10" rx="5" fill="#18181B" />
          <rect x="89" y="121" width="17" height="10" rx="5" fill="#18181B" />
          <rect x="57" y="124" width="7" height="2.6" rx="1.3" fill="#10B981" />
          <rect x="92" y="124" width="7" height="2.6" rx="1.3" fill="#38BDF8" />

          {/* Top-right Emerald Idea Antenna (evolved from BrandMark signal dot) */}
          <g className="vn-mascot-antenna">
            <path
              d="M106 38L113 22"
              stroke="#18181B"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <circle
              className="vn-mascot-bulb-glow"
              cx="115"
              cy="17"
              r="11.5"
              fill="#10B981"
              fillOpacity="0.22"
            />
            <circle
              cx="115"
              cy="17"
              r="7.2"
              fill="#10B981"
              stroke="#18181B"
              strokeWidth="2.4"
            />
            <circle cx="112.8" cy="14.6" r="2" fill="#ECFDF5" />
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

          {/* Warm cheek blushes */}
          <ellipse cx="53" cy="94" rx="5.5" ry="3.2" fill="#FB923C" fillOpacity="0.45" />
          <ellipse cx="107" cy="94" rx="5.5" ry="3.2" fill="#38BDF8" fillOpacity="0.45" />

          {/* Expressive Eyes: Left signature ">" prompt chevron + Right friendly blinking eye */}
          <g className="vn-mascot-eyes">
            <path
              d="M53 69L66 78L53 87"
              fill="none"
              stroke="#FAFAFA"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="92" y="68" width="12" height="19" rx="6" fill="#FAFAFA" />
            <circle cx="96" cy="73.5" r="2.4" fill="#38BDF8" />
          </g>

          {/* Signature Emerald "_" evolved into a happy smiling arc */}
          <path
            d="M67 99C73 107.5 87 107.5 93 99"
            fill="none"
            stroke="#10B981"
            strokeWidth="5.8"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}
