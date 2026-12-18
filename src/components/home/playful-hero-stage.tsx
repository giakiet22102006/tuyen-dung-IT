"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Gauge,
  MapPin,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Right-column asymmetric playful card stack for the Daylight Hero.
 * Combines a tactile focal Job preview (with interactive spring Bookmark
 * toggle) and tilted floating stickers (SLA, JD-CV Fit, Verified Trust) that
 * gently follow mouse position via rAF-coalesced CSS variables on one node.
 */
export function PlayfulHeroStage() {
  const deckRef = React.useRef<HTMLDivElement>(null);
  const frameRef = React.useRef<number | null>(null);
  const [savedDemo, setSavedDemo] = React.useState(false);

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
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      return;
    }
    const { clientX, clientY } = event;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const deck = deckRef.current;
      if (!deck) {
        return;
      }
      const rect = deck.getBoundingClientRect();
      const nx = (clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
      const ny = (clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
      deck.style.setProperty("--px", `${Math.round(nx * 14)}px`);
      deck.style.setProperty("--py", `${Math.round(ny * 10)}px`);
    });
  }

  function handlePointerLeave() {
    const deck = deckRef.current;
    if (deck) {
      deck.style.setProperty("--px", "0px");
      deck.style.setProperty("--py", "0px");
    }
  }

  return (
    <div
      ref={deckRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="Minh họa thẻ việc làm và chỉ số minh bạch VN.ITJobs"
      className="vn-hero-deck relative mx-auto w-full max-w-[520px] pb-6 pt-5 sm:px-4 sm:pb-10 sm:pt-10"
    >
      {/* Subtle hand-drawn curved dashed arrow pointing toward focal card */}
      <svg
        aria-hidden="true"
        viewBox="0 0 76 52"
        fill="none"
        className="pointer-events-none absolute -left-4 top-2 hidden h-12 w-16 text-[var(--accent-sky)]/70 xl:block"
      >
        <path
          d="M6 10C22 6 42 12 58 34"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="4 5"
        />
        <path
          d="M52 35L60 36L59 27"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Top-Right floating sticker: 90d SLA (Coral-Peach playful tilt) */}
      <div className="vn-parallax-near relative z-20 mb-3 flex justify-end sm:absolute sm:-right-3 sm:-top-3 sm:mb-0">
        <Link
          href="/companies"
          className="vn-float-a inline-flex items-center gap-2 rounded-2xl border border-[#fed7aa] bg-[#fff7ed]/95 px-3.5 py-2 text-xs font-semibold text-[var(--accent-coral-text)] shadow-[0_12px_28px_-14px_rgba(234,88,12,0.35)] backdrop-blur-sm transition-transform duration-300 hover:rotate-0 sm:rotate-[3deg]"
        >
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#ffedd5] text-[var(--accent-coral)]">
            <Zap className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-mono text-[13px] font-bold tabular-nums">94% · ~18h</span>
            <span className="text-[11px] font-medium text-[var(--accent-coral-text)]/80">
              SLA phản hồi thật
            </span>
          </span>
        </Link>
      </div>

      {/* Main Focal Card: Featured IT Opening with tactile Bookmark toy */}
      <div className="relative z-10 rounded-[22px] border border-[#e2e8f0] bg-white p-5 shadow-[0_28px_64px_-28px_rgba(15,23,42,0.18),0_0_0_1px_rgba(15,23,42,0.03)] transition-transform duration-300 sm:-rotate-[1.25deg] sm:hover:rotate-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#a7f3d0] bg-[#ecfdf5] font-mono text-sm font-bold text-[#065f46]">
              TL
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  TechViet Labs
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#bae6fd] bg-[var(--accent-sky-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-sky-text)]">
                  <ShieldCheck className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  Verified
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>TP. Hồ Chí Minh · Hybrid</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSavedDemo((prev) => !prev)}
            aria-label={savedDemo ? "Bỏ lưu tin minh họa" : "Lưu thử tin minh họa"}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors duration-150",
              savedDemo
                ? "vn-pop-confirm border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]"
                : "border-[var(--border-default)] bg-[var(--bg-subtle)]/70 text-[var(--text-secondary)] hover:border-[#fdba74] hover:bg-[#fff7ed] hover:text-[var(--accent-coral-text)]"
            )}
          >
            {savedDemo ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={2.25} aria-hidden="true" />
                <span>Đã lưu!</span>
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Lưu thử</span>
              </>
            )}
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold leading-snug tracking-[-0.02em] text-[var(--text-primary)]">
          Senior Fullstack Engineer (Next.js / TypeScript)
        </h2>

        {/* Vivid Emerald Salary Pill */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#a7f3d0]/80 bg-[#ecfdf5]/70 px-3.5 py-2.5">
          <div>
            <p className="font-mono text-lg font-bold tabular-nums text-[var(--accent-primary)]">
              45 – 65 triệu
            </p>
            <p className="text-[11px] font-medium text-[#065f46]/80">
              Gross / tháng · Chuẩn Luật Thuế 2026
            </p>
          </div>
          <Link
            href="/search?q=Next.js"
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
          >
            <span>Xem ngay</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        {/* Playful tech tags */}
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bae6fd] bg-[#f0f9ff] px-2.5 py-1 text-xs font-medium text-[#075985]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0284c7]" aria-hidden="true" />
            TypeScript
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bae6fd] bg-[#f0f9ff] px-2.5 py-1 text-xs font-medium text-[#075985]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0284c7]" aria-hidden="true" />
            Next.js 16
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-1 text-xs font-medium text-[#065f46]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
            PostgreSQL
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fed7aa] bg-[#fff7ed] px-2.5 py-1 text-xs font-medium text-[#9a3412]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#ea580c]" aria-hidden="true" />
            Docker
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border-default)]/80 pt-3 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
            <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
            Ứng tuyển 1 chạm · Đổi CV tại chỗ
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--accent-sky-text)]">
            100% Minh bạch
          </span>
        </div>
      </div>

      {/* Bottom Floating Stickers Row */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:mt-0 sm:block">
        {/* Bottom-Left Floating Sticker: AI JD-CV Fit (Sky tilt) */}
        <div className="vn-parallax-far relative z-20 sm:absolute sm:-bottom-2 sm:-left-3">
          <div className="vn-float-b flex items-center gap-2.5 rounded-2xl border border-[#bae6fd] bg-white/95 px-3.5 py-2.5 shadow-[0_14px_30px_-16px_rgba(2,132,199,0.32)] backdrop-blur-sm transition-transform duration-300 hover:rotate-0 sm:-rotate-[3deg]">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]">
              <Gauge className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-sm font-bold tabular-nums text-[var(--accent-sky-text)]">
                  88% Fit AI
                </span>
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-sky)]" strokeWidth={2} aria-hidden="true" />
              </div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                Gợi ý 3 điểm nâng CV trước khi nộp
              </p>
            </div>
          </div>
        </div>

        {/* Bottom-Right Tiny Pill Sticker: Zero Ghost CV (Mint tilt) */}
        <div className="vn-parallax-near relative z-20 sm:absolute sm:-bottom-1 sm:right-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#a7f3d0] bg-[#ecfdf5]/95 px-3 py-1.5 text-xs font-semibold text-[#065f46] shadow-[0_10px_24px_-14px_rgba(5,150,105,0.35)] transition-transform duration-300 hover:rotate-0 sm:rotate-[2.5deg]">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-signal)]" aria-hidden="true" />
            <span>Không ghost CV · Có Timeline</span>
          </div>
        </div>
      </div>
    </div>
  );
}
