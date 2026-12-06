// tests/grossNetCalculator.unit.test.js
const {
  grossToNet,
  netToGross,
  SOCIAL_INSURANCE_CAP,
  PERSONAL_DEDUCTION,
  DEPENDENT_DEDUCTION,
  REGION_MIN_WAGES,
  USD_TO_VND_RATE,
} = require("../src/utils/grossNetCalculator");

describe("Vietnam Gross <-> Net Salary Calculator (Unit)", () => {
  test("computes exact breakdown for 30,000,000 VND Gross (Region 1, 0 dependents)", () => {
    const res = grossToNet(30_000_000, { region: 1, dependents: 0 });
    expect(res.grossVnd).toBe(30_000_000);
    expect(res.bhxh).toBe(2_400_000);
    expect(res.bhyt).toBe(450_000);
    expect(res.bhtn).toBe(300_000);
    expect(res.totalInsurance).toBe(3_150_000);
    expect(res.incomeBeforeTax).toBe(26_850_000);
    expect(res.personalDeduction).toBe(PERSONAL_DEDUCTION);
    expect(res.dependentDeduction).toBe(0);
    expect(res.taxableIncome).toBe(15_850_000);
    // PIT: 5M*5% (250k) + 5M*10% (500k) + 5.85M*15% (877.5k) = 1,627,500
    expect(res.pit).toBe(1_627_500);
    expect(res.netVnd).toBe(25_222_500);
    expect(res.pitBrackets).toHaveLength(7);
    expect(res.employerCost.bhxh).toBe(5_250_000);
    expect(res.employerCost.bhyt).toBe(900_000);
    expect(res.employerCost.bhtn).toBe(300_000);
    expect(res.employerCost.totalCost).toBe(36_450_000);
  });

  test("applies dependent deductions accurately for 0, 1, and 2 dependents", () => {
    const r0 = grossToNet(30_000_000, { dependents: 0 });
    const r1 = grossToNet(30_000_000, { dependents: 1 });
    const r2 = grossToNet(30_000_000, { dependents: 2 });

    expect(r0.dependentDeduction).toBe(0);
    expect(r1.dependentDeduction).toBe(DEPENDENT_DEDUCTION);
    expect(r2.dependentDeduction).toBe(2 * DEPENDENT_DEDUCTION);
    expect(r1.netVnd).toBeGreaterThan(r0.netVnd);
    expect(r2.netVnd).toBeGreaterThan(r1.netVnd);
    expect(r2.taxableIncome).toBe(r0.taxableIncome - 2 * DEPENDENT_DEDUCTION);
  });

  test("caps BHXH/BHYT at 20x base salary (46.8M) and BHTN at 20x regional min wage across all 4 regions", () => {
    const highGross = 120_000_000;
    const regions = [1, 2, 3, 4];
    const results = regions.map((region) => grossToNet(highGross, { region, dependents: 0 }));

    results.forEach((res, idx) => {
      const region = regions[idx];
      expect(res.bhxh).toBe(Math.round(SOCIAL_INSURANCE_CAP * 0.08));
      expect(res.bhyt).toBe(Math.round(SOCIAL_INSURANCE_CAP * 0.015));
      expect(res.bhtn).toBe(Math.round(20 * REGION_MIN_WAGES[region] * 0.01));
    });

    // Lower region => lower BHTN cap => lower BHTN deduction
    expect(results[0].bhtn).toBeGreaterThan(results[1].bhtn);
    expect(results[1].bhtn).toBeGreaterThan(results[2].bhtn);
    expect(results[2].bhtn).toBeGreaterThan(results[3].bhtn);
  });

  test("supports custom insuranceSalary override", () => {
    const res = grossToNet(40_000_000, { insuranceSalary: 10_000_000, region: 1 });
    expect(res.bhxh).toBe(800_000);
    expect(res.bhyt).toBe(150_000);
    expect(res.bhtn).toBe(100_000);
    expect(res.totalInsurance).toBe(1_050_000);
  });

  test("Gross -> Net -> Gross round-trip converges within <= 10 VND across salary brackets", () => {
    const testSalaries = [10_000_000, 18_500_000, 30_000_000, 55_000_000, 95_000_000, 150_000_000];
    for (const gross of testSalaries) {
      for (const dependents of [0, 1, 2]) {
        const forward = grossToNet(gross, { region: 1, dependents });
        const reverse = netToGross(forward.netVnd, { region: 1, dependents });
        expect(Math.abs(reverse.netVnd - forward.netVnd)).toBeLessThanOrEqual(1);
        expect(Math.abs(reverse.grossVnd - gross)).toBeLessThanOrEqual(10);
      }
    }
  });

  test("handles USD currency conversion using USD_TO_VND_RATE = 25500", () => {
    const res = grossToNet(2000, { currency: "USD", region: 1, dependents: 0 });
    expect(res.grossVnd).toBe(2000 * USD_TO_VND_RATE);
    expect(res.grossUsd).toBe(2000);
    expect(res.netUsd).toBeCloseTo(res.netVnd / USD_TO_VND_RATE, 2);

    const rev = netToGross(res.netUsd, { currency: "USD", region: 1, dependents: 0 });
    expect(Math.abs(rev.grossUsd - 2000)).toBeLessThanOrEqual(0.5);
  });

  test("handles zero and negative inputs safely", () => {
    const zero = grossToNet(0);
    expect(zero.grossVnd).toBe(0);
    expect(zero.netVnd).toBe(0);
    expect(zero.pit).toBe(0);

    const neg = netToGross(-5_000_000);
    expect(neg.grossVnd).toBe(0);
    expect(neg.netVnd).toBe(0);
  });
});
