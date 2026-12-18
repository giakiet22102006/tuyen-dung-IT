"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  Check,
  Clock,
  Columns3,
  EyeOff,
  FileText,
  Gauge,
  MapPin,
  MessagesSquare,
  SendHorizontal,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { grossToNet2026 } from "@/features/salary/calculator-2026";
import { getCompanyMonogramTone, getSkillCategoryTone } from "@/lib/brand-color";
import type { VnRegionCode } from "@/lib/locations";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type StageTabId = "ats" | "fit" | "salary";

const STAGE_TABS: ReadonlyArray<{
  id: StageTabId;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  activeIconClass: string;
}> = [
  {
    id: "ats",
    label: "Mini-ATS 3 cột",
    shortLabel: "Mini-ATS",
    icon: Columns3,
    activeIconClass: "text-[var(--accent-coral)]",
  },
  {
    id: "fit",
    label: "JD–CV Fit & SLA",
    shortLabel: "Fit & SLA",
    icon: Gauge,
    activeIconClass: "text-[var(--accent-sky)]",
  },
  {
    id: "salary",
    label: "Lương Gross ↔ Net 2026",
    shortLabel: "Gross ↔ Net",
    icon: Calculator,
    activeIconClass: "text-[var(--accent-primary)]",
  },
];

const VND_FORMATTER = new Intl.NumberFormat("vi-VN");

function formatVnd(amount: number): string {
  return `${VND_FORMATTER.format(Math.round(amount))} ₫`;
}

/* ---------------------------------------------------------------------- */
/* Tab 1: 3-pane Mini-ATS preview                                          */
/* ---------------------------------------------------------------------- */

const DEMO_CANDIDATES = [
  {
    initials: "MK",
    name: "Trần Minh Khoa",
    meta: "Backend Go · 6 năm",
    fit: 88,
    stage: "Phỏng vấn",
  },
  { initials: "LA", name: "Nguyễn Lan Anh", meta: "Platform · 5 năm", fit: 82, stage: "Sàng lọc" },
  { initials: "HD", name: "Phạm Hoàng Duy", meta: "Backend · 4 năm", fit: 74, stage: "Mới" },
  { initials: "TV", name: "Lê Thảo Vy", meta: "SRE · 7 năm", fit: 69, stage: "Mới" },
] as const;

const DEMO_SCORECARD = [
  { label: "Thiết kế hệ thống", score: 4 },
  { label: "Go & concurrency", score: 5 },
  { label: "Giao tiếp kỹ thuật", score: 4 },
] as const;

