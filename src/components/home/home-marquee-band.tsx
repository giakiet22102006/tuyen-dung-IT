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
import { t } from "@/lib/i18n";

export interface MarqueeSkillLink {
  label: string;
  href: string;
}

const TRUST_SIGNALS: ReadonlyArray<{ label: string; icon: LucideIcon }> = [
  { label: "Công khai lương Gross/Net 2026", icon: Calculator },
  { label: "Xác minh tên miền DNS", icon: Globe2 },
  { label: "Đo SLA phản hồi 90 ngày", icon: Timer },
  { label: "3-Pane Mini-ATS", icon: Columns3 },
  { label: "Blind Scorecard", icon: EyeOff },
  { label: "Chat 1-1 Realtime", icon: MessagesSquare },
  { label: "1-Click Apply", icon: MousePointerClick },
  { label: "AI JD–CV Fit", icon: Sparkles },
  { label: "Doanh nghiệp đã xác thực", icon: ShieldCheck },
];

/**
 * Two counter-directional rows sharing ONE WCAG 2.2.2 pause button:
 * row 1 (skills → filtered job links) drifts left-to-right, row 2 (trust
 * signals) right-to-left. Both also pause on hover / keyboard focus.
 */
export function HomeMarqueeBand({ skills }: { skills: MarqueeSkillLink[] }) {
  const [paused, setPaused] = React.useState(false);

  const skillItems = skills.map((skill) => (
    <Link
      key={skill.href}
      href={skill.href}
      className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--stage-border)] bg-[var(--stage-surface)] px-3.5 text-sm font-medium whitespace-nowrap text-[var(--stage-text)] transition-colors duration-150 hover:border-[var(--accent-signal)]/50 hover:text-[var(--accent-signal-bright)]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-signal)]" aria-hidden="true" />
      {skill.label}
    </Link>
  ));

  const trustItems = TRUST_SIGNALS.map(({ label, icon: Icon }) => (
    <span
      key={label}
      className="inline-flex h-10 items-center gap-2 px-2 text-sm whitespace-nowrap text-[var(--stage-text-muted)]"
    >
      <Icon className="h-4 w-4 text-[var(--accent-signal)]" strokeWidth={1.75} aria-hidden="true" />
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
