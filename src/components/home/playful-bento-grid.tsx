"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  EyeOff,
  LockOpen,
  Star,
} from "lucide-react";
import {
  CalendarPinIcon,
  CopilotCompassMark,
  CopilotPrismIcon,
  PlayfulTouchIcon,
  SalaryCoinsIcon,
  ScorecardBoardIcon,
} from "@/components/icons/craft-icons";
import { grossToNet2026 } from "@/features/salary/calculator-2026";
import { cn } from "@/lib/utils";

const VND_FORMATTER = new Intl.NumberFormat("vi-VN");
const SALARY_PRESETS = [20, 35, 55, 80] as const;

const DEMO_SLOTS = [
  { id: "wed", day: "Thứ Tư", time: "10:00 – 10:45", host: "Tech Lead + HR" },
  { id: "thu", day: "Thứ Năm", time: "14:00 – 14:45", host: "Tech Lead + HR" },
  { id: "fri", day: "Thứ Sáu", time: "09:30 – 10:15", host: "Engineering Manager" },
] as const;

const COPILOT_STARTERS = [
  "Việc React / Next.js lương trên 35 triệu?",
  "45 triệu Gross theo luật 2026 còn bao nhiêu Net?",
] as const;

function formatVnd(amount: number): string {
  return `${VND_FORMATTER.format(Math.round(amount))} ₫`;
}

/**
 * Playful Startup Craft 4-tile Interactive Bento Grid (Mint · Coral · Sky · Deep Slate).
 * Every tile provides a real tactile micro-interaction (live 2026 salary slider,
 * 1-tap Cal.com-style slot picker, real Copilot Drawer launcher, interactive
 * Blind Scorecard dot/star rating).
 */
