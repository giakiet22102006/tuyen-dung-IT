"use client";

import * as React from "react";
import {
  CalendarCheck,
  Calculator,
  Clock,
  EyeOff,
  Gauge,
  Hourglass,
  MessagesSquare,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { KineticMarquee, MarqueePauseButton } from "@/components/motion/kinetic-marquee";
import { grossToNet2026 } from "@/features/salary/calculator-2026";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------- */
/* Pointer spotlight (desktop only, transform-driven)                       */
/* ---------------------------------------------------------------------- */

export interface AuthSpotlightProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Soft emerald spotlight following the mouse. Writes --mx/--my on the
 * spotlight node ONLY (not the pane), so each pointermove restyles one
 * element instead of the whole subtree; rAF coalesces events to 1 per frame.
 * Touch/pen input keeps the static resting position.
 */
export function AuthSpotlight({ children, className }: AuthSpotlightProps) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const spotRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
      }
    };
  }, []);

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || frameRef.current !== null) {
      return;
    }
    const { clientX, clientY } = event;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const root = rootRef.current;
      const spot = spotRef.current;
      if (!root || !spot) {
        return;
      }
      const rect = root.getBoundingClientRect();
      spot.style.setProperty("--mx", `${Math.round(clientX - rect.left)}px`);
      spot.style.setProperty("--my", `${Math.round(clientY - rect.top)}px`);
    });
  }

  return (
    <div
      ref={rootRef}
      onPointerMove={handlePointerMove}
      className={cn("relative isolate overflow-hidden", className)}
    >
      <div
        ref={spotRef}
        aria-hidden="true"
        className="vn-spotlight pointer-events-none absolute left-0 top-0 -z-10"
      />
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Vertical product stream (2 counter-directional columns)                  */
/* ---------------------------------------------------------------------- */

const VND = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

type StreamAccent = "emerald" | "sky" | "coral" | "amber";

const STREAM_ACCENT_ICON: Record<StreamAccent, string> = {
  emerald: "text-[var(--accent-signal-bright)]",
  sky: "text-[var(--accent-sky-bright)]",
  coral: "text-[var(--accent-coral-bright)]",
  amber: "text-[var(--accent-amber-bright)]",
};

function StreamCard({
  icon: Icon,
  title,
  accent,
  children,
}: {
  icon: LucideIcon;
  title: string;
  accent: StreamAccent;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--stage-border)] bg-[var(--stage-surface)] p-4 shadow-[0_12px_32px_-20px_rgba(0,0,0,0.9)]">
      <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--stage-text-muted)]">
        <Icon
          className={cn("h-4 w-4", STREAM_ACCENT_ICON[accent])}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {title}
      </p>
      {children}
    </div>
  );
}

export function AuthKineticStream() {
  const [paused, setPaused] = React.useState(false);

  // Real 2026 engine for the salary card, not a hard-coded number.
  const salary = React.useMemo(() => grossToNet2026({ grossVnd: 35_000_000 }), []);
  const netMillions = VND.format(salary.netVnd / 1_000_000);

  const columnA = [
    <StreamCard key="job" icon={ShieldCheck} title="Tin tuyển dụng đã xác minh" accent="sky">
      <p className="text-sm font-semibold text-[var(--stage-text)]">Senior Frontend (React)</p>
      <p className="font-mono text-[13px] tabular-nums text-[var(--accent-signal-bright)]">
        40 – 55 triệu Gross
      </p>
    </StreamCard>,
    <StreamCard key="fit" icon={Gauge} title="Độ khớp JD–CV" accent="sky">
      <div className="flex items-center gap-3">
        <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--accent-sky-bright)]">
          88%
        </span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <span
            className="vn-meter block h-full rounded-full bg-gradient-to-r from-[var(--accent-sky-bright)] to-[var(--accent-signal-bright)]"
            style={{ "--vn-meter": 0.88 } as React.CSSProperties}
          />
        </span>
      </div>
    </StreamCard>,
    <StreamCard key="offer" icon={Hourglass} title="Offer đang chờ phản hồi" accent="amber">
      <p className="font-mono text-lg font-semibold tabular-nums text-[var(--accent-amber-bright)]">
        Còn 36:12:05
      </p>
    </StreamCard>,
    <StreamCard key="sla" icon={Clock} title="SLA phản hồi 90 ngày" accent="emerald">
      <p className="font-mono text-sm tabular-nums text-[var(--accent-signal-bright)]">
        94% · ~18h
      </p>
    </StreamCard>,
  ];

  const columnB = [
    <StreamCard key="schedule" icon={CalendarCheck} title="Lịch phỏng vấn tự chọn" accent="sky">
      <p className="text-sm text-[var(--stage-text)]">Thứ Năm, 14:00</p>
      <p className="text-[13px] text-[var(--accent-sky-bright)]">Ứng viên đã xác nhận</p>
    </StreamCard>,
    <StreamCard key="score" icon={EyeOff} title="Blind Scorecard" accent="coral">
      <div className="flex gap-1.5" aria-label="4 trên 5 điểm">
        {Array.from({ length: 5 }, (_, i) => (
          <span
            key={i}
            className={cn(
              "h-2 w-6 rounded-full",
              i < 4 ? "bg-[var(--accent-coral-bright)]" : "bg-white/10"
            )}
          />
        ))}
      </div>
    </StreamCard>,
    <StreamCard key="salary" icon={Calculator} title="Lương Gross → Net 2026" accent="emerald">
      <p className="font-mono text-sm tabular-nums text-[var(--stage-text)]">
        35 triệu → <span className="text-[var(--accent-signal-bright)]">{netMillions} triệu</span>
      </p>
    </StreamCard>,
    <StreamCard key="chat" icon={MessagesSquare} title="Chat 1-1 Realtime" accent="emerald">
      <p className="text-sm text-[var(--stage-text)]">“Em gửi thêm portfolio ạ.”</p>
    </StreamCard>,
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-1 gap-4">
        <KineticMarquee
          label="Minh họa tính năng ứng viên"
          axis="y"
          items={columnA}
          durationSeconds={38}
          paused={paused}
          showControl={false}
          tone="dark"
          className="h-full min-h-0"
        />
        <KineticMarquee
          label="Minh họa tính năng nhà tuyển dụng"
          axis="y"
          reverse
          items={columnB}
          durationSeconds={44}
          paused={paused}
          showControl={false}
          tone="dark"
          className="h-full min-h-0"
        />
      </div>
      <div className="shrink-0">
        <MarqueePauseButton
          paused={paused}
          onToggle={() => setPaused((prev) => !prev)}
          tone="dark"
        />
      </div>
    </div>
  );
}
