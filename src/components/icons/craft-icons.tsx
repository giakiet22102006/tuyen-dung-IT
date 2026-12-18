import * as React from "react";
import { cn } from "@/lib/utils";

export interface CraftIconProps {
  className?: string;
}

/**
 * Custom Duotone Ink-Sticker & Editorial Micro-Icon System for VN.ITJobs.
 *
 * Design language: Playful Startup Craft (Figma / Notion / Cal.com).
 * - Offset pastel fill layers + crisp dark ink outline (#18181B, 1.75px, round caps)
 * - Strictly Tri-Tone semantic palette (Emerald · Sky · Coral · Amber accent)
 * - Zero emojis, zero generic Lucide-in-a-flat-square clichés.
 */

/* ========================================================================== */
/* 1. Large Bento & Hero Spot Sticker Icons (viewBox 0 0 44 44)               */
/* ========================================================================== */

/** Tile 1 (Mint): Payslip + stacked VND coins sticker (replaces Lucide Calculator). */
export function SalaryCoinsIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-11 w-11 shrink-0", className)}
    >
      {/* Offset pastel paper backplate */}
      <rect
        x="7"
        y="7"
        width="25"
        height="31"
        rx="6"
        transform="rotate(-6 7 7)"
        fill="#A7F3D0"
      />
      {/* Main payslip card */}
      <rect
        x="7"
        y="5.5"
        width="24"
        height="31"
        rx="5.5"
        fill="#FFFFFF"
        stroke="#18181B"
        strokeWidth="1.8"
      />
      {/* Top emerald bar inside payslip */}
      <rect x="11.5" y="10.5" width="11" height="3" rx="1.5" fill="#10B981" />
      <path
        d="M11.5 18H24.5M11.5 23H19.5"
        stroke="#18181B"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      {/* Overlapping golden-mint VND coin */}
      <circle
        cx="31"
        cy="29.5"
        r="9.5"
        fill="#34D399"
        stroke="#18181B"
        strokeWidth="1.8"
      />
      <circle cx="31" cy="29.5" r="6.8" fill="#ECFDF5" />
      {/* Crisp stylized "đ" mark */}
      <path
        d="M32.6 25.5V33.2M32.6 29.8C32.6 28.4 31.6 27.6 30.3 27.6C29 27.6 28.1 28.5 28.1 30C28.1 31.5 29 32.4 30.3 32.4C31.6 32.4 32.6 31.5 32.6 30.2M30.5 26.6H34.2"
        stroke="#065F46"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Tile 2 (Coral): Tear-off calendar page with pinned emerald check seal. */
export function CalendarPinIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-11 w-11 shrink-0", className)}
    >
      {/* Tilted warm peach back-page */}
      <rect
        x="8"
        y="9"
        width="28"
        height="27"
        rx="6.5"
        transform="rotate(5 22 22)"
        fill="#FED7AA"
      />
      {/* Main white calendar sheet */}
      <rect
        x="6.5"
        y="9"
        width="28"
        height="27"
        rx="6"
        fill="#FFFFFF"
        stroke="#18181B"
        strokeWidth="1.8"
      />
      {/* Coral top header strip */}
      <path
        d="M7.4 15C7.4 11.7 10.1 9.9 12.5 9.9H28.5C30.9 9.9 33.6 11.7 33.6 15V17H7.4V15Z"
        fill="#FB923C"
      />
      <path d="M6.5 17H34.5" stroke="#18181B" strokeWidth="1.8" />
      {/* Twin top metal rings */}
      <rect
        x="13"
        y="5.5"
        width="3.6"
        height="7.5"
        rx="1.8"
        fill="#FFF7ED"
        stroke="#18181B"
        strokeWidth="1.7"
      />
      <rect
        x="24.5"
        y="5.5"
        width="3.6"
        height="7.5"
        rx="1.8"
        fill="#FFF7ED"
        stroke="#18181B"
        strokeWidth="1.7"
      />
      {/* Minimal time-slot pills */}
      <rect x="11" y="21.5" width="7" height="3.2" rx="1.6" fill="#FFEDD5" stroke="#EA580C" strokeWidth="1.2" />
      <rect x="11" y="27.5" width="10.5" height="3.2" rx="1.6" fill="#E4E4E7" />
      {/* Confirmed emerald check sticker */}
      <circle
        cx="32.5"
        cy="30.5"
        r="7.8"
        fill="#10B981"
        stroke="#18181B"
        strokeWidth="1.8"
      />
      <path
        d="M29.2 30.6L31.4 32.8L35.8 28.4"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Tile 3 (Sky): Friendly VN.ITJobs AI Chatbot Mascot (Duotone Ink-Sticker). */