export function PlayfulBentoGrid() {
  // Tile 1: Live 2026 Gross -> Net slider (real calculator engine)
  const [grossMillions, setGrossMillions] = React.useState(40);
  const salary = React.useMemo(
    () => grossToNet2026({ grossVnd: grossMillions * 1_000_000, region: 1, dependents: 0 }),
    [grossMillions],
  );
  const netScale = Math.max(0, Math.min(1, salary.netVnd / Math.max(1, salary.grossVnd)));
  const netPlusInsScale = Math.max(
    netScale,
    Math.min(1, (salary.netVnd + salary.totalInsuranceVnd) / Math.max(1, salary.grossVnd)),
  );

  // Tile 2: 1-tap self-scheduling slot picker toy
  const [selectedSlotId, setSelectedSlotId] = React.useState<string>("thu");
  const activeSlot = DEMO_SLOTS.find((s) => s.id === selectedSlotId) ?? DEMO_SLOTS[1]!;

  // Tile 4: Interactive Blind Scorecard rating toy
  const [designScore, setDesignScore] = React.useState(4);
  const [codeScore, setCodeScore] = React.useState(5);
  const [scorecardUnlocked, setScorecardUnlocked] = React.useState(false);

  const avgScore = ((designScore + codeScore) / 2).toFixed(1);

  function openCopilotDrawer(prompt?: string) {
    window.dispatchEvent(
      new CustomEvent("vnitjobs:open-copilot", {
        detail: prompt ? { prompt } : undefined,
      }),
    );
  }

  return (
    <section aria-label="Trải nghiệm tương tác nhanh VN.ITJobs" className="vn-reveal">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[60ch]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fed7aa] bg-[#fff7ed] px-3 py-1 text-xs font-semibold text-[var(--accent-coral-text)]">
            <PlayfulTouchIcon className="h-4 w-4" />
            <span>Chạm thử trực tiếp</span>
          </span>
          <h2 className="mt-3 font-display text-[26px] font-extrabold leading-[1.26] tracking-[-0.012em] text-[var(--text-primary)] sm:text-[31px]">
            Mọi công cụ tuyển &amp; tìm việc IT gói gọn trong một chạm
          </h2>
        </div>
        <p className="max-w-[38ch] text-sm leading-relaxed text-[var(--text-secondary)]">
          Kéo thử thanh lương 2026, bấm chốt lịch phỏng vấn hay gọi Trợ lý AI ngay bên dưới.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* ============================================================ */}
        {/* Tile 1 (Wide · Mint Pastel): Live 2026 Gross -> Net Toy       */}
        {/* ============================================================ */}
        <article className="vn-spring-lift group relative flex flex-col justify-between gap-5 overflow-hidden rounded-[22px] border border-[#a7f3d0] bg-gradient-to-br from-[#ecfdf5] via-[#f0fdf9] to-white p-6 shadow-[var(--shadow-crisp)] hover:shadow-[var(--shadow-raised)] lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <SalaryCoinsIcon className="h-11 w-11 transition-transform duration-300 group-hover:-rotate-6 motion-reduce:transform-none" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold leading-snug tracking-[-0.008em] text-[var(--text-primary)]">
                  Tính nhanh Gross → Net 2026
                </h3>
                <p className="text-xs font-medium leading-relaxed text-[#065f46]/85">
                  Biểu thuế 5 bậc mới · Giảm trừ bản thân 15,5 triệu
                </p>
              </div>
            </div>

            <Link
              href="/salary"
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#a7f3d0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#065f46] transition-colors duration-150 hover:bg-[#d1fae5]"
            >
              <span>Bảng chi tiết</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>

          <div className="rounded-2xl border border-[#a7f3d0]/80 bg-white/90 p-4 shadow-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="bento-gross-slider"
                className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"
              >
                Lương Gross tháng
              </label>
              <span className="text-xl font-bold tracking-[-0.01em] tabular-nums text-[var(--text-primary)]">
                {grossMillions} triệu ₫
              </span>
            </div>

            <input
              id="bento-gross-slider"
              type="range"
              min={15}
              max={100}
              step={1}
              value={grossMillions}
              onChange={(event) => setGrossMillions(Number(event.target.value))}
              className="mt-3 h-2 w-full cursor-pointer accent-[var(--accent-primary)]"
            />

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {SALARY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGrossMillions(preset)}
                  className={cn(
                    "inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors duration-150",
                    grossMillions === preset
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                      : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[#6ee7b7] hover:bg-[#ecfdf5]",
                  )}
                >
                  {preset}tr
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-3.5 border-t border-[var(--border-default)]/70 pt-4 sm:grid-cols-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[var(--text-muted)]">Thực nhận Net</p>
                <p className="text-lg font-bold tabular-nums text-[var(--accent-primary)]">
                  {formatVnd(salary.netVnd)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-[var(--text-muted)]">BHXH / YT / TN</p>
                <p className="text-sm font-semibold tabular-nums text-[var(--accent-sky-text)]">
                  -{formatVnd(salary.totalInsuranceVnd)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-[var(--text-muted)]">Thuế TNCN</p>
                <p className="text-sm font-semibold tabular-nums text-[var(--accent-coral-text)]">
                  -{formatVnd(salary.pitVnd)}
                </p>
              </div>
            </div>

            {/* Tri-Tone stacked proportion bar (GPU-only scaleX transforms) */}
            <div
              className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]"
              aria-hidden="true"
            >
              <div
                className="absolute inset-0 origin-left bg-[var(--accent-coral)] transition-transform duration-200"
                style={{ transform: "scaleX(1)" }}
              />
              <div
                className="absolute inset-0 origin-left bg-[var(--accent-sky)] transition-transform duration-200"
                style={{ transform: `scaleX(${netPlusInsScale.toFixed(4)})` }}
              />
              <div
                className="absolute inset-0 origin-left bg-[var(--accent-signal)] transition-transform duration-200"
                style={{ transform: `scaleX(${netScale.toFixed(4)})` }}
              />
            </div>
          </div>
        </article>

        {/* ============================================================ */}
        {/* Tile 2 (Coral-Peach Pastel): 1-Tap Interview Slot Picker Toy  */}
        {/* ============================================================ */}
        <article className="vn-spring-lift group relative flex flex-col justify-between gap-4 overflow-hidden rounded-[22px] border border-[#fed7aa] bg-gradient-to-br from-[#fff7ed] via-[#fffaf5] to-white p-6 shadow-[var(--shadow-crisp)] hover:shadow-[var(--shadow-raised)] lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <CalendarPinIcon className="h-11 w-11 transition-transform duration-300 group-hover:rotate-6 motion-reduce:transform-none" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold leading-snug tracking-[-0.008em] text-[var(--text-primary)]">
                  Tự chọn lịch phỏng vấn
                </h3>
                <p className="text-xs font-medium leading-relaxed text-[var(--accent-coral-text)]/85">
                  Khóa slot chống trùng · Gửi ngay file .ics
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Chọn thử khung giờ phỏng vấn">
            {DEMO_SLOTS.map((slot) => {
              const selected = slot.id === selectedSlotId;
              return (
                <button
                  key={slot.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setSelectedSlotId(slot.id)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-150",
                    selected
                      ? "vn-pop-confirm border-[var(--accent-coral)] bg-white shadow-xs"
                      : "border-[#fed7aa]/80 bg-white/70 hover:bg-white",
                  )}
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                      {slot.day} · <span className="tabular-nums">{slot.time}</span>
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">{slot.host}</p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
                      selected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                        : "border-[var(--border-strong)] bg-white text-transparent",
                    )}
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>

          <div
            key={activeSlot.id}
            className="vn-pop-confirm flex items-center justify-between gap-2 rounded-xl border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-2 text-xs font-semibold text-[#065f46]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={2.25} aria-hidden="true" />
              Đã chốt {activeSlot.day} ({activeSlot.time.split(" ")[0]})
            </span>
            <span className="font-mono text-[11px]">.ics ready</span>
          </div>
        </article>

        {/* ============================================================ */}
        {/* Tile 3 (Sky Pastel): Real AI Copilot ⌘K Launcher              */}
        {/* ============================================================ */}
        <article className="vn-spring-lift group relative flex flex-col justify-between gap-4 overflow-hidden rounded-[22px] border border-[#bae6fd] bg-gradient-to-br from-[#f0f9ff] via-[#f8fcff] to-white p-6 shadow-[var(--shadow-crisp)] hover:shadow-[var(--shadow-raised)] lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <CopilotPrismIcon className="h-11 w-11 transition-transform duration-300 group-hover:rotate-12 motion-reduce:transform-none" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold leading-snug tracking-[-0.008em] text-[var(--text-primary)]">
                  Hỏi nhanh AI Copilot
                </h3>
                <p className="text-xs font-medium leading-relaxed text-[var(--accent-sky-text)]/85">
                  Khóa đúng miền IT · Dẫn link việc làm thật
                </p>
              </div>
            </div>
            <kbd className="rounded-lg border border-[#bae6fd] bg-white px-2 py-1 font-mono text-xs font-semibold text-[var(--accent-sky-text)] shadow-2xs">
              ⌘K
            </kbd>
          </div>

          <div className="flex flex-col gap-2">
            {COPILOT_STARTERS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => openCopilotDrawer(prompt)}
                className="group flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#bae6fd]/90 bg-white/90 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-sky)] hover:bg-[#e0f2fe]/50"
              >
                <span>“{prompt}”</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-sky)] transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCopilotDrawer()}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-sky)] px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--accent-sky-hover)]"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/95">
              <CopilotCompassMark className="h-3.5 w-3.5" />
            </span>
            <span>Mở Trợ lý AI ngay</span>
          </button>
        </article>

        {/* ============================================================ */}
        {/* Tile 4 (Deep Slate Anchor): Mini-ATS & Blind Scorecard Toy    */}
        {/* ============================================================ */}
        <article className="vn-spring-lift group relative flex flex-col justify-between gap-4 overflow-hidden rounded-[22px] border border-[#1e293b] bg-[#111827] p-6 text-[#f8fafc] shadow-[0_20px_50px_-28px_rgba(15,23,42,0.45)] lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <ScorecardBoardIcon className="h-11 w-11 transition-transform duration-300 group-hover:-rotate-3 motion-reduce:transform-none" />
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold leading-snug tracking-[-0.008em] text-white">
                  Mini-ATS 3 cột &amp; Blind Scorecard
                </h3>
                <p className="text-xs leading-relaxed text-[#94a3b8]">
                  Chấm điểm độc lập chống hiệu ứng mỏ neo · Mở khóa sau khi nộp
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold tabular-nums text-[#38bdf8]">
              <Star className="h-3.5 w-3.5 fill-[#fbbf24] text-[#fbbf24]" aria-hidden="true" />
              <span>Trung bình {avgScore} / 5</span>
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {/* Criterion 1 */}
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#e2e8f0]">Thiết kế hệ thống</span>
                <span className="font-bold tabular-nums text-[#34d399]">
                  {designScore}/5
                </span>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5" role="group" aria-label="Chấm thử điểm Thiết kế hệ thống">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setDesignScore(value)}
                    aria-label={`${value} điểm Thiết kế hệ thống`}
                    className={cn(
                      "min-h-9 flex-1 cursor-pointer rounded-md text-xs font-bold tabular-nums transition-colors duration-150",
                      value <= designScore
                        ? "bg-[#10b981] text-[#052e16]"
                        : "bg-white/10 text-[#94a3b8] hover:bg-white/15",
                    )}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>

            {/* Criterion 2 */}
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#e2e8f0]">Go &amp; Concurrency</span>
                <span className="font-bold tabular-nums text-[#38bdf8]">
                  {codeScore}/5
                </span>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5" role="group" aria-label="Chấm thử điểm Go và Concurrency">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setCodeScore(value)}
                    aria-label={`${value} điểm Go và Concurrency`}
                    className={cn(
                      "min-h-9 flex-1 cursor-pointer rounded-md text-xs font-bold tabular-nums transition-colors duration-150",
                      value <= codeScore
                        ? "bg-[#38bdf8] text-[#082f49]"
                        : "bg-white/10 text-[#94a3b8] hover:bg-white/15",
                    )}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5">
            <button
              type="button"
              onClick={() => setScorecardUnlocked((prev) => !prev)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors duration-150",
                scorecardUnlocked
                  ? "vn-pop-confirm border-[#34d399]/40 bg-[#064e3b]/60 text-[#6ee7b7]"
                  : "border-white/15 bg-white/10 text-white hover:bg-white/15",
              )}
            >
              {scorecardUnlocked ? (
                <>
                  <LockOpen className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>Đã nộp phiếu · Mở khóa nhận xét đồng đội (4.6/5)</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-[#fb923c]" strokeWidth={2} aria-hidden="true" />
                  <span>Nộp thử Scorecard để mở khóa điểm đồng đội</span>
                </>
              )}
            </button>

            <Link
              href="/auth/sign-up?next=%2Fworkspace"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#34d399] hover:underline"
            >
              <span>Tạo Workspace miễn phí</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </article>
      </div>
    </section>
  );
}