function AtsPreview() {
  return (
    <div className="grid gap-px overflow-hidden rounded-xl bg-[var(--border-default)] md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
      {/* Pane 1: candidate column */}
      <div className="flex flex-col gap-3 bg-[var(--bg-surface)] p-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-[var(--text-primary)]">Senior Backend (Go)</p>
          <p className="font-mono text-[13px] tabular-nums text-[var(--text-muted)]">17 hồ sơ</p>
        </div>
        <ul className="flex flex-col gap-1.5">
          {DEMO_CANDIDATES.map((candidate, index) => {
            const avatarTone = getCompanyMonogramTone(candidate.name);
            return (
              <li
                key={candidate.name}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-2.5 py-2",
                  index === 0
                    ? "border-[#bae6fd] bg-[var(--accent-sky-soft)]/60"
                    : "border-transparent"
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border font-mono text-[12px] font-semibold",
                    avatarTone.className
                  )}
                >
                  {candidate.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">
                    {candidate.name}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--text-muted)]">
                    {candidate.meta}
                  </span>
                </span>
                <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--accent-sky-text)]">
                  {candidate.fit}%
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Pane 2: CV preview + AI kit */}
      <div className="hidden flex-col gap-3 bg-[var(--bg-canvas)] p-4 md:flex">
        <div className="flex items-center justify-between gap-2 text-[13px]">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <FileText
              className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="truncate">CV_Tran_Minh_Khoa.pdf</span>
          </span>
          <span className="font-mono tabular-nums text-[var(--text-muted)]">1 / 2</span>
        </div>
        <div
          className="flex flex-1 flex-col gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
          aria-hidden="true"
        >
          <div className="h-2.5 w-2/5 rounded-full bg-[var(--text-primary)]/80" />
          <div className="h-2 w-3/5 rounded-full bg-[var(--border-strong)]" />
          <div className="mt-2 h-2 w-full rounded-full bg-[var(--bg-subtle)]" />
          <div className="h-2 w-11/12 rounded-full bg-[var(--bg-subtle)]" />
          <div className="h-2 w-4/5 rounded-full bg-[var(--bg-subtle)]" />
          <div className="mt-2 h-2 w-1/3 rounded-full bg-[var(--border-strong)]" />
          <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)]" />
          <div className="h-2 w-10/12 rounded-full bg-[var(--bg-subtle)]" />
        </div>
        <div className="rounded-lg border border-[#bae6fd] bg-[var(--accent-sky-soft)]/35 p-3">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-sky-text)]">
            <Sparkles
              className="h-4 w-4 text-[var(--accent-sky)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Tóm tắt AI đã ẩn thông tin cá nhân
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            6 năm Go, từng vận hành hệ thống thanh toán 50k RPS. Cần hỏi thêm về Kubernetes
            production.
          </p>
        </div>
      </div>

      {/* Pane 3: blind scorecard + realtime chat */}
      <div className="flex flex-col gap-4 bg-[var(--bg-surface)] p-4">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <EyeOff
              className="h-4 w-4 text-[var(--accent-coral)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Blind Scorecard
          </p>
          <ul className="mt-2.5 flex flex-col gap-2">
            {DEMO_SCORECARD.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[var(--text-secondary)]">{row.label}</span>
                <span className="flex gap-1" aria-label={`${row.score} trên 5 điểm`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        "h-2 w-2 rounded-full",
                        i < row.score ? "bg-[var(--accent-primary)]" : "bg-[var(--border-default)]"
                      )}
                    />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-1 flex-col gap-2 border-t border-[var(--border-default)] pt-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <MessagesSquare
              className="h-4 w-4 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Chat 1-1
          </p>
          <p className="max-w-[90%] self-start rounded-lg rounded-bl-sm bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[13px] text-[var(--text-secondary)]">
            Chào Khoa, bạn chọn giúp mình một khung giờ phỏng vấn nhé.
          </p>
          <p className="max-w-[90%] self-end rounded-lg rounded-br-sm bg-[var(--accent-primary-soft)] px-2.5 py-1.5 text-[13px] text-[var(--status-success-text)]">
            Em đã chọn 14:00 thứ Năm ạ.
          </p>
          <div className="mt-auto flex items-center justify-between rounded-lg border border-[var(--border-default)] px-2.5 py-1.5 text-[13px] text-[var(--text-muted)]">
            <span>Nhắn ứng viên…</span>
            <SendHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Tab 2: JD–CV fit + transparent SLA                                       */
/* ---------------------------------------------------------------------- */

const DEMO_MUST_HAVES = [
  { skill: "Go", value: 1, note: "Đạt" },
  { skill: "PostgreSQL", value: 0.9, note: "Đạt" },
  { skill: "gRPC", value: 0.85, note: "Đạt" },
  { skill: "Kubernetes", value: 0.55, note: "Một phần" },
] as const;

function FitPreview() {
  const companyTone = getCompanyMonogramTone("techviet-labs");
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <article className="flex flex-col gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-crisp)]">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border font-mono text-sm font-semibold",
              companyTone.className
            )}
          >
            TV
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold leading-snug text-[var(--text-primary)]">
              Senior Backend Engineer (Go)
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--text-muted)]">
              <span>TechViet Labs</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#bae6fd] bg-[var(--accent-sky-soft)] px-2 py-0.5 font-medium text-[var(--accent-sky-text)]">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Verified Domain
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <MapPin
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            TP. Hồ Chí Minh · Hybrid
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--accent-coral-text)]">
            <Clock
              className="h-4 w-4 text-[var(--accent-coral)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-mono font-medium tabular-nums">94% · ~18h</span>
            <span className="text-[var(--text-muted)]">phản hồi 90 ngày</span>
          </span>
        </div>
        <p className="font-mono text-xl font-semibold tabular-nums tracking-[-0.01em] text-[var(--accent-primary)]">
          45 – 65 triệu{" "}
          <span className="text-[13px] font-medium text-[var(--text-muted)]">Gross</span>
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {DEMO_MUST_HAVES.map((item) => {
            const tone = getSkillCategoryTone(item.skill);
            return (
              <li
                key={item.skill}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[13px] font-medium text-[var(--text-secondary)]"
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", tone.dotLight)} aria-hidden="true" />
                {item.skill}
              </li>
            );
          })}
        </ul>
      </article>

      <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Độ khớp JD–CV</p>
            <p className="text-[13px] text-[var(--text-muted)]">
              So từng kỹ năng bắt buộc với CV của bạn
            </p>
          </div>
          <p className="font-mono text-3xl font-semibold tabular-nums tracking-[-0.02em] text-[var(--accent-sky-text)]">
            88%
          </p>
        </div>
        <ul className="flex flex-col gap-3">
          {DEMO_MUST_HAVES.map((item) => (
            <li key={item.skill} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-[var(--text-primary)]">{item.skill}</span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1",
                    item.value >= 0.8
                      ? "text-[var(--accent-sky-text)]"
                      : "text-[var(--accent-coral-text)]"
                  )}
                >
                  {item.value >= 0.8 ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  ) : null}
                  {item.note}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                {/* scaleX meter: GPU transform, never animates width. */}
                <div
                  className={cn(
                    "vn-meter vn-meter-in h-full rounded-full",
                    item.value >= 0.8
                      ? "bg-gradient-to-r from-[var(--accent-sky)] to-[var(--accent-primary)]"
                      : "bg-[var(--accent-coral)]"
                  )}
                  style={{ "--vn-meter": item.value } as React.CSSProperties}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Tab 3: live Gross ↔ Net 2026 using the real tax engine                  */