export function CopilotPrismIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-11 w-11 shrink-0", className)}
    >
      {/* Soft sky circular aura backplate */}
      <circle cx="22" cy="24.5" r="15.5" fill="#BAE6FD" />
      {/* Antenna stem + Warm Coral beacon */}
      <path d="M22 14V9.5" stroke="#18181B" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="22" cy="7.5" r="3" fill="#FB923C" stroke="#18181B" strokeWidth="1.75" />
      {/* Side ear-pods in Signal Emerald */}
      <rect
        x="5"
        y="20.5"
        width="4.5"
        height="8.5"
        rx="2.25"
        fill="#34D399"
        stroke="#18181B"
        strokeWidth="1.75"
      />
      <rect
        x="34.5"
        y="20.5"
        width="4.5"
        height="8.5"
        rx="2.25"
        fill="#34D399"
        stroke="#18181B"
        strokeWidth="1.75"
      />
      {/* Rounded bot head with subtle chat-bubble tail */}
      <path
        d="M14.5 14H29.5C32.54 14 35 16.46 35 19.5V29.5C35 32.54 32.54 35 29.5 35H19.5L14 38.5V35H14.5C11.46 35 9 32.54 9 29.5V19.5C9 16.46 11.46 14 14.5 14Z"
        fill="#FFFFFF"
        stroke="#18181B"
        strokeWidth="1.85"
        strokeLinejoin="round"
      />
      {/* Sky forehead band */}
      <path
        d="M10.5 19.2C10.5 17 12.3 15.5 14.5 15.5H29.5C31.7 15.5 33.5 17 33.5 19.2V20H10.5V19.2Z"
        fill="#38BDF8"
      />
      {/* Dark visor screen */}
      <rect x="13" y="20.5" width="18" height="10.5" rx="4.5" fill="#0F172A" />
      {/* Friendly glowing eyes */}
      <circle cx="18.3" cy="25.2" r="1.7" fill="#38BDF8" />
      <circle cx="25.7" cy="25.2" r="1.7" fill="#34D399" />
      {/* Subtle welcoming smile */}
      <path
        d="M19.8 28.1C20.5 28.9 23.5 28.9 24.2 28.1"
        stroke="#FAFAFA"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Tile 4 (Deep Slate): 3-Column ATS Kanban + Blind Scorecard seal on dark canvas. */
export function ScorecardBoardIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-11 w-11 shrink-0", className)}
    >
      {/* Subtle dark-elevated frame */}
      <rect
        x="4.5"
        y="7.5"
        width="31"
        height="27"
        rx="6.5"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.6"
      />
      {/* 3 mini-ATS columns */}
      <rect x="8.5" y="12" width="6.5" height="18" rx="2.2" fill="#064E3B" stroke="#34D399" strokeWidth="1.4" />
      <rect x="17" y="12" width="6.5" height="13.5" rx="2.2" fill="#0C4A6E" stroke="#38BDF8" strokeWidth="1.4" />
      <rect x="25.5" y="12" width="6.5" height="10" rx="2.2" fill="#431407" stroke="#FB923C" strokeWidth="1.4" />
      {/* Floating amber blind-scorecard badge */}
      <circle
        cx="32"
        cy="30"
        r="8.5"
        fill="#FBBF24"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <path
        d="M32 25.4L33.4 28.2L36.5 28.7L34.2 30.8L34.8 33.9L32 32.4L29.2 33.9L29.8 30.8L27.5 28.7L30.6 28.2L32 25.4Z"
        fill="#0F172A"
      />
    </svg>
  );
}

