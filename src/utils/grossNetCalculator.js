// src/utils/grossNetCalculator.js
// Pure Vietnam Gross <-> Net salary calculator (2024-2026 BHXH/BHYT/BHTN & 7-tier PIT rules)
const { USD_TO_VND_RATE } = require("../config/constants");

const BASE_SALARY = 2_340_000;
const SOCIAL_INSURANCE_CAP = 20 * BASE_SALARY; // 46,800,000 VND
const PERSONAL_DEDUCTION = 11_000_000;
const DEPENDENT_DEDUCTION = 4_400_000;

const REGION_MIN_WAGES = Object.freeze({
  1: 4_960_000,
  2: 4_410_000,
  3: 3_860_000,
  4: 3_450_000,
});

const EMPLOYEE_RATES = Object.freeze({
  bhxh: 0.08,
  bhyt: 0.015,
  bhtn: 0.01,
});

const EMPLOYER_RATES = Object.freeze({
  bhxh: 0.175,
  bhyt: 0.03,
  bhtn: 0.01,
});

const PIT_TIERS = Object.freeze([
  { level: 1, min: 0, max: 5_000_000, rate: 0.05, label: "Đến 5 triệu" },
  { level: 2, min: 5_000_000, max: 10_000_000, rate: 0.1, label: "Trên 5 - 10 triệu" },
  { level: 3, min: 10_000_000, max: 18_000_000, rate: 0.15, label: "Trên 10 - 18 triệu" },
  { level: 4, min: 18_000_000, max: 32_000_000, rate: 0.2, label: "Trên 18 - 32 triệu" },
  { level: 5, min: 32_000_000, max: 52_000_000, rate: 0.25, label: "Trên 32 - 52 triệu" },
  { level: 6, min: 52_000_000, max: 80_000_000, rate: 0.3, label: "Trên 52 - 80 triệu" },
  { level: 7, min: 80_000_000, max: Infinity, rate: 0.35, label: "Trên 80 triệu" },
]);

function normalizeOptions(options = {}) {
  const rawRegion = Number(options.region);
  const region = REGION_MIN_WAGES[rawRegion] ? rawRegion : 1;
  const rawDeps = Number(options.dependents);
  const dependents = Number.isFinite(rawDeps) && rawDeps > 0 ? Math.min(Math.floor(rawDeps), 20) : 0;
  const rawCurrency = String(options.currency || "VND").toUpperCase();
  const currency = rawCurrency === "USD" ? "USD" : "VND";
  const rawIns = Number(options.insuranceSalary);
  const insuranceSalary = Number.isFinite(rawIns) && rawIns > 0 ? rawIns : null;
  return { region, dependents, currency, insuranceSalary };
}

function toVnd(amount, currency) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return currency === "USD" ? Math.round(num * USD_TO_VND_RATE) : Math.round(num);
}

function computeProgressivePit(taxableIncome) {
  let pit = 0;
  const pitBrackets = [];

  for (const tier of PIT_TIERS) {
    const upper = tier.max === Infinity ? taxableIncome : Math.min(taxableIncome, tier.max);
    const taxedAmount = Math.max(0, upper - tier.min);
    const tax = taxedAmount * tier.rate;
    pit += tax;
    pitBrackets.push({
      level: tier.level,
      label: tier.label,
      rate: tier.rate,
      ratePercent: Math.round(tier.rate * 100),
      taxableAmount: Math.round(taxedAmount),
      tax: Math.round(tax),
    });
  }

  return { pit: Math.round(pit), pitBrackets };
}

function computeEmployerCost(grossVnd, socialBase, bhtnBase) {
  const bhxh = Math.round(socialBase * EMPLOYER_RATES.bhxh);
  const bhyt = Math.round(socialBase * EMPLOYER_RATES.bhyt);
  const bhtn = Math.round(bhtnBase * EMPLOYER_RATES.bhtn);
  const totalInsurance = bhxh + bhyt + bhtn;
  return {
    grossVnd,
    bhxh,
    bhyt,
    bhtn,
    totalInsurance,
    totalCost: grossVnd + totalInsurance,
  };
}

