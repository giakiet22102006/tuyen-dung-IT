"use client";

import * as React from "react";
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
import { KineticMarquee, MarqueePauseButton } from "@/components/motion/kinetic-marquee";
import { getSkillCategoryTone } from "@/lib/brand-color";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface MarqueeSkillLink {
  label: string;
  href: string;
  category?: string;
}

const TRUST_SIGNALS: ReadonlyArray<{ label: string; icon: LucideIcon; iconClass: string }> = [
  { label: "Công khai lương Gross/Net 2026", icon: Calculator, iconClass: "text-[var(--accent-signal-bright)]" },
  { label: "Xác minh tên miền DNS", icon: Globe2, iconClass: "text-[var(--accent-sky-bright)]" },
  { label: "Đo SLA phản hồi 90 ngày", icon: Timer, iconClass: "text-[var(--accent-amber-bright)]" },
  { label: "3-Pane Mini-ATS", icon: Columns3, iconClass: "text-[var(--accent-coral-bright)]" },
  { label: "Blind Scorecard", icon: EyeOff, iconClass: "text-[var(--accent-coral-bright)]" },
  { label: "Chat 1-1 Realtime", icon: MessagesSquare, iconClass: "text-[var(--accent-signal-bright)]" },
  { label: "1-Click Apply", icon: MousePointerClick, iconClass: "text-[var(--accent-sky-bright)]" },
  { label: "AI JD–CV Fit", icon: Sparkles, iconClass: "text-[var(--accent-sky-bright)]" },
  { label: "Doanh nghiệp đã xác thực", icon: ShieldCheck, iconClass: "text-[var(--accent-signal-bright)]" },
];

/**
 * Two counter-directional rows sharing ONE WCAG 2.2.2 pause button:
 * row 1 (skills → filtered job links) drifts left-to-right, row 2 (trust
 * signals) right-to-left. Both also pause on hover / keyboard focus.
 */
export function HomeMarqueeBand({ skills }: { skills: MarqueeSkillLink[] }) {
  const [paused, setPaused] = React.useState(false);

  const skillItems = skills.map((skill) => {
    const tone = getSkillCategoryTone(skill.category ?? skill.label, skill.label);
    return (
      <Link
        key={skill.href}
        href={skill.href}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--stage-border)] bg-[var(--stage-surface)] px-3.5 text-sm font-medium whitespace-nowrap text-[var(--stage-text)] transition-colors duration-150",
          tone.hoverDark,
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", tone.dotDark)} aria-hidden="true" />
        {skill.label}
      </Link>
    );
  });

  const trustItems = TRUST_SIGNALS.map(({ label, icon: Icon, iconClass }) => (
    <span
      key={label}
      className="inline-flex h-10 items-center gap-2 px-2 text-sm whitespace-nowrap text-[var(--stage-text-muted)]"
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
        paused={paused}
        showControl={false}
        tone="dark"
      />
      <KineticMarquee
        label={t("home.trustMarquee")}
        items={trustItems}
        durationSeconds={42}
        paused={paused}
        showControl={false}
        tone="dark"
        listClassName="gap-6 pr-6"
      />
      <div className="flex justify-center">
        <MarqueePauseButton
          paused={paused}
          onToggle={() => setPaused((prev) => !prev)}
          tone="dark"
        />
      </div>
    </div>
  );
}