/** Hero Top-Right Sticker: Coral SLA Stopwatch Stamp (replaces Lucide Zap). */
export function SlaPulseStampIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-7 w-7 shrink-0", className)}
    >
      {/* Offset warm peach circle */}
      <circle cx="17.5" cy="18.5" r="10" fill="#FDBA74" />
      {/* Top stopwatch crown */}
      <path
        d="M12.5 4.5H18.5M15.5 4.5V7.5"
        stroke="#18181B"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M22.5 8.5L24.5 6.8"
        stroke="#EA580C"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Main dial */}
      <circle
        cx="15.5"
        cy="17.5"
        r="9.8"
        fill="#FFFFFF"
        stroke="#18181B"
        strokeWidth="1.8"
      />
      {/* Highlighted fast-response quadrant */}
      <path d="M15.5 17.5V10.5A7 7 0 0 1 22.5 17.5H15.5Z" fill="#FFEDD5" />
      {/* Speed hand */}
      <path
        d="M15.5 17.5L20 13.5"
        stroke="#EA580C"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="15.5" cy="17.5" r="2" fill="#18181B" />
    </svg>
  );
}

/** Hero Bottom-Left Sticker: Tri-tone Fit Gauge with Needle (replaces Gauge + Sparkles). */
export function FitGaugeDialIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-9 w-9 shrink-0", className)}
    >
      {/* Soft sky badge surface */}
      <rect
        x="3"
        y="4"
        width="30"
        height="28"
        rx="9"
        fill="#E0F2FE"
        stroke="#18181B"
        strokeWidth="1.7"
      />
      {/* Tri-tone semicircular gauge arcs */}
      <path
        d="M9 23.5A9 9 0 0 1 13.5 15.7"
        stroke="#FB923C"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M15.2 14.9A9 9 0 0 1 21.8 15.2"
        stroke="#0284C7"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M23.5 16.4A9 9 0 0 1 27 23.5"
        stroke="#10B981"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Crisp ink needle pointing to 88% (emerald zone) */}
      <path
        d="M18 24L24.5 18.2"
        stroke="#18181B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="18" cy="24" r="2.4" fill="#FFFFFF" stroke="#18181B" strokeWidth="1.7" />
    </svg>
  );
}

/* ========================================================================== */
/* 2. Editorial & Brand Micro-Icons (14–20px)                                 */
/* ========================================================================== */

/** Compact VN.ITJobs AI Chatbot Mark for Header "Trợ lý AI ⌘K", Drawer & buttons. */
export function CopilotCompassMark({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-4 w-4 shrink-0", className)}
    >
      {/* Antenna + Coral dot */}
      <path d="M10 6.2V4.2" stroke="#0F172A" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="10" cy="3.1" r="1.5" fill="#FB923C" stroke="#0F172A" strokeWidth="1.1" />
      {/* Bot head */}
      <rect
        x="3.2"
        y="6.2"
        width="13.6"
        height="10.4"
        rx="3.4"
        fill="#E0F2FE"
        stroke="#0284C7"
        strokeWidth="1.5"
      />
      {/* Side ears */}
      <path
        d="M2 10.2V12.6M18 10.2V12.6"
        stroke="#10B981"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Eyes + smile */}
      <circle cx="7.6" cy="10.8" r="1.15" fill="#0F172A" />
      <circle cx="12.4" cy="10.8" r="1.15" fill="#0F172A" />
      <path
        d="M8 13.7C8.6 14.3 11.4 14.3 12 13.7"
        stroke="#0284C7"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Scalloped rosette Verified Domain wax-seal (replaces generic ShieldCheck). */
export function VerifiedSealIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-3.5 w-3.5 shrink-0", className)}
    >
      <path
        d="M10 1.6L12.1 3.1L14.7 2.8L15.7 5.2L18 6.4L17.6 9L18.9 11.2L17.2 13.2L17.2 15.8L14.7 16.5L13.1 18.5L10.6 17.8L8.1 18.5L6.5 16.5L4 15.8L4 13.2L2.3 11.2L3.6 9L3.2 6.4L5.5 5.2L6.5 2.8L9.1 3.1L10 1.6Z"
        fill="#38BDF8"
        fillOpacity="0.28"
        stroke="#0284C7"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M7.2 10.3L9.1 12.2L13.2 8.1"
        stroke="#0369A1"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Tactile pointer click with radiating lines for "Chạm thử trực tiếp" pill. */
export function PlayfulTouchIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-4 w-4 shrink-0", className)}
    >
      {/* Radiating kinetic sparks */}
      <path
        d="M4.5 4.5L6.4 6.4M9.5 2.5V5M2.5 9.5H5"
        stroke="#EA580C"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Offset pastel pointer fill + crisp ink outline */}
      <path
        d="M7.8 7.5L16.8 11.2L12.6 12.6L11.2 16.8L7.8 7.5Z"
        fill="#FED7AA"
        stroke="#18181B"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ========================================================================== */
