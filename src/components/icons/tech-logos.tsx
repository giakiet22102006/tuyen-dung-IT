import * as React from "react";
import { getSkillCategoryTone } from "@/lib/brand-color";
import { cn } from "@/lib/utils";

export interface TechLogoProps {
  name: string;
  category?: string;
  className?: string;
}

/**
 * Crisp geometric Tech Brand SVG Marks for IT skills in the Marquee, Hero Card,
 * Popular Skills section, and Job Cards — replaces generic 6px colored dots.
 *
 * Every mark is hand-tuned on a 20x20 grid so it stays razor-sharp at 14-16px.
 */
export function TechLogo({ name, category, className }: TechLogoProps) {
  const key = name.trim().toLowerCase();
  const baseClass = cn("h-4 w-4 shrink-0", className);

  // TypeScript
  if (key === "ts" || key.includes("typescript")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <rect x="1.5" y="1.5" width="17" height="17" rx="4" fill="#3178C6" />
        <path
          d="M5.2 9.2H10.2M7.7 9.2V15.2"
          stroke="#FFFFFF"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M15 10.3C14.4 9.6 13.4 9.3 12.5 9.6C11.7 9.9 11.4 10.7 11.9 11.3C12.4 11.9 14.3 12 14.8 12.8C15.3 13.6 14.8 14.9 13.5 15.1C12.5 15.3 11.6 14.9 11.1 14.2"
          stroke="#FFFFFF"
          strokeWidth="1.55"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // JavaScript
  if (key === "js" || key.includes("javascript")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <rect x="1.5" y="1.5" width="17" height="17" rx="4" fill="#FACC15" />
        <path
          d="M9.4 9.2V13.8C9.4 14.8 8.6 15.3 7.6 15.2C6.9 15.1 6.4 14.7 6.1 14.1"
          stroke="#18181B"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M15.1 10.3C14.5 9.6 13.5 9.3 12.7 9.6C11.9 9.9 11.6 10.7 12.1 11.3C12.6 11.9 14.4 12 14.9 12.8C15.4 13.6 14.9 14.9 13.7 15.1C12.7 15.3 11.8 14.9 11.3 14.2"
          stroke="#18181B"
          strokeWidth="1.55"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Next.js
  if (key.includes("next")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <circle cx="10" cy="10" r="8.4" fill="#18181B" />
        <path
          d="M6.8 14.2V6.4L14.3 15.7"
          stroke="#FFFFFF"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M13.2 6.4V10.8" stroke="#FFFFFF" strokeWidth="1.65" strokeLinecap="round" />
      </svg>
    );
  }

  // React / React Native
  if (key.includes("react")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <circle cx="10" cy="10" r="1.8" fill="#0284C7" />
        <ellipse cx="10" cy="10" rx="7.8" ry="3.1" stroke="#0EA5E9" strokeWidth="1.35" />
        <ellipse
          cx="10"
          cy="10"
          rx="7.8"
          ry="3.1"
          transform="rotate(60 10 10)"
          stroke="#0EA5E9"
          strokeWidth="1.35"
        />
        <ellipse
          cx="10"
          cy="10"
          rx="7.8"
          ry="3.1"
          transform="rotate(120 10 10)"
          stroke="#0EA5E9"
          strokeWidth="1.35"
        />
      </svg>
    );
  }

  // PostgreSQL
  if (key.includes("postgres")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <ellipse cx="10" cy="5.5" rx="6.2" ry="2.6" fill="#BAE6FD" stroke="#2563EB" strokeWidth="1.45" />
        <path
          d="M3.8 5.5V14.3C3.8 15.7 6.6 16.9 10 16.9C13.4 16.9 16.2 15.7 16.2 14.3V5.5"
          fill="#E0F2FE"
          fillOpacity="0.65"
          stroke="#2563EB"
          strokeWidth="1.45"
        />
        <path
          d="M3.8 10C3.8 11.4 6.6 12.6 10 12.6C13.4 12.6 16.2 11.4 16.2 10"
          stroke="#2563EB"
          strokeWidth="1.35"
        />
      </svg>
    );
  }

  // Docker
  if (key.includes("docker")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        {/* Stacked container blocks */}
        <rect x="4.5" y="7.5" width="2.4" height="2.2" rx="0.4" fill="#0284C7" />
        <rect x="7.4" y="7.5" width="2.4" height="2.2" rx="0.4" fill="#0284C7" />
        <rect x="10.3" y="7.5" width="2.4" height="2.2" rx="0.4" fill="#0284C7" />
        <rect x="7.4" y="4.8" width="2.4" height="2.2" rx="0.4" fill="#38BDF8" />
        <rect x="10.3" y="4.8" width="2.4" height="2.2" rx="0.4" fill="#38BDF8" />
        {/* Whale hull */}
        <path
          d="M2.5 11.2H15.2C16.2 11.2 17 10.6 17.6 9.8C18.1 10.8 17.8 12.3 16.7 13.1C15.5 15.2 12.8 16.5 9.2 16.5C5.2 16.5 2.5 14.3 2.5 11.2Z"
          fill="#0EA5E9"
        />
        <circle cx="13.5" cy="13.2" r="0.8" fill="#FFFFFF" />
      </svg>
    );
  }

  // Kubernetes
  if (key.includes("kubernetes") || key === "k8s") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <polygon
          points="10,1.8 16.8,5.2 18.2,12.5 13.5,18 6.5,18 1.8,12.5 3.2,5.2"
          fill="#2563EB"
        />
        <circle cx="10" cy="10.2" r="3.6" stroke="#FFFFFF" strokeWidth="1.45" />
        <path
          d="M10 4.8V15.6M5.2 7.8L14.8 12.6M14.8 7.8L5.2 12.6"
          stroke="#FFFFFF"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle cx="10" cy="10.2" r="1.4" fill="#2563EB" />
      </svg>
    );
  }

  // AWS
  if (key === "aws" || key.includes("amazon")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path
          d="M10 3.2L15.8 6.2V11.6L10 14.6L4.2 11.6V6.2L10 3.2Z"
          fill="#FFF7ED"
          stroke="#18181B"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M10 8.9V14.5M4.4 6.3L10 8.9L15.6 6.3" stroke="#18181B" strokeWidth="1.25" />
        {/* Iconic orange AWS smile arrow */}
        <path
          d="M4.2 15.2C7.4 17.4 12.4 17.5 15.8 15.4"
          stroke="#EA580C"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M14.2 14.8L16.3 15.2L15.6 17.2"
          stroke="#EA580C"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Go / Golang
  if (key === "go" || key.includes("golang")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <rect x="1.5" y="4" width="17" height="12" rx="6" fill="#06B6D4" />
        <path
          d="M8.7 8.4C8.2 7.8 7.3 7.6 6.4 8C5.3 8.4 4.9 9.7 5.2 10.9C5.5 12 6.6 12.6 7.7 12.3C8.5 12.1 9 11.4 9 10.5H7.2"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="13" cy="10.1" r="2.2" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>
    );
  }

  // Rust
  if (key.includes("rust")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <circle cx="10" cy="10" r="6.8" fill="#FFEDD5" stroke="#C2410C" strokeWidth="1.6" strokeDasharray="2.8 1.5" />
        <circle cx="10" cy="10" r="4.6" fill="#FFFFFF" stroke="#18181B" strokeWidth="1.4" />
        <path
          d="M8.3 12.6V7.5H10.6C11.5 7.5 12 8.1 12 8.9C12 9.7 11.4 10.2 10.5 10.2H8.3M10.5 10.2L12.1 12.6"
          stroke="#18181B"
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Python / Python AI
  if (key.includes("python")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path
          d="M10 2.5C7.3 2.5 6.8 3.6 6.8 5.2V7H10.8V7.8H5.2C3.5 7.8 2.5 9 2.5 10.8C2.5 12.6 3.4 13.7 5.2 13.7H6.5V11.8C6.5 10.1 7.6 9.2 9.4 9.2H12.5C13.6 9.2 14.3 8.4 14.3 7.3V5.1C14.3 3.5 13 2.5 10 2.5Z"
          fill="#2563EB"
        />
        <path
          d="M10 17.5C12.7 17.5 13.2 16.4 13.2 14.8V13H9.2V12.2H14.8C16.5 12.2 17.5 11 17.5 9.2C17.5 7.4 16.6 6.3 14.8 6.3H13.5V8.2C13.5 9.9 12.4 10.8 10.6 10.8H7.5C6.4 10.8 5.7 11.6 5.7 12.7V14.9C5.7 16.5 7 17.5 10 17.5Z"
          fill="#F59E0B"
        />
        <circle cx="8.4" cy="4.8" r="0.85" fill="#FFFFFF" />
        <circle cx="11.6" cy="15.2" r="0.85" fill="#FFFFFF" />
      </svg>
    );
  }

  // Redis
  if (key.includes("redis")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path d="M10 13.2L17 10.2L10 7.2L3 10.2L10 13.2Z" fill="#B91C1C" />
        <path d="M10 16.2L17 13.2L10 10.2L3 13.2L10 16.2Z" fill="#DC2626" opacity="0.85" />
        <path d="M10 10.2L17 7.2L10 4.2L3 7.2L10 10.2Z" fill="#EF4444" />
        <circle cx="10" cy="7.2" r="1.2" fill="#FFFFFF" />
      </svg>
    );
  }

  // Apache Kafka
  if (key.includes("kafka")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path d="M7.5 5.2V14.8M9.3 8.8L13.2 6.6M9.3 11.2L13.2 13.4" stroke="#18181B" strokeWidth="1.5" />
        <circle cx="7.5" cy="4.2" r="2" fill="#FFFFFF" stroke="#18181B" strokeWidth="1.45" />
        <circle cx="7.5" cy="10" r="2.3" fill="#EA580C" stroke="#18181B" strokeWidth="1.45" />
        <circle cx="7.5" cy="15.8" r="2" fill="#FFFFFF" stroke="#18181B" strokeWidth="1.45" />
        <circle cx="14.5" cy="6" r="2" fill="#FED7AA" stroke="#18181B" strokeWidth="1.45" />
        <circle cx="14.5" cy="14" r="2" fill="#FED7AA" stroke="#18181B" strokeWidth="1.45" />
      </svg>
    );
  }

  // Node.js
  if (key.includes("node")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <polygon
          points="10,1.8 17,5.8 17,14.2 10,18.2 3,14.2 3,5.8"
          fill="#16A34A"
        />
        <polygon points="10,5.2 14,7.5 14,12.5 10,14.8 6,12.5 6,7.5" fill="#DCFCE7" />
        <circle cx="10" cy="10" r="1.8" fill="#15803D" />
      </svg>
    );
  }

  // Vue.js
  if (key.includes("vue")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path d="M2.2 3.8H6.5L10 9.8L13.5 3.8H17.8L10 17.2L2.2 3.8Z" fill="#10B981" />
        <path d="M5.4 3.8H8.3L10 6.8L11.7 3.8H14.6L10 11.7L5.4 3.8Z" fill="#1E293B" />
      </svg>
    );
  }

  // Java / Spring
  if (key.includes("java") || key.includes("spring")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path
          d="M5 9H13.5V13.2C13.5 15.1 12 16.5 10.1 16.5H8.4C6.5 16.5 5 15.1 5 13.2V9Z"
          fill="#FFEDD5"
          stroke="#EA580C"
          strokeWidth="1.5"
        />
        <path d="M13.5 10.2H15.2C16.2 10.2 16.8 10.9 16.8 11.8C16.8 12.7 16.2 13.4 15.2 13.4H13.5" stroke="#EA580C" strokeWidth="1.45" />
        <path d="M7.8 6.5C7.8 5.2 9.2 4.8 9.2 3.5M10.8 6.5C10.8 5.2 12.2 4.8 12.2 3.5" stroke="#059669" strokeWidth="1.45" strokeLinecap="round" />
      </svg>
    );
  }

  // Flutter
  if (key.includes("flutter")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path d="M11.6 2.5L4 10.1L6.3 12.4L16.2 2.5H11.6Z" fill="#38BDF8" />
        <path d="M11.6 9.5L7.5 13.6L11.6 17.7H16.2L12.1 13.6L16.2 9.5H11.6Z" fill="#0284C7" />
      </svg>
    );
  }

  // MongoDB
  if (key.includes("mongo")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path
          d="M10 2.2C12.8 5.4 14.5 8.1 14.5 11.1C14.5 13.9 12.5 16.2 10 17.5C7.5 16.2 5.5 13.9 5.5 11.1C5.5 8.1 7.2 5.4 10 2.2Z"
          fill="#10B981"
        />
        <path d="M10 5.5V17.5" stroke="#064E3B" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  // DevOps / CI-CD
  if (key.includes("devops") || key.includes("ci/cd") || key.includes("terraform")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <path
          d="M7 13.2C5.1 13.2 3.5 11.8 3.5 10C3.5 8.2 5.1 6.8 7 6.8C9.2 6.8 10.8 13.2 13 13.2C14.9 13.2 16.5 11.8 16.5 10C16.5 8.2 14.9 6.8 13 6.8C10.8 6.8 9.2 13.2 7 13.2Z"
          stroke="#EA580C"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Data Engineering / AI / ML / LLM
  if (key.includes("data") || key.includes("ai") || key.includes("ml") || key.includes("llm")) {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
        <rect x="3" y="10.5" width="3.5" height="6.2" rx="1" fill="#FDBA74" stroke="#D97706" strokeWidth="1.25" />
        <rect x="8.2" y="7" width="3.5" height="9.7" rx="1" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1.25" />
        <rect x="13.5" y="3.5" width="3.5" height="13.2" rx="1" fill="#A7F3D0" stroke="#059669" strokeWidth="1.25" />
      </svg>
    );
  }

  // Fallback: crisp geometric category diamond (never a plain dot)
  const tone = getSkillCategoryTone(category ?? name, name);
  const fillMap = {
    emerald: { fill: "#A7F3D0", stroke: "#059669" },
    sky: { fill: "#BAE6FD", stroke: "#0284C7" },
    coral: { fill: "#FED7AA", stroke: "#EA580C" },
    amber: { fill: "#FDE68A", stroke: "#D97706" },
  } as const;
  const palette = fillMap[tone.family];

  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={baseClass}>
      <rect
        x="10"
        y="2.8"
        width="10.2"
        height="10.2"
        rx="2.4"
        transform="rotate(45 10 2.8)"
        fill={palette.fill}
        stroke={palette.stroke}
        strokeWidth="1.5"
      />
      <circle cx="10" cy="10" r="1.8" fill={palette.stroke} />
    </svg>
  );
}
