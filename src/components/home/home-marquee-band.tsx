"use client";

import Link from "next/link";
import {
  Calculator,
  Columns3,
  EyeOff,
  Globe2,
  MessagesSquare,
  MousePointerClick,
  ShieldCheck,
  Sparkles,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { KineticMarquee } from "@/components/motion/kinetic-marquee";
import { getSkillCategoryTone } from "@/lib/brand-color";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface MarqueeSkillLink {
  label: string;
  href: string;
  category?: string;
}

const TRUST_SIGNALS: ReadonlyArray<{ label: string; icon: LucideIcon; iconClass: string }> = [
  { label: "Công khai lương Gross/Net 2026", icon: Calculator, iconClass: "text-[var(--accent-primary)]" },
  { label: "Xác minh tên miền DNS", icon: Globe2, iconClass: "text-[var(--accent-sky)]" },
  { label: "Đo SLA phản hồi 90 ngày", icon: Timer, iconClass: "text-[var(--status-warning)]" },
  { label: "3-Pane Mini-ATS", icon: Columns3, iconClass: "text-[var(--accent-coral)]" },
  { label: "Blind Scorecard", icon: EyeOff, iconClass: "text-[var(--accent-coral)]" },
  { label: "Chat 1-1 Realtime", icon: MessagesSquare, iconClass: "text-[var(--accent-primary)]" },
  { label: "1-Click Apply", icon: MousePointerClick, iconClass: "text-[var(--accent-sky)]" },
  { label: "AI JD–CV Fit", icon: Sparkles, iconClass: "text-[var(--accent-sky)]" },
  { label: "Doanh nghiệp đã xác thực", icon: ShieldCheck, iconClass: "text-[var(--accent-primary)]" },
];

/**
 * Two counter-directional Daylight marquee rows: row 1 (skills -> filtered job
 * links) drifts left-to-right, row 2 (trust signals) right-to-left. Both pause
 * automatically on pointer hover / keyboard focus and stop under
 * prefers-reduced-motion: reduce.
 */
export function HomeMarqueeBand({ skills }: { skills: MarqueeSkillLink[] }) {
  const skillItems = skills.map((skill) => {
    const tone = getSkillCategoryTone(skill.category ?? skill.label, skill.label);
    return (
      <Link
        key={skill.href}
        href={skill.href}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-medium whitespace-nowrap text-[var(--text-primary)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-sm",
          tone.hoverLight,
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", tone.dotLight)} aria-hidden="true" />
        {skill.label}
      </Link>
    );
  });

  const trustItems = TRUST_SIGNALS.map(({ label, icon: Icon, iconClass }) => (
    <span
      key={label}
      className="inline-flex h-9 items-center gap-2 px-2 text-sm font-medium whitespace-nowrap text-[var(--text-secondary)]"
    >
      <Icon className={cn("h-4 w-4", iconClass)} strokeWidth={1.75} aria-hidden="true" />
      {label}
    </span>
  ));

  return (
    <div className="flex flex-col gap-3">
      <KineticMarquee
        label={t("home.skillsMarquee")}
        items={skillItems}
        reverse
        durationSeconds={36}
        showControl={false}
        tone="light"
      />
      <KineticMarquee
        label={t("home.trustMarquee")}
        items={trustItems}
        durationSeconds={42}
        showControl={false}
        tone="light"
        listClassName="gap-6 pr-6"
      />
    </div>
  );
}