/* 3. Vietnamese Landmark & Work-Mode Quick Chip Micro-SVGs (viewBox 0 0 20 20) */
/* ========================================================================== */

/** Remote chip: Clean laptop with Sky signal waves. */
export function RemoteWaveIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-4 w-4 shrink-0", className)}
    >
      <path
        d="M7 4.2C8.7 2.9 11.3 2.9 13 4.2M8.4 6.2C9.3 5.5 10.7 5.5 11.6 6.2"
        stroke="#0284C7"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect
        x="4.5"
        y="8.5"
        width="11"
        height="7"
        rx="1.6"
        fill="#E0F2FE"
        stroke="#0369A1"
        strokeWidth="1.5"
      />
      <path d="M2.5 17H17.5" stroke="#0369A1" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** TP.HCM chip: Iconic minimalist Bitexco Financial Tower silhouette with helipad. */
export function HcmTowerIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-4 w-4 shrink-0", className)}
    >
      {/* Tapered Bitexco body */}
      <path
        d="M6.5 17.5L7.6 5.2C7.8 3.6 9.3 2.5 10.8 2.8L12.6 5.5L13.5 17.5H6.5Z"
        fill="#FED7AA"
        stroke="#C2410C"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      {/* Signature cantilevered helipad deck */}
      <path
        d="M12.6 8.2H17.2"
        stroke="#EA580C"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M12.8 10L15.4 8.4" stroke="#EA580C" strokeWidth="1.3" strokeLinecap="round" />
      {/* Base street line */}
      <path d="M3.5 17.5H16.5" stroke="#C2410C" strokeWidth="1.45" strokeLinecap="round" />
    </svg>
  );
}

/** Hà Nội chip: Iconic minimalist Tháp Rùa (Hoàn Kiếm) 3-tier pavilion over ripples. */
export function HanoiTowerIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-4 w-4 shrink-0", className)}
    >
      {/* Top curved roof */}
      <path
        d="M6.2 6.8L10 3.5L13.8 6.8H6.2Z"
        fill="#A7F3D0"
        stroke="#047857"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Middle tier */}
      <rect
        x="6.8"
        y="6.8"
        width="6.4"
        height="3.6"
        fill="#ECFDF5"
        stroke="#047857"
        strokeWidth="1.35"
      />
      {/* Base arch tier */}
      <path
        d="M5 10.4H15V15H5V10.4Z"
        fill="#A7F3D0"
        stroke="#047857"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M8.7 15V12.4C8.7 11.8 9.2 11.4 10 11.4C10.8 11.4 11.3 11.8 11.3 12.4V15" stroke="#047857" strokeWidth="1.3" />
      {/* Lake ripples */}
      <path
        d="M3.2 17.3C5.2 16.5 7.2 18 9.8 17.2C12.3 16.4 14.5 18 16.8 17.2"
        stroke="#059669"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ========================================================================== */
/* 4. Duotone Trust & Feature Micro-Icons (Marquee Row 2 & Auth Stream)       */
/* ========================================================================== */

