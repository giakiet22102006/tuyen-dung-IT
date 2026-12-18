"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  Building2,
  Calculator,
  CalendarClock,
  Info,
  MapPin,
  Minus,
  Plus,
  ReceiptText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  grossToNet2026,
  netToGross2026,
  type PitBracketBreakdown,
  type SalaryBreakdown2026,
} from "@/features/salary/calculator-2026";
import { DEFAULT_USD_TO_VND_RATE } from "@/lib/constants";
import { t } from "@/lib/i18n";
import type { VnRegionCode } from "@/lib/locations";
import { cn } from "@/lib/utils";

type CalculatorMode = "gross_to_net" | "net_to_gross";
type CurrencyCode = "VND" | "USD";
type PolicyPeriod = "h2_decree_161" | "h1_2026";

const EFFECTIVE_DATE_BY_PERIOD: Readonly<Record<PolicyPeriod, Date>> = {
  h2_decree_161: new Date("2026-07-01T00:00:00+07:00"),
  h1_2026: new Date("2026-06-30T00:00:00+07:00"),
};

const VND_PRESETS = [
  { label: "20tr", value: 20_000_000 },
  { label: "35tr", value: 35_000_000 },
  { label: "50tr", value: 50_000_000 },
  { label: "70tr", value: 70_000_000 },
  { label: "100tr", value: 100_000_000 },
] as const;

const USD_PRESETS = [
  { label: "$1,000", value: 1_000 },
  { label: "$1,500", value: 1_500 },
  { label: "$2,000", value: 2_000 },
  { label: "$3,000", value: 3_000 },
  { label: "$4,000", value: 4_000 },
] as const;

const REGION_OPTIONS: ReadonlyArray<{
  code: VnRegionCode;
  label: string;
  minWageShort: string;
  examples: string;
}> = [
  { code: 1, label: "Vùng I", minWageShort: "5,31tr", examples: "TP.HCM, Hà Nội, Hải Phòng" },
  { code: 2, label: "Vùng II", minWageShort: "4,73tr", examples: "Đà Nẵng, Cần Thơ, Bắc Ninh" },
  { code: 3, label: "Vùng III", minWageShort: "4,14tr", examples: "Thành phố trực thuộc tỉnh" },
  { code: 4, label: "Vùng IV", minWageShort: "3,70tr", examples: "Các địa bàn còn lại" },
];

const MAX_DEPENDENTS = 10;
const DEFAULT_AMOUNT_VND = 50_000_000;

const VND_FORMATTER = new Intl.NumberFormat("vi-VN");
const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatVnd(amount: number): string {
  return `${VND_FORMATTER.format(Math.round(amount))}\u00A0₫`;
}

function formatUsdFromVnd(vndAmount: number, rate: number): string {
  if (rate <= 0) {
    return "$0";
  }
  return `$${USD_FORMATTER.format(Math.round(vndAmount / rate))}`;
}

