import * as React from "react";
import { cn } from "@/lib/utils";

export interface BrandMarkProps {
  /** `light` = obsidian tile for light surfaces; `dark` = elevated tile with emerald hairline for the Obsidian stage. */
  variant?: "light" | "dark";
  /** Rendered pixel size (square). */
  size?: number;
  /** Play the one-shot draw + pop entrance on mount (CSS only, reduced-motion safe). */
  animated?: boolean;
  /**
   * Attach `view-transition-name: brand-mark`. Only enable this on ONE mark per
   * view, otherwise the browser skips the View Transition entirely.
   */
  viewTransitionName?: boolean;
  className?: string;
}

/**
 * Signature engineer prompt `>_` + Signal Emerald node. Pure inline SVG, no JS:
 * the entrance (stroke-dashoffset draw) and hover spring live in globals.css,
 * so it renders identically inside Server and Client Components.
 */
export function BrandMark({
  variant = "light",
  size = 32,
  animated = true,
  viewTransitionName = false,
  className,
}: BrandMarkProps) {
  const isDark = variant === "dark";

  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-animate={animated ? "true" : "false"}
      className={cn("vn-brand shrink-0", className)}
      style={viewTransitionName ? { viewTransitionName: "brand-mark" } : undefined}
    >
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="8"
        fill={isDark ? "#18181B" : "#09090B"}
        stroke={isDark ? "rgba(16,185,129,0.35)" : "rgba(255,255,255,0.08)"}
      />
      {/* Prompt chevron ">" drawn with stroke-dashoffset on mount. */}
      <path
        className="vn-brand-chevron"
        d="M9.5 10.5 15 16l-5.5 5.5"
        fill="none"
        stroke="#FAFAFA"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Cursor underscore "_" in Signal Emerald. */}
      <rect x="16.5" y="20" width="7" height="2.6" rx="1.3" fill="#10B981" />
      {/* Live signal node: springs in on mount, blinks max 2x on hover. */}
      <circle className="vn-brand-signal" cx="23" cy="10" r="2.4" fill="#10B981" />
    </svg>
  );
}

/**
 * Unified typographic wordmark paired with `<BrandMark />` so brand presence
 * stays bold, crisp, and visually balanced across all shells.
 */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "font-display font-extrabold leading-none tracking-[-0.015em]",
        className,
      )}
    >
      <span className="sr-only">VN.ITJobs</span>
      <span aria-hidden="true">
        VN<span className="text-[var(--accent-primary)]">.</span>ITJobs
      </span>
    </span>
  );
}
