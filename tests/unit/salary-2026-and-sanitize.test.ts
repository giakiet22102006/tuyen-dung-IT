import { describe, expect, it } from "vitest";
import {
  grossToNet2026,
  formatSalaryDisplay,
  getTaxPolicy2026,
  netToGross2026,
  normalizeJobSalaryToVndGrossEquiv,
} from "@/features/salary/calculator-2026";
import {
  DEFAULT_USD_TO_VND_RATE,
  JOB_ROLE_EDIT_LOCK_HOURS,
  SEO_INDEX_MIN_JOBS,
  SITEMAP_JOBS_PAGE_SIZE,
  TRUST_METRICS_MIN_SAMPLE,
  TRUST_METRICS_RESPONSE_SLA_DAYS,
  TRUST_METRICS_WINDOW_DAYS,
} from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import { t } from "@/lib/i18n";
import { formatCityLabel, getLocationBySlug, isValidCitySlug, VN_LOCATIONS } from "@/lib/locations";
import { sanitizeRichHtml, slugifyVietnamese, stripHtmlToPlainText } from "@/lib/sanitize-html";

describe("M2 constants, env, and VN location registry", () => {
  it("exports M2 constants with expected values", () => {
    expect(DEFAULT_USD_TO_VND_RATE).toBe(25_500);
    expect(SEO_INDEX_MIN_JOBS).toBe(3);
    expect(JOB_ROLE_EDIT_LOCK_HOURS).toBe(48);
    expect(SITEMAP_JOBS_PAGE_SIZE).toBe(1_000);
    expect(TRUST_METRICS_MIN_SAMPLE).toBe(5);
    expect(TRUST_METRICS_WINDOW_DAYS).toBe(90);
    expect(TRUST_METRICS_RESPONSE_SLA_DAYS).toBe(14);
  });

  it("parses optional GEMINI_API_KEY and positive USD_TO_VND_RATE in server env", () => {
    const defaultEnv = getServerEnv({
      NODE_ENV: "test",
      GEMINI_API_KEY: "",
      USD_TO_VND_RATE: "",
    });
    expect(defaultEnv.GEMINI_API_KEY).toBeUndefined();
    expect(defaultEnv.USD_TO_VND_RATE).toBe(25_500);

    const customEnv = getServerEnv({
      NODE_ENV: "test",
      GEMINI_API_KEY: "AIza-test-key",
      USD_TO_VND_RATE: "26150",
    });
    expect(customEnv.GEMINI_API_KEY).toBe("AIza-test-key");
    expect(customEnv.USD_TO_VND_RATE).toBe(26_150);

    expect(() =>
      getServerEnv({
        NODE_ENV: "test",
        USD_TO_VND_RATE: "-500",
      })
    ).toThrow();
  });

  it("provides accurate Vietnamese city registry and Schema.org metadata", () => {
    const expectedSlugs = [
      "ho-chi-minh",
      "ha-noi",
      "da-nang",
      "can-tho",
      "hai-phong",
      "binh-duong",
      "hue",
      "nha-trang",
      "toan-quoc",
    ];
    expect(VN_LOCATIONS.map((loc) => loc.slug)).toEqual(expectedSlugs);

    for (const slug of expectedSlugs) {
      expect(isValidCitySlug(slug)).toBe(true);
      const loc = getLocationBySlug(slug);
      expect(loc).toBeDefined();
      expect(loc?.addressLocality.length).toBeGreaterThan(0);
      expect(loc?.addressRegion.length).toBeGreaterThan(0);
      expect([1, 2, 3, 4]).toContain(loc?.region);
    }

    expect(isValidCitySlug("unknown-city")).toBe(false);
    expect(getLocationBySlug("unknown-city")).toBeUndefined();
    expect(formatCityLabel("ho-chi-minh")).toBe("TP. Hồ Chí Minh");
    expect(formatCityLabel("ha-noi")).toBe("Hà Nội");
    expect(formatCityLabel("da-nang")).toBe("Đà Nẵng");
    expect(formatCityLabel("toan-quoc")).toBe("Toàn quốc");
    expect(formatCityLabel("custom-place")).toBe("custom-place");

    // Verify new M2 i18n namespaces are wired cleanly without breaking M1 keys
    expect(t("common.brand")).toBe("VN.ITJobs");
    expect(t("jobs.resultsCount", { count: 12 })).toBe("12 vị trí đang tuyển");
    expect(t("companies.verifiedBadge")).toBe("Đã xác thực");
    expect(t("verification.sendOtp")).toBe("Gửi mã OTP");
    expect(t("moderation.approve")).toBe("Phê duyệt");
    expect(t("seo.skillPageTitle", { skill: "TypeScript" })).toBe(
      "Việc làm TypeScript tại Việt Nam | VN.ITJobs"
    );
    expect(t("blog.backToJobs")).toBe("Khám phá việc làm IT");
  });
});