function parseNumericInput(raw: string): number {
  const digitsOnly = raw.replace(/[^\d]/g, "");
  if (!digitsOnly) {
    return 0;
  }
  const parsed = Number.parseInt(digitsOnly, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatBracketRange(bracket: PitBracketBreakdown): string {
  const fromMil = Math.round(bracket.fromVnd / 1_000_000);
  if (bracket.toVnd === null) {
    return `Trên ${fromMil} triệu`;
  }
  const toMil = Math.round(bracket.toVnd / 1_000_000);
  if (fromMil === 0) {
    return `Đến ${toMil} triệu`;
  }
  return `Trên ${fromMil} – ${toMil} triệu`;
}

export interface SalaryCalculatorClientProps {
  initialAmountVnd?: number;
}

export function SalaryCalculatorClient({
  initialAmountVnd = DEFAULT_AMOUNT_VND,
}: SalaryCalculatorClientProps) {
  const [mode, setMode] = React.useState<CalculatorMode>("gross_to_net");
  const [currency, setCurrency] = React.useState<CurrencyCode>("VND");
  const [amount, setAmount] = React.useState<number>(initialAmountVnd);
  const [exchangeRate, setExchangeRate] = React.useState<number>(DEFAULT_USD_TO_VND_RATE);
  const [period, setPeriod] = React.useState<PolicyPeriod>("h2_decree_161");
  const [region, setRegion] = React.useState<VnRegionCode>(1);
  const [dependents, setDependents] = React.useState<number>(0);

  const safeRate = exchangeRate > 0 ? exchangeRate : DEFAULT_USD_TO_VND_RATE;
  const effectiveDate = EFFECTIVE_DATE_BY_PERIOD[period];

  const amountVnd = React.useMemo(() => {
    if (currency === "USD") {
      return Math.round(amount * safeRate);
    }
    return amount;
  }, [amount, currency, safeRate]);

  const breakdown: SalaryBreakdown2026 = React.useMemo(() => {
    if (mode === "net_to_gross") {
      return netToGross2026({
        netVnd: amountVnd,
        dependents,
        region,
        effectiveDate,
      });
    }
    return grossToNet2026({
      grossVnd: amountVnd,
      dependents,
      region,
      effectiveDate,
    });
  }, [mode, amountVnd, dependents, region, effectiveDate]);

  const uiCap = breakdown.policy.regionalMinWages[region] * 20;
  const isSiHiCapped = breakdown.grossVnd > breakdown.policy.siHiCap;
  const isUiCapped = breakdown.grossVnd > uiCap;

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    if (nextCurrency === currency) {
      return;
    }
    if (nextCurrency === "USD") {
      setAmount(Math.max(0, Math.round(amount / safeRate)));
    } else {
      setAmount(Math.max(0, Math.round(amount * safeRate)));
    }
    setCurrency(nextCurrency);
  };

  const handleAmountChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setAmount(parseNumericInput(event.target.value));
  };

  const handleExchangeRateChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parseNumericInput(event.target.value);
    setExchangeRate(parsed > 0 ? parsed : 0);
  };

  const decrementDependents = () => {
    setDependents((prev) => Math.max(0, prev - 1));
  };

  const incrementDependents = () => {
    setDependents((prev) => Math.min(MAX_DEPENDENTS, prev + 1));
  };

  const primaryLabel =
    mode === "gross_to_net"
      ? t("salaryPage.resultNetLabel")
      : t("salaryPage.resultGrossLabel");
  const primaryValueVnd = mode === "gross_to_net" ? breakdown.netVnd : breakdown.grossVnd;
  const secondaryLabel =
    mode === "gross_to_net"
      ? t("salaryPage.resultGrossLabel")
      : t("salaryPage.resultNetLabel");
  const secondaryValueVnd = mode === "gross_to_net" ? breakdown.grossVnd : breakdown.netVnd;

  const presets = currency === "VND" ? VND_PRESETS : USD_PRESETS;
  const totalGrossForBar = Math.max(1, breakdown.grossVnd);
  const ratioSegments = [
    {
      key: "net",
      label: "Lương Net",
      value: breakdown.netVnd,
      pct: Math.round((breakdown.netVnd / totalGrossForBar) * 1000) / 10,
      barClass: "bg-[var(--accent-primary)]",
      textClass: "text-[var(--status-success-text)]",
    },
    {
      key: "insurance",
      label: "BHXH / BHYT / BHTN",
      value: breakdown.totalInsuranceVnd,
      pct: Math.round((breakdown.totalInsuranceVnd / totalGrossForBar) * 1000) / 10,
      barClass: "bg-[var(--accent-sky)]",
      textClass: "text-[var(--accent-sky-text)]",
    },
    {
      key: "pit",
      label: "Thuế TNCN",
      value: breakdown.pitVnd,
      pct: Math.round((breakdown.pitVnd / totalGrossForBar) * 1000) / 10,
      barClass: "bg-[var(--accent-coral)]",
      textClass: "text-[var(--accent-coral-text)]",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Panel */}
        <Card className="shadow-[var(--shadow-crisp)] lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                <Calculator className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <CardTitle>Thông số tính lương</CardTitle>
            </div>
            <CardDescription>
              Cập nhật tức thì theo từng thay đổi mức lương, hiệu lực NĐ 161/2026, vùng lương và người phụ thuộc.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Mode Toggle */}
            <div className="space-y-2">
              <Label>Chiều quy đổi</Label>
              <div
                role="group"
                aria-label="Chiều quy đổi lương"
                className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1"
              >
                <button
                  type="button"
                  aria-pressed={mode === "gross_to_net"}
                  onClick={() => setMode("gross_to_net")}
                  className={cn(
                    "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm font-semibold transition-colors duration-150",
                    mode === "gross_to_net"
                      ? "bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("salaryPage.modeGrossToNet")}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "net_to_gross"}
                  onClick={() => setMode("net_to_gross")}
                  className={cn(
                    "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm font-semibold transition-colors duration-150",
                    mode === "net_to_gross"
                      ? "bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("salaryPage.modeNetToGross")}</span>
                </button>
              </div>
            </div>

            {/* Amount + Currency */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="salary-amount-input">
                  {t("salaryPage.amountLabel")} ({mode === "gross_to_net" ? "Gross" : "Net"})
                </Label>
                <div
                  role="group"
                  aria-label={t("salaryPage.currencyLabel")}
                  className="inline-flex rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
                >
                  {(["VND", "USD"] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={currency === code}
                      onClick={() => handleCurrencyChange(code)}
                      className={cn(
                        "cursor-pointer rounded px-2.5 py-1 text-xs font-semibold transition-colors duration-150",
                        currency === code
                          ? "bg-[var(--bg-surface)] text-[var(--accent-primary)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <Input
                  id="salary-amount-input"
                  inputMode="numeric"
                  value={amount > 0 ? VND_FORMATTER.format(amount) : ""}
                  onChange={handleAmountChange}
                  placeholder={currency === "VND" ? "50.000.000" : "2.000"}
                  className="pr-14 text-base font-semibold tabular-nums"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-[var(--text-muted)]">
                  {currency}
                </span>
              </div>

              {/* Preset Pills */}
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {t("salaryPage.quickPresetsLabel")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => {
                    const active = amount === preset.value;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setAmount(preset.value)}
                        className={cn(
                          "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium tabular-nums transition-colors duration-150",
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                            : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Exchange Rate when USD */}
            {currency === "USD" ? (
              <div className="space-y-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 p-3">
                <Label htmlFor="salary-exchange-rate">
                  {t("salaryPage.exchangeRateLabel")}
                </Label>
                <div className="relative">
                  <Input
                    id="salary-exchange-rate"
                    inputMode="numeric"
                    value={exchangeRate > 0 ? VND_FORMATTER.format(exchangeRate) : ""}
                    onChange={handleExchangeRateChange}
                    className="pr-14 text-sm tabular-nums"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-[var(--text-muted)]">
                    VND
                  </span>
                </div>
                <p className="text-xs tabular-nums text-[var(--text-muted)]">
                  Quy đổi: {formatVnd(amountVnd)}
                </p>
              </div>
            ) : null}

            {/* Policy Effective Period Toggle (Decree 161/2026) */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                <Label>{t("salaryPage.effectivePeriodLabel")}</Label>
              </div>
              <div role="group" aria-label={t("salaryPage.effectivePeriodLabel")} className="space-y-2">
                <button
                  type="button"
                  aria-pressed={period === "h2_decree_161"}
                  onClick={() => setPeriod("h2_decree_161")}
                  className={cn(
                    "flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors duration-150",
                    period === "h2_decree_161"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/70"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  )}
                >
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("salaryPage.periodH2")}
                  </span>
                  <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                    Lương cơ sở 2.530.000 ₫ · Trần BHXH/BHYT 50.600.000 ₫
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={period === "h1_2026"}
                  onClick={() => setPeriod("h1_2026")}
                  className={cn(
                    "flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors duration-150",
                    period === "h1_2026"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/70"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  )}
                >
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("salaryPage.periodH1")}
                  </span>
                  <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                    Lương cơ sở 2.340.000 ₫ · Trần BHXH/BHYT 46.800.000 ₫
                  </span>
                </button>
              </div>
            </div>

            {/* Region I-IV Selector */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                <Label>{t("salaryPage.regionLabel")}</Label>
              </div>
              <div role="group" aria-label={t("salaryPage.regionLabel")} className="grid grid-cols-2 gap-2">
                {REGION_OPTIONS.map((option) => {
                  const active = region === option.code;
                  return (
                    <button
                      key={option.code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRegion(option.code)}
                      className={cn(
                        "flex cursor-pointer flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors duration-150",
                        active
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/70"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {option.label}
                        </span>
                        <span className="text-xs font-medium tabular-nums text-[var(--accent-primary)]">
                          {option.minWageShort}
                        </span>
                      </div>
                      <span className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
                        {option.examples}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dependents Stepper */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                <Label>{t("salaryPage.dependentsLabel")}</Label>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2">
                <div>
                  <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                    <span data-testid="dependents-count">{dependents}</span> người phụ thuộc
                  </p>
                  <p className="text-xs tabular-nums text-[var(--text-muted)]">
                    Giảm trừ: {formatVnd(breakdown.dependentDeductionVnd)} · Bản thân 15,5tr
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={decrementDependents}
                    disabled={dependents <= 0}
                    aria-label="Giảm số người phụ thuộc"
                    className="h-9 w-9"
                  >
                    <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={incrementDependents}
                    disabled={dependents >= MAX_DEPENDENTS}
                    aria-label="Tăng số người phụ thuộc"
                    className="h-9 w-9"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Results & Breakdown Panel */}
        <div className="space-y-6 lg:col-span-7" aria-live="polite" aria-atomic="false">
          {/* Primary Result Banner (Emerald Highlight + Tri-Tone Breakdown Bar) */}
          <Card className="border-[var(--accent-primary)]/25 bg-gradient-to-br from-[var(--accent-primary-soft)]/75 via-[var(--bg-surface)] to-[var(--accent-sky-soft)]/25 shadow-[var(--shadow-crisp)]">
            <CardContent className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <Badge variant="sky" className="mb-2">
                    <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {breakdown.policy.policyCode === "vn_2026_h2_decree_161"
                        ? "Hiệu lực từ 01/07/2026 · NĐ 161/2026"
                        : "Hiệu lực 01/01 – 30/06/2026"}
                    </span>
                  </Badge>
                  <p className="text-sm font-medium text-[var(--status-success-text)]">
                    {primaryLabel}
                  </p>
                  <p
                    data-testid="primary-salary-output"
                    className="mt-1 font-display text-3xl font-bold tracking-[-0.01em] tabular-nums text-[var(--accent-primary)] sm:text-4xl"
                  >
                    {formatVnd(primaryValueVnd)}
                  </p>
                  {currency === "USD" ? (
                    <p className="mt-1 text-sm font-medium tabular-nums text-[var(--status-success-text)]/80">
                      Tương đương {formatUsdFromVnd(primaryValueVnd, safeRate)} / tháng
                    </p>
                  ) : null}
                </div>

                <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-right shadow-[var(--shadow-crisp)]">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Trần đóng BHXH / BHYT đang áp dụng
                  </p>
                  <p
                    data-testid="active-sihi-cap"
                    className="mt-0.5 text-base font-bold tabular-nums text-[var(--accent-sky-text)]"
                  >
                    {formatVnd(breakdown.policy.siHiCap)}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-[var(--text-muted)]">
                    20 × {formatVnd(breakdown.policy.baseSalary)}
                  </p>
                </div>
              </div>

              {/* Realtime Horizontal Breakdown Ratio Bar (Emerald · Sky · Coral) */}
              <div className="mt-5 space-y-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
                <div
                  className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]"
                  role="img"
                  aria-label={`Tỷ trọng lương Gross: Net ${ratioSegments[0]!.pct}%, Bảo hiểm ${ratioSegments[1]!.pct}%, Thuế TNCN ${ratioSegments[2]!.pct}%`}
                >
                  {ratioSegments.map((segment) =>
                    segment.value > 0 ? (
                      <div
                        key={segment.key}
                        className={cn("h-full rounded-full", segment.barClass)}
                        style={{ flexGrow: segment.value / totalGrossForBar }}
                      />
                    ) : null
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                  {ratioSegments.map((segment) => (
                    <span key={segment.key} className="inline-flex items-center gap-1.5">
                      <span className={cn("h-2 w-2 rounded-full", segment.barClass)} aria-hidden="true" />
                      <span className="text-[var(--text-secondary)]">{segment.label}</span>
                      <span className={cn("font-semibold tabular-nums", segment.textClass)}>
                        {segment.pct}%
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {/* 3 Companion KPI Tiles */}
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">{secondaryLabel}</p>
                  <p
                    data-testid="secondary-salary-output"
                    className="mt-1 text-base font-semibold tabular-nums text-[var(--text-primary)]"
                  >
                    {formatVnd(secondaryValueVnd)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#bae6fd]/80 bg-[var(--bg-surface)] p-3.5">
                  <p className="text-xs font-medium text-[var(--accent-sky-text)]">
                    {t("salaryPage.resultInsuranceLabel")}
                  </p>
                  <p
                    data-testid="total-insurance-output"
                    className="mt-1 text-base font-semibold tabular-nums text-[var(--accent-sky-text)]"
                  >
                    -{formatVnd(breakdown.totalInsuranceVnd)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#fed7aa]/80 bg-[var(--bg-surface)] p-3.5">
                  <p className="text-xs font-medium text-[var(--accent-coral-text)]">
                    {t("salaryPage.resultTaxLabel")}
                  </p>
                  <p
                    data-testid="total-pit-output"
                    className="mt-1 text-base font-semibold tabular-nums text-[var(--accent-coral-text)]"
                  >
                    -{formatVnd(breakdown.pitVnd)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Detailed Deduction Table */}
          <Card className="shadow-[var(--shadow-crisp)]">
            <CardHeader>
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                <CardTitle>{t("salaryPage.breakdownTitle")}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div
                role="region"
                aria-label={t("salaryPage.breakdownTitle")}
                tabIndex={0}
                className="overflow-x-auto"
              >
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs font-medium text-[var(--text-muted)]">
                      <th className="rounded-tl-lg px-3 py-2.5">Khoản mục</th>
                      <th className="whitespace-nowrap rounded-tr-lg px-3 py-2.5 text-right">
                        Số tiền (VND)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    <tr>
                      <td className="px-3 py-2.5 font-semibold text-[var(--text-primary)]">
                        {t("salaryPage.resultGrossLabel")}
                      </td>
                      <td
                        data-testid="breakdown-gross"
                        className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--text-primary)]"
                      >
                        {formatVnd(breakdown.grossVnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        <span>{t("salaryPage.bhxhEmployee")}</span>
                        {isSiHiCapped ? (
                          <span className="ml-2 inline-block text-xs text-[var(--text-muted)]">
                            (trần {formatVnd(breakdown.policy.siHiCap)})
                          </span>
                        ) : null}
                      </td>
                      <td
                        data-testid="breakdown-bhxh"
                        className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--accent-sky-text)]"
                      >
                        -{formatVnd(breakdown.socialInsuranceVnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        {t("salaryPage.bhytEmployee")}
                      </td>
                      <td
                        data-testid="breakdown-bhyt"
                        className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--accent-sky-text)]"
                      >
                        -{formatVnd(breakdown.healthInsuranceVnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        <span>{t("salaryPage.bhtnEmployee")}</span>
                        {isUiCapped ? (
                          <span className="ml-2 inline-block text-xs text-[var(--text-muted)]">
                            (trần Vùng {region}: {formatVnd(uiCap)})
                          </span>
                        ) : null}
                      </td>
                      <td
                        data-testid="breakdown-bhtn"
                        className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--accent-sky-text)]"
                      >
                        -{formatVnd(breakdown.unemploymentInsuranceVnd)}
                      </td>
                    </tr>
                    <tr className="bg-[var(--bg-subtle)]/50">
                      <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">
                        {t("salaryPage.incomeBeforeTax")}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[var(--text-primary)]">
                        {formatVnd(breakdown.incomeBeforeTaxVnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        {t("salaryPage.personalDeduction")}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                        -{formatVnd(breakdown.personalDeductionVnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        {t("salaryPage.dependentDeduction")} ({dependents} người)
                      </td>
                      <td
                        data-testid="breakdown-dependent-deduction"
                        className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)]"
                      >
                        -{formatVnd(breakdown.dependentDeductionVnd)}
                      </td>
                    </tr>
                    <tr className="bg-[var(--bg-subtle)]/50">
                      <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">
                        {t("salaryPage.taxableIncome")}
                      </td>
                      <td
                        data-testid="breakdown-taxable-income"
                        className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[var(--text-primary)]"
                      >
                        {formatVnd(breakdown.taxableIncomeVnd)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                        {t("salaryPage.resultTaxLabel")}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[var(--accent-coral-text)]">
                        -{formatVnd(breakdown.pitVnd)}
                      </td>
                    </tr>
                    <tr className="bg-[var(--status-success-soft)]/70">
                      <td className="px-3 py-3 font-bold text-[var(--status-success-text)]">
                        {t("salaryPage.resultNetLabel")}
                      </td>
                      <td
                        data-testid="breakdown-net"
                        className="whitespace-nowrap px-3 py-3 text-right text-base font-bold tabular-nums text-[var(--status-success-text)]"
                      >
                        {formatVnd(breakdown.netVnd)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* 5-Bracket Progressive PIT Table (Law 109/2025/QH15) */}
          <Card className="shadow-[var(--shadow-crisp)]">
            <CardHeader>
              <CardTitle>{t("salaryPage.taxBracketsTitle")}</CardTitle>
              <CardDescription>
                Biểu thuế lũy tiến từng phần mới theo Luật 109/2025/QH15 &amp; NQ 110/2025/UBTVQH15.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {/* Mobile stacked cards (< sm) */}
              <div className="space-y-2.5 sm:hidden" data-testid="pit-brackets-mobile">
                {breakdown.pitBreakdown.map((bracket, index) => {
                  const isActive = bracket.taxableAmountVnd > 0;
                  return (
                    <div
                      key={bracket.fromVnd}
                      className={cn(
                        "rounded-lg border p-3 text-sm",
                        isActive
                          ? "border-[#fed7aa] bg-[var(--accent-coral-soft)]/45"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          Bậc {index + 1}: {formatBracketRange(bracket)}
                        </span>
                        <Badge
                          variant={isActive ? "coral" : "secondary"}
                          className="shrink-0 tabular-nums"
                        >
                          {Math.round(bracket.rate * 100)}%
                        </Badge>
                      </div>
                      <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--border-default)]/70 pt-2 text-xs">
                        <div>
                          <dt className="text-[var(--text-muted)]">
                            {t("salaryPage.bracketHeaderTaxable")}
                          </dt>
                          <dd className="mt-0.5 whitespace-nowrap font-medium tabular-nums text-[var(--text-secondary)]">
                            {formatVnd(bracket.taxableAmountVnd)}
                          </dd>
                        </div>
                        <div className="text-right">
                          <dt className="text-[var(--text-muted)]">
                            {t("salaryPage.bracketHeaderAmount")}
                          </dt>
                          <dd
                            className={cn(
                              "mt-0.5 whitespace-nowrap tabular-nums",
                              isActive
                                ? "font-semibold text-[var(--accent-coral-text)]"
                                : "text-[var(--text-muted)]"
                            )}
                          >
                            {formatVnd(bracket.taxAmountVnd)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table (>= sm) */}
              <div
                role="region"
                aria-label={t("salaryPage.taxBracketsTitle")}
                tabIndex={0}
                className="hidden overflow-x-auto sm:block"
              >
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-left text-xs font-medium text-[var(--text-muted)]">
                      <th className="rounded-tl-lg px-3 py-2.5">{t("salaryPage.bracketHeaderRange")}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right">
                        {t("salaryPage.bracketHeaderRate")}
                      </th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right">
                        {t("salaryPage.bracketHeaderTaxable")}
                      </th>
                      <th className="whitespace-nowrap rounded-tr-lg px-3 py-2.5 text-right">
                        {t("salaryPage.bracketHeaderAmount")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {breakdown.pitBreakdown.map((bracket, index) => {
                      const isActive = bracket.taxableAmountVnd > 0;
                      return (
                        <tr
                          key={bracket.fromVnd}
                          className={cn(isActive ? "bg-[var(--accent-coral-soft)]/55" : "")}
                        >
                          <td className="px-3 py-2.5 text-[var(--text-primary)]">
                            <span className="font-medium">Bậc {index + 1}:</span>{" "}
                            <span className="text-[var(--text-secondary)]">
                              {formatBracketRange(bracket)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                            {Math.round(bracket.rate * 100)}%
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                            {formatVnd(bracket.taxableAmountVnd)}
                          </td>
                          <td
                            className={cn(
                              "whitespace-nowrap px-3 py-2.5 text-right tabular-nums",
                              isActive
                                ? "font-semibold text-[var(--accent-coral-text)]"
                                : "text-[var(--text-muted)]"
                            )}
                          >
                            {formatVnd(bracket.taxAmountVnd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Employer Total Cost Card */}
          <Card className="shadow-[var(--shadow-crisp)]">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[var(--accent-sky)]" strokeWidth={1.75} aria-hidden="true" />
                <CardTitle>{t("salaryPage.employerCostTitle")}</CardTitle>
              </div>
              <CardDescription>
                Bao gồm lương Gross và các khoản bảo hiểm bắt buộc phía doanh nghiệp đóng (21,5%).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Mobile stacked summary (< sm) */}
              <div className="space-y-2 sm:hidden" data-testid="employer-cost-mobile">
                {[
                  {
                    label: t("salaryPage.resultGrossLabel"),
                    amount: breakdown.grossVnd,
                    emphasis: true,
                  },
                  {
                    label: t("salaryPage.employerBhxh"),
                    amount: breakdown.employerSocialInsuranceVnd,
                    emphasis: false,
                  },
                  {
                    label: t("salaryPage.employerBhyt"),
                    amount: breakdown.employerHealthInsuranceVnd,
                    emphasis: false,
                  },
                  {
                    label: t("salaryPage.employerBhtn"),
                    amount: breakdown.employerUnemploymentInsuranceVnd,
                    emphasis: false,
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col gap-0.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm"
                  >
                    <span className="text-xs text-[var(--text-muted)]">{row.label}</span>
                    <span
                      className={cn(
                        "whitespace-nowrap tabular-nums",
                        row.emphasis
                          ? "font-semibold text-[var(--text-primary)]"
                          : "font-medium text-[var(--text-secondary)]"
                      )}
                    >
                      {formatVnd(row.amount)}
                    </span>
                  </div>
                ))}
                <div className="flex flex-col gap-0.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-3 text-sm">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {t("salaryPage.employerTotalCost")}
                  </span>
                  <span className="whitespace-nowrap text-base font-bold tabular-nums text-[var(--text-primary)]">
                    {formatVnd(breakdown.employerTotalCostVnd)}
                  </span>
                </div>
              </div>

              {/* Desktop table list (>= sm) */}
              <div className="hidden divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] sm:block">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="text-[var(--text-secondary)]">{t("salaryPage.resultGrossLabel")}</span>
                  <span className="whitespace-nowrap font-medium tabular-nums text-[var(--text-primary)]">
                    {formatVnd(breakdown.grossVnd)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="text-[var(--text-secondary)]">{t("salaryPage.employerBhxh")}</span>
                  <span className="whitespace-nowrap tabular-nums text-[var(--text-secondary)]">
                    {formatVnd(breakdown.employerSocialInsuranceVnd)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="text-[var(--text-secondary)]">{t("salaryPage.employerBhyt")}</span>
                  <span className="whitespace-nowrap tabular-nums text-[var(--text-secondary)]">
                    {formatVnd(breakdown.employerHealthInsuranceVnd)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="text-[var(--text-secondary)]">{t("salaryPage.employerBhtn")}</span>
                  <span className="whitespace-nowrap tabular-nums text-[var(--text-secondary)]">
                    {formatVnd(breakdown.employerUnemploymentInsuranceVnd)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 bg-[var(--bg-subtle)] px-3.5 py-3 text-sm">
                  <span className="font-bold text-[var(--text-primary)]">
                    {t("salaryPage.employerTotalCost")}
                  </span>
                  <span
                    data-testid="employer-total-cost"
                    className="whitespace-nowrap text-base font-bold tabular-nums text-[var(--text-primary)]"
                  >
                    {formatVnd(breakdown.employerTotalCostVnd)}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3 text-xs leading-relaxed text-[var(--text-muted)]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                <p>
                  Kết quả tham khảo dựa trên giả định đóng bảo hiểm toàn phần trên lương chính thức
                  (có áp dụng mức trần 20 lần lương cơ sở cho BHXH/BHYT và 20 lần lương tối thiểu vùng cho BHTN).
                  Không bao gồm các khoản phụ cấp miễn thuế đặc thù của từng doanh nghiệp.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