/* ---------------------------------------------------------------------- */

const REGION_OPTIONS: ReadonlyArray<{ value: VnRegionCode; label: string }> = [
  { value: 1, label: "Vùng I" },
  { value: 2, label: "Vùng II" },
  { value: 3, label: "Vùng III" },
  { value: 4, label: "Vùng IV" },
];

const DEPENDENT_OPTIONS = [0, 1, 2, 3] as const;

function SegmentedRadio<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[13px] font-medium text-[var(--text-secondary)]">
        {legend}
      </legend>
      <div className="grid grid-flow-col gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1">
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={String(option.value)}
              className={cn(
                "relative flex h-8 cursor-pointer items-center justify-center rounded-md px-2 text-[13px] font-medium transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--accent-primary)]",
                checked
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_0_0_1px_rgba(9,9,11,0.04),0_1px_2px_rgba(9,9,11,0.08)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              <input
                type="radio"
                name={name}
                value={String(option.value)}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function SalaryPreview() {
  const sliderId = React.useId();
  const regionName = React.useId();
  const dependentsName = React.useId();

  const [grossMillions, setGrossMillions] = React.useState(35);
  const [region, setRegion] = React.useState<VnRegionCode>(1);
  const [dependents, setDependents] = React.useState<number>(0);

  // Real 2026 engine (5-bracket PIT, Decree 161 base salary, regional UI cap).
  const result = React.useMemo(
    () => grossToNet2026({ grossVnd: grossMillions * 1_000_000, region, dependents }),
    [grossMillions, region, dependents]
  );

  const total = Math.max(1, result.grossVnd);
  const segments = [
    {
      key: "net",
      label: "Thực nhận",
      value: result.netVnd,
      className: "bg-[var(--accent-primary)]",
    },
    {
      key: "ins",
      label: "Bảo hiểm",
      value: result.totalInsuranceVnd,
      className: "bg-[var(--accent-sky)]",
    },
    {
      key: "pit",
      label: "Thuế TNCN",
      value: result.pitVnd,
      className: "bg-[var(--accent-coral)]",
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <label
              htmlFor={sliderId}
              className="text-[13px] font-medium text-[var(--text-secondary)]"
            >
              Lương Gross mỗi tháng
            </label>
            <span className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
              {grossMillions} triệu
            </span>
          </div>
          <input
            id={sliderId}
            type="range"
            min={15}
            max={120}
            step={1}
            value={grossMillions}
            onChange={(event) => setGrossMillions(Number(event.target.value))}
            aria-valuetext={`${grossMillions} triệu đồng`}
            className="h-2 w-full cursor-pointer accent-[var(--accent-primary)]"
          />
          <div className="flex justify-between font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
            <span>15 triệu</span>
            <span>120 triệu</span>
          </div>
        </div>
        <SegmentedRadio
          legend="Vùng lương tối thiểu"
          name={regionName}
          options={REGION_OPTIONS}
          value={region}
          onChange={setRegion}
        />
        <SegmentedRadio
          legend="Người phụ thuộc"
          name={dependentsName}
          options={DEPENDENT_OPTIONS.map((count) => ({ value: count, label: String(count) }))}
          value={dependents}
          onChange={setDependents}
        />
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
        <div>
          <p className="text-[13px] font-medium text-[var(--text-secondary)]">
            Lương Net thực nhận
          </p>
          <p
            aria-live="polite"
            className="mt-1 font-mono text-[32px] font-semibold leading-tight tabular-nums tracking-[-0.02em] text-[var(--status-success-text)]"
          >
            {formatVnd(result.netVnd)}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]" aria-hidden="true">
            {segments.map((segment) =>
              segment.value > 0 ? (
                <div
                  key={segment.key}
                  className={cn("h-full rounded-full", segment.className)}
                  style={{ flexGrow: segment.value / total }}
                />
              ) : null
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--text-muted)]">
            {segments.map((segment) => (
              <span key={segment.key} className="inline-flex items-center gap-1.5">
                <span className={cn("h-2 w-2 rounded-full", segment.className)} aria-hidden="true" />
                <span>{segment.label}</span>
              </span>
            ))}
          </div>
        </div>

        <dl className="grid gap-2.5 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[var(--text-secondary)]">BHXH 8%</dt>
            <dd className="font-mono tabular-nums text-[var(--accent-sky-text)]">
              {formatVnd(result.socialInsuranceVnd)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[var(--text-secondary)]">BHYT 1,5% + BHTN 1%</dt>
            <dd className="font-mono tabular-nums text-[var(--accent-sky-text)]">
              {formatVnd(result.healthInsuranceVnd + result.unemploymentInsuranceVnd)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[var(--text-secondary)]">Giảm trừ gia cảnh</dt>
            <dd className="font-mono tabular-nums text-[var(--text-primary)]">
              {formatVnd(result.personalDeductionVnd + result.dependentDeductionVnd)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-default)] pt-2.5">
            <dt className="font-medium text-[var(--text-primary)]">Thuế TNCN</dt>
            <dd className="font-mono font-semibold tabular-nums text-[var(--accent-coral-text)]">
              {formatVnd(result.pitVnd)}
            </dd>
          </div>
        </dl>

        <Link
          href="/salary"
          className="mt-auto inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-[var(--accent-primary)] hover:underline"
        >
          Tính chi tiết theo biểu thuế 5 bậc 2026
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Stage shell: WAI-ARIA tabs with a spring-sliding pill                    */
/* ---------------------------------------------------------------------- */

export function HeroProductStage() {
  const baseId = React.useId();
  const [activeIndex, setActiveIndex] = React.useState(0);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const activeTab = STAGE_TABS[activeIndex]!;

  function focusTab(index: number) {
    const next = (index + STAGE_TABS.length) % STAGE_TABS.length;
    setActiveIndex(next);
    tabRefs.current[next]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const keyMap: Record<string, number> = {
      ArrowRight: activeIndex + 1,
      ArrowLeft: activeIndex - 1,
      Home: 0,
      End: STAGE_TABS.length - 1,
    };
    const target = keyMap[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    focusTab(target);
  }

  const pillStyle = { "--vn-tab-index": activeIndex } as React.CSSProperties;

  return (
    <section
      aria-labelledby={`${baseId}-title`}
      className="rounded-2xl border border-[#e2e8f0] bg-white/95 p-2 shadow-[0_28px_70px_-34px_rgba(15,23,42,0.18),0_0_0_1px_rgba(15,23,42,0.03)] backdrop-blur-sm sm:p-3"
    >
      <div className="flex flex-col gap-3 px-2 pb-3 pt-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className="shrink-0 whitespace-nowrap rounded-full border border-[#bae6fd] bg-[var(--accent-sky-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent-sky-text)]">
            {t("home.stageLabel")}
          </span>
          <h2 id={`${baseId}-title`} className="text-sm font-medium text-[var(--text-secondary)]">
            {t("home.stageTitle")}
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Chọn màn hình sản phẩm"
          className="relative grid w-full grid-cols-3 rounded-xl border border-[#e2e8f0] bg-[#f1f5f9] p-1 sm:w-auto sm:min-w-[480px]"
        >
          {/* Sliding pill: translateX(index * 100%) with --ease-spring. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)]"
          >
            <span
              className="vn-tab-pill block h-full w-full rounded-lg border border-[#e2e8f0]/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.09)]"
              style={pillStyle}
            />
          </span>
          {STAGE_TABS.map((tab, index) => {
            const selected = index === activeIndex;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveIndex(index)}
                onKeyDown={handleKeyDown}
                className={cn(
                  "relative z-10 inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-colors duration-150",
                  selected
                    ? "font-semibold text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                <Icon
                  className={cn(
                    "hidden h-4 w-4 shrink-0 sm:block",
                    selected ? tab.activeIconClass : undefined
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
                <span className="hidden truncate sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${activeTab.id}`}
        tabIndex={0}
        className="rounded-xl border border-[var(--border-default)]/70 bg-[var(--bg-canvas)] p-2 text-[var(--text-primary)] sm:p-3"
      >
        <div key={activeTab.id} className="vn-panel-in">
          {activeTab.id === "ats" ? <AtsPreview /> : null}
          {activeTab.id === "fit" ? <FitPreview /> : null}
          {activeTab.id === "salary" ? <SalaryPreview /> : null}
        </div>
      </div>
    </section>
  );
}