describe("2026 Vietnamese Salary & PIT Engine", () => {
  it("switches SI/HI base salary cap across Decree 161/2026 boundary (2026-06-30 vs 2026-07-01)", () => {
    const beforeDecree161 = getTaxPolicy2026(new Date("2026-06-30T12:00:00Z"));
    expect(beforeDecree161.baseSalary).toBe(2_340_000);
    expect(beforeDecree161.siHiCap).toBe(46_800_000);
    expect(beforeDecree161.personalDeduction).toBe(15_500_000);
    expect(beforeDecree161.dependentDeduction).toBe(6_200_000);
    expect(beforeDecree161.regionalMinWages).toEqual({
      1: 5_310_000,
      2: 4_730_000,
      3: 4_140_000,
      4: 3_700_000,
    });
    expect(beforeDecree161.pitBrackets).toEqual([
      { upTo: 10_000_000, rate: 0.05 },
      { upTo: 30_000_000, rate: 0.1 },
      { upTo: 60_000_000, rate: 0.2 },
      { upTo: 100_000_000, rate: 0.3 },
      { upTo: null, rate: 0.35 },
    ]);

    const fromDecree161 = getTaxPolicy2026(new Date("2026-07-01T00:00:00Z"));
    expect(fromDecree161.baseSalary).toBe(2_530_000);
    expect(fromDecree161.siHiCap).toBe(50_600_000);
  });

  it("computes Decree 161/2026 difference for 60,000,000 VND Gross accurately", () => {
    const june30 = grossToNet2026({
      grossVnd: 60_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-06-30"),
    });
    const july01 = grossToNet2026({
      grossVnd: 60_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-07-01"),
    });

    // Before 2026-07-01: SI/HI capped at 46.8M (8% = 3,744,000; 1.5% = 702,000), UI = 1% * 60M = 600,000
    expect(june30.socialInsuranceVnd).toBe(3_744_000);
    expect(june30.healthInsuranceVnd).toBe(702_000);
    expect(june30.unemploymentInsuranceVnd).toBe(600_000);
    expect(june30.totalInsuranceVnd).toBe(5_046_000);
    // Income before tax = 54,954,000; taxable = 54,954,000 - 15,500,000 = 39,454,000
    // PIT = 10M*5% (500k) + 20M*10% (2M) + 9,454,000*20% (1,890,800) = 4,390,800
    expect(june30.taxableIncomeVnd).toBe(39_454_000);
    expect(june30.pitVnd).toBe(4_390_800);
    expect(june30.netVnd).toBe(50_563_200);

    // From 2026-07-01: SI/HI capped at 50.6M (8% = 4,048,000; 1.5% = 759,000), UI = 600,000
    expect(july01.socialInsuranceVnd).toBe(4_048_000);
    expect(july01.healthInsuranceVnd).toBe(759_000);
    expect(july01.unemploymentInsuranceVnd).toBe(600_000);
    expect(july01.totalInsuranceVnd).toBe(5_407_000);
    // Higher SI/HI reduces taxable income by 361,000 -> reduces PIT by 72,200 (20% bracket), net drops by 288,800
    expect(july01.taxableIncomeVnd).toBe(39_093_000);
    expect(july01.pitVnd).toBe(4_318_600);
    expect(july01.netVnd).toBe(50_274_400);
    expect(june30.netVnd - july01.netVnd).toBe(288_800);
  });

  it("round-trips Gross <-> Net within <= 1 VND across salary bands and dependents", () => {
    const testCases = [
      { grossVnd: 15_000_000, dependents: 0, region: 1 as const },
      { grossVnd: 35_000_000, dependents: 1, region: 2 as const },
      { grossVnd: 60_000_000, dependents: 0, region: 1 as const },
      { grossVnd: 120_000_000, dependents: 2, region: 4 as const },
    ];
    const effectiveDate = new Date("2026-07-15");

    for (const tc of testCases) {
      const forward = grossToNet2026({ ...tc, effectiveDate });
      const reverse = netToGross2026({
        netVnd: forward.netVnd,
        dependents: tc.dependents,
        region: tc.region,
        effectiveDate,
      });

      expect(Math.abs(reverse.netVnd - forward.netVnd)).toBeLessThanOrEqual(1);
      expect(Math.abs(reverse.grossVnd - tc.grossVnd)).toBeLessThanOrEqual(2);
    }

    const zero = netToGross2026({ netVnd: 0, effectiveDate });
    expect(zero.grossVnd).toBe(0);
    expect(zero.netVnd).toBe(0);

    // Regional UI cap (20x regional minimum wage) differs between Region 1 and Region 4 at 120M gross
    const r1 = grossToNet2026({ grossVnd: 120_000_000, region: 1, effectiveDate });
    const r4 = grossToNet2026({ grossVnd: 120_000_000, region: 4, effectiveDate });
    expect(r1.unemploymentInsuranceVnd).toBe(1_062_000);
    expect(r4.unemploymentInsuranceVnd).toBe(740_000);
  });

  it("normalizes USD Net salaries to VND Gross equivalents and handles negotiable jobs", () => {
    const effectiveDate = new Date("2026-07-01");
    const usdNet = normalizeJobSalaryToVndGrossEquiv({
      salaryCurrency: "USD",
      salaryType: "net",
      salaryMin: 2_000,
      salaryMax: 3_000,
      isNegotiable: false,
      usdToVndRate: 25_500,
      effectiveDate,
    });

    expect(usdNet.minVndGrossEquiv).not.toBeNull();
    expect(usdNet.maxVndGrossEquiv).not.toBeNull();
    expect(usdNet.minVndGrossEquiv!).toBeGreaterThan(2_000 * 25_500);
    expect(usdNet.maxVndGrossEquiv!).toBeGreaterThan(3_000 * 25_500);
    expect(usdNet.maxVndGrossEquiv!).toBeGreaterThan(usdNet.minVndGrossEquiv!);

    const verifyMin = grossToNet2026({
      grossVnd: usdNet.minVndGrossEquiv!,
      dependents: 0,
      region: 1,
      effectiveDate,
    });
    expect(Math.abs(verifyMin.netVnd - 2_000 * 25_500)).toBeLessThanOrEqual(1);

    const negotiable = normalizeJobSalaryToVndGrossEquiv({
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: null,
      salaryMax: null,
      isNegotiable: true,
    });
    expect(negotiable).toEqual({
      minVndGrossEquiv: null,
      maxVndGrossEquiv: null,
    });
  });

  it("formats VND, USD, single-bound, and negotiable salary display labels", () => {
    expect(
      formatSalaryDisplay({
        salaryCurrency: "VND",
        salaryType: "gross",
        salaryMin: 45_000_000,
        salaryMax: 65_000_000,
        isNegotiable: false,
      })
    ).toEqual({ primaryText: "45 – 65 triệu", typeLabel: "Gross" });

    expect(
      formatSalaryDisplay({
        salaryCurrency: "USD",
        salaryType: "net",
        salaryMin: 2_000,
        salaryMax: 3_000,
        isNegotiable: false,
      })
    ).toEqual({ primaryText: "$2,000 – $3,000", typeLabel: "Net" });

    expect(
      formatSalaryDisplay({
        salaryCurrency: "VND",
        salaryType: "gross",
        salaryMin: null,
        salaryMax: null,
        isNegotiable: true,
      })
    ).toEqual({ primaryText: "Thỏa thuận", typeLabel: "" });
  });
});