function calculateFromGrossVnd(grossVnd, opts) {
  const safeGross = Math.max(0, grossVnd);
  const insBase = opts.insuranceSalary !== null ? opts.insuranceSalary : safeGross;
  const socialBase = Math.min(insBase, SOCIAL_INSURANCE_CAP);
  const bhtnCap = 20 * REGION_MIN_WAGES[opts.region];
  const bhtnBase = Math.min(insBase, bhtnCap);

  const bhxh = Math.round(socialBase * EMPLOYEE_RATES.bhxh);
  const bhyt = Math.round(socialBase * EMPLOYEE_RATES.bhyt);
  const bhtn = Math.round(bhtnBase * EMPLOYEE_RATES.bhtn);
  const totalInsurance = bhxh + bhyt + bhtn;

  const incomeBeforeTax = Math.max(0, safeGross - totalInsurance);
  const personalDeduction = PERSONAL_DEDUCTION;
  const dependentDeduction = opts.dependents * DEPENDENT_DEDUCTION;
  const taxableIncome = Math.max(0, incomeBeforeTax - personalDeduction - dependentDeduction);

  const { pit, pitBrackets } = computeProgressivePit(taxableIncome);
  const netVnd = Math.max(0, Math.round(incomeBeforeTax - pit));

  return {
    grossVnd: Math.round(safeGross),
    netVnd,
    grossUsd: Number((safeGross / USD_TO_VND_RATE).toFixed(2)),
    netUsd: Number((netVnd / USD_TO_VND_RATE).toFixed(2)),
    exchangeRate: USD_TO_VND_RATE,
    region: opts.region,
    dependents: opts.dependents,
    bhxh,
    bhyt,
    bhtn,
    totalInsurance,
    incomeBeforeTax: Math.round(incomeBeforeTax),
    personalDeduction,
    dependentDeduction,
    taxableIncome: Math.round(taxableIncome),
    pit,
    pitBrackets,
    employerCost: computeEmployerCost(Math.round(safeGross), socialBase, bhtnBase),
  };
}

/**
 * Tính lương Net từ Gross (hỗ trợ VND hoặc USD qua options.currency)
 */
function grossToNet(grossAmount, options = {}) {
  const opts = normalizeOptions(options);
  const grossVnd = toVnd(grossAmount, opts.currency);
  return calculateFromGrossVnd(grossVnd, opts);
}

/**
 * Quy đổi ngược từ lương Net sang Gross bằng tìm kiếm nhị phân (sai số <= 1 VND)
 */
function netToGross(netAmount, options = {}) {
  const opts = normalizeOptions(options);
  const targetNetVnd = toVnd(netAmount, opts.currency);

  if (targetNetVnd <= 0) {
    return calculateFromGrossVnd(0, opts);
  }

  let low = targetNetVnd;
  let high = Math.max(targetNetVnd * 2, targetNetVnd + 50_000_000);
  let guard = 0;
  while (calculateFromGrossVnd(high, opts).netVnd < targetNetVnd && guard < 30) {
    high *= 2;
    guard += 1;
  }

  for (let i = 0; i < 64 && high - low > 0.5; i += 1) {
    const mid = (low + high) / 2;
    const res = calculateFromGrossVnd(mid, opts);
    if (res.netVnd < targetNetVnd) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const floorRes = calculateFromGrossVnd(Math.floor(high), opts);
  const ceilRes = calculateFromGrossVnd(Math.ceil(high), opts);
  const floorDiff = Math.abs(floorRes.netVnd - targetNetVnd);
  const ceilDiff = Math.abs(ceilRes.netVnd - targetNetVnd);

  return floorDiff <= ceilDiff ? floorRes : ceilRes;
}

module.exports = {
  grossToNet,
  netToGross,
  BASE_SALARY,
  SOCIAL_INSURANCE_CAP,
  PERSONAL_DEDUCTION,
  DEPENDENT_DEDUCTION,
  REGION_MIN_WAGES,
  PIT_TIERS,
  USD_TO_VND_RATE,
};