export function DuotoneSalaryMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <circle cx="10" cy="10" r="7.5" fill="#D1FAE5" stroke="#059669" strokeWidth="1.5" />
      <path d="M11.6 6.6V13.4M11.6 10.3C11.6 9.1 10.7 8.4 9.5 8.4C8.3 8.4 7.5 9.2 7.5 10.5C7.5 11.8 8.3 12.6 9.5 12.6C10.7 12.6 11.6 11.8 11.6 10.6M9.6 7.5H13" stroke="#065F46" strokeWidth="1.45" strokeLinecap="round" />
    </svg>
  );
}

export function DuotoneDnsMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <circle cx="10" cy="10" r="7.2" fill="#E0F2FE" stroke="#0284C7" strokeWidth="1.5" />
      <ellipse cx="10" cy="10" rx="3.4" ry="7.2" stroke="#0284C7" strokeWidth="1.3" />
      <path d="M3.2 10H16.8" stroke="#0284C7" strokeWidth="1.3" />
    </svg>
  );
}

export function DuotoneSlaMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <path d="M8 2.5H12M10 2.5V4.5" stroke="#D97706" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="10" cy="11.2" r="6.3" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.5" />
      <path d="M10 11.2L13 8.6" stroke="#B45309" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function DuotoneKanbanMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <rect x="2.8" y="3.5" width="4" height="13" rx="1.2" fill="#FED7AA" stroke="#EA580C" strokeWidth="1.35" />
      <rect x="8" y="3.5" width="4" height="9.5" rx="1.2" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1.35" />
      <rect x="13.2" y="3.5" width="4" height="6.8" rx="1.2" fill="#A7F3D0" stroke="#059669" strokeWidth="1.35" />
    </svg>
  );
}

export function DuotoneBlindMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <path d="M2.5 10C4.6 6.8 7.2 5.4 10 5.4C12.8 5.4 15.4 6.8 17.5 10C15.4 13.2 12.8 14.6 10 14.6C7.2 14.6 4.6 13.2 2.5 10Z" fill="#FFEDD5" stroke="#EA580C" strokeWidth="1.45" />
      <circle cx="10" cy="10" r="2.2" fill="#EA580C" />
      <path d="M4 16L16 4" stroke="#9A3412" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function DuotoneChatMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <path d="M3.2 5.5C3.2 4.1 4.3 3 5.7 3H14.3C15.7 3 16.8 4.1 16.8 5.5V11.5C16.8 12.9 15.7 14 14.3 14H8.6L4.5 16.8V14H5.7C4.3 14 3.2 12.9 3.2 11.5V5.5Z" fill="#D1FAE5" stroke="#059669" strokeWidth="1.45" strokeLinejoin="round" />
      <circle cx="7.4" cy="8.5" r="1" fill="#059669" />
      <circle cx="10" cy="8.5" r="1" fill="#059669" />
      <circle cx="12.6" cy="8.5" r="1" fill="#059669" />
    </svg>
  );
}

export function DuotoneCalendarMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2.8" fill="#E0F2FE" stroke="#0284C7" strokeWidth="1.45" />
      <path d="M3 8.2H17M7 2.8V5.5M13 2.8V5.5" stroke="#0284C7" strokeWidth="1.45" strokeLinecap="round" />
      <path d="M7.6 12.4L9.2 14L12.6 10.6" stroke="#059669" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DuotoneHourglassMark({ className }: CraftIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={cn("h-4 w-4 shrink-0", className)}>
      <path d="M5.5 3H14.5M5.5 17H14.5" stroke="#D97706" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M6.5 3V5.8C6.5 7.6 10 9.4 10 10C10 10.6 6.5 12.4 6.5 14.2V17H13.5V14.2C13.5 12.4 10 10.6 10 10C10 9.4 13.5 7.6 13.5 5.8V3H6.5Z" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** Official 4-color Google "G" brand mark for OAuth buttons (Sign-In & Sign-Up). */
export function GoogleLogoIcon({ className }: CraftIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-[18px] w-[18px] shrink-0", className)}
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09A6.97 6.97 0 0 1 5.48 12c0-.72.13-1.43.36-2.09V7.07H2.18A10.99 10.99 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.84Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
        fill="#EA4335"
      />
    </svg>
  );
}
