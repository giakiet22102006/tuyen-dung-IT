"use client";

import * as React from "react";
import { getCompanyMonogramTone } from "@/lib/brand-color";
import { cn } from "@/lib/utils";

export type CompanyLogoSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface CompanyLogoProps {
  name: string;
  slug?: string | null;
  logoUrl?: string | null;
  size?: CompanyLogoSize;
  className?: string;
  interactive?: boolean;
  decorative?: boolean;
}

const SIZE_CLASSES: Record<CompanyLogoSize, { box: string; pad: string; text: string }> = {
  xs: { box: "h-9 w-9 rounded-[10px]", pad: "p-1", text: "text-xs" },
  sm: { box: "h-11 w-11 rounded-[11px]", pad: "p-1.5", text: "text-xs" },
  md: { box: "h-12 w-12 rounded-[12px]", pad: "p-1.5", text: "text-sm" },
  lg: { box: "h-14 w-14 rounded-[13px]", pad: "p-2", text: "text-base" },
  xl: { box: "h-16 w-16 rounded-[14px]", pad: "p-2", text: "text-lg" },
};

const PATTERN_ACCENT_BY_TONE: Record<
  ReturnType<typeof getCompanyMonogramTone>["name"],
  string
> = {
  emerald: "#10B981",
  sky: "#0284C7",
  coral: "#EA580C",
  cobalt: "#2563EB",
  amber: "#D97706",
};

/**
 * Allows only safe http(s) URLs or root-relative local asset paths (never javascript: or SVG data URIs).
 */
export function normalizeSafeLogoUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildCompanyMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return "IT";
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

function pickPatternVariant(seed: string): 0 | 1 | 2 {
  let acc = 0;
  for (let i = 0; i < seed.length; i += 1) {
    acc = (acc * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return (acc % 3) as 0 | 1 | 2;
}

/**
 * Single source of truth for rendering company logos across Hero, JobCard,
 * Company Directory/Detail, Job Detail, Candidate surfaces, and HR Settings.
 * Falls back cleanly to a deterministic geometric brand emblem when logoUrl is absent or broken.
 */
export function CompanyLogo({
  name,
  slug,
  logoUrl,
  size = "md",
  className,
  interactive = false,
  decorative = false,
}: CompanyLogoProps) {
  const normalizedUrl = normalizeSafeLogoUrl(logoUrl);
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);

  const showImage = Boolean(normalizedUrl) && failedUrl !== normalizedUrl;
  const sizeSpec = SIZE_CLASSES[size];
  const seed = slug?.trim() || name;
  const tone = getCompanyMonogramTone(seed);
  const accentColor = PATTERN_ACCENT_BY_TONE[tone.name];
  const variant = pickPatternVariant(seed);

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden border select-none",
        sizeSpec.box,
        showImage
          ? cn("border-[var(--border-default)] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)]", sizeSpec.pad)
          : cn(tone.className, "shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]"),
        interactive &&
          "transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105 motion-reduce:transform-none",
        className,
      )}
    >
      {showImage && normalizedUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={normalizedUrl}
          alt={decorative ? "" : `Logo ${name}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(normalizedUrl)}
          className="h-full w-full object-contain"
        />
      ) : (
        <>
          <svg
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {variant === 0 ? (
              <>
                <circle cx="40" cy="8" r="14" fill={accentColor} fillOpacity="0.14" />
                <circle cx="8" cy="42" r="10" fill={accentColor} fillOpacity="0.1" />
              </>
            ) : variant === 1 ? (
              <>
                <path
                  d="M28 0H48V20L28 0Z"
                  fill={accentColor}
                  fillOpacity="0.16"
                />
                <path
                  d="M0 32L16 48H0V32Z"
                  fill={accentColor}
                  fillOpacity="0.12"
                />
              </>
            ) : (
              <>
                <rect
                  x="27"
                  y="-6"
                  width="22"
                  height="22"
                  rx="6"
                  transform="rotate(24 27 -6)"
                  fill={accentColor}
                  fillOpacity="0.14"
                />
                <circle cx="9" cy="39" r="6" stroke={accentColor} strokeOpacity="0.22" strokeWidth="2" />
              </>
            )}
          </svg>
          <span
            aria-hidden="true"
            className={cn(
              "relative z-10 font-display font-extrabold tracking-tight",
              sizeSpec.text,
            )}
          >
            {buildCompanyMonogram(name)}
          </span>
        </>
      )}
    </span>
  );
}
