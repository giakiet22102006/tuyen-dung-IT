"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import {
  CopilotCompassMark,
  DuotoneBlindMark,
  DuotoneChatMark,
  DuotoneDnsMark,
  DuotoneKanbanMark,
  DuotoneSalaryMark,
  DuotoneSlaMark,
  PlayfulTouchIcon,
  VerifiedSealIcon,
  type CraftIconProps,
} from "@/components/icons/craft-icons";
import { TechLogo } from "@/components/icons/tech-logos";
import { KineticMarquee } from "@/components/motion/kinetic-marquee";
import { getSkillCategoryTone } from "@/lib/brand-color";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface MarqueeSkillLink {
  label: string;
  href: string;
  category?: string;
}

const TRUST_SIGNALS: ReadonlyArray<{ label: string; icon: ComponentType<CraftIconProps> }> = [
  { label: "Công khai lương Gross/Net 2026", icon: DuotoneSalaryMark },
  { label: "Xác minh tên miền DNS", icon: DuotoneDnsMark },
  { label: "Đo SLA phản hồi 90 ngày", icon: DuotoneSlaMark },
  { label: "3-Pane Mini-ATS", icon: DuotoneKanbanMark },
  { label: "Blind Scorecard", icon: DuotoneBlindMark },
  { label: "Chat 1-1 Realtime", icon: DuotoneChatMark },
  { label: "1-Click Apply", icon: PlayfulTouchIcon },
  { label: "AI JD–CV Fit", icon: CopilotCompassMark },
  { label: "Doanh nghiệp đã xác thực", icon: VerifiedSealIcon },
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
        <TechLogo name={skill.label} category={skill.category} className="h-4 w-4" />
        {skill.label}
      </Link>
    );
  });

  const trustItems = TRUST_SIGNALS.map(({ label, icon: Icon }) => (
    <span
      key={label}
      className="inline-flex h-9 items-center gap-2 px-2 text-sm font-medium whitespace-nowrap text-[var(--text-secondary)]"
    >
      <Icon className="h-4 w-4" />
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