describe("HTML sanitization, plain-text extraction, and Vietnamese slugification", () => {
  it("keeps safe rich tags, enforces rel on links, strips XSS vectors, and avoids double-escaping", () => {
    const dirty = [
      "<h2>Mô tả công việc &amp; Quyền lợi</h2>",
      '<p style="color:red" onclick="alert(1)">Phát triển sản phẩm <strong>Next.js & TypeScript</strong> cho thị trường Việt Nam.</p>',
      '<ul><li><a href="https://vnitjobs.me/jobs" target="_blank">Xem tin tuyển dụng</a></li>',
      '<li><a href="javascript:alert(1)">Link độc hại</a></li></ul>',
      '<script>alert("xss")</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<img src="x" onerror="alert(1)" />',
    ].join("");

    const clean = sanitizeRichHtml(dirty);

    expect(clean).toContain("<h2>Mô tả công việc &amp; Quyền lợi</h2>");
    expect(clean).toContain("<strong>Next.js &amp; TypeScript</strong>");
    expect(clean).toContain(
      '<a href="https://vnitjobs.me/jobs" target="_blank" rel="noopener noreferrer nofollow">Xem tin tuyển dụng</a>'
    );
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("<img");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("style=");

    // Idempotent single-sanitize contract: never double-escapes ampersands or Vietnamese text
    const cleanTwice = sanitizeRichHtml(clean);
    expect(cleanTwice).toBe(clean);
    expect(cleanTwice).not.toContain("&amp;amp;");

    // Allows mailto:, blocks protocol-relative // and data:, overrides unsafe target/rel
    const linksHtml = [
      '<a href="mailto:hr@techviet.vn">Email HR</a>',
      '<a href="//evil.example/phish">Protocol relative</a>',
      '<a href="data:text/html,xss">Data URI</a>',
      '<a href="https://vnitjobs.me" target="_top" rel="opener">Unsafe target</a>',
    ].join("");
    const sanitizedLinks = sanitizeRichHtml(linksHtml);
    expect(sanitizedLinks).toContain(
      '<a href="mailto:hr@techviet.vn" rel="noopener noreferrer nofollow">Email HR</a>'
    );
    expect(sanitizedLinks).not.toContain("//evil.example");
    expect(sanitizedLinks).not.toContain("data:text/html");
    expect(sanitizedLinks).not.toContain('target="_top"');
    expect(sanitizedLinks).not.toContain('rel="opener"');
  });

  it("extracts readable plain text from rich HTML without gluing words across block tags", () => {
    const html =
      "<h3>Yêu cầu</h3><p>Kinh nghiệm Node.js &amp; PostgreSQL</p><ul><li>Docker</li><li>K8s</li></ul>";
    expect(stripHtmlToPlainText(html)).toBe("Yêu cầu Kinh nghiệm Node.js & PostgreSQL Docker K8s");
  });

  it("slugifies Vietnamese text including đ/Đ and strips punctuation cleanly", () => {
    expect(slugifyVietnamese("Kỹ sư Đắk Lắk — Node.js & C++")).toBe("ky-su-dak-lak-node-js-c");
    expect(slugifyVietnamese("  Đà Nẵng   —   Lập trình viên AI/ML! ")).toBe(
      "da-nang-lap-trinh-vien-ai-ml"
    );
    expect(slugifyVietnamese("")).toBe("");
  });
});
