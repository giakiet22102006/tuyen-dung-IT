import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CompanyLogo,
  buildCompanyMonogram,
  normalizeSafeLogoUrl,
} from "@/components/companies/company-logo";
import { buildJobPostingJsonLd } from "@/features/seo/json-ld";
import { updateCompanyProfileSchema } from "@/features/workspace/verification/schemas";
import { isPortfolioDemoOrg, isShowcaseOrg } from "@/lib/demo-showcase";
import { sniffCompanyLogoImage } from "@/lib/image-sniff";
import { extractManagedLogoStorageKey } from "@/lib/storage";

describe("sniffCompanyLogoImage", () => {
  it("recognizes valid PNG, JPEG, and WebP magic bytes", () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const jpg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const webp = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "binary");

    expect(sniffCompanyLogoImage(png)).toEqual({ mimeType: "image/png", extension: "png" });
    expect(sniffCompanyLogoImage(jpg)).toEqual({ mimeType: "image/jpeg", extension: "jpg" });
    expect(sniffCompanyLogoImage(webp)).toEqual({ mimeType: "image/webp", extension: "webp" });
  });

  it("blocks SVG, HTML, PDF, and truncated payloads", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const xmlSvg = Buffer.from('<?xml version="1.0"?><svg></svg>');
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n");
    const tiny = Buffer.from([0x89, 0x50, 0x4e]);

    expect(sniffCompanyLogoImage(svg)).toBeNull();
    expect(sniffCompanyLogoImage(xmlSvg)).toBeNull();
    expect(sniffCompanyLogoImage(pdf)).toBeNull();
    expect(sniffCompanyLogoImage(tiny)).toBeNull();
  });
});

describe("CompanyLogo SSOT component", () => {
  it("renders safe image URLs with object-contain and clean white frame", () => {
    const html = renderToStaticMarkup(
      <CompanyLogo
        name="TechViet Labs"
        slug="techviet-labs"
        logoUrl="/logos/companies/techviet-labs.svg"
        size="md"
      />
    );
    expect(html).toContain('src="/logos/companies/techviet-labs.svg"');
    expect(html).toContain("object-contain");
    expect(html).toContain("bg-white");
  });

  it("falls back to geometric emblem when logoUrl is null or unsafe", () => {
    const htmlNull = renderToStaticMarkup(
      <CompanyLogo name="Hanoi AI Labs" slug="hanoi-ai-labs" logoUrl={null} size="md" />
    );
    expect(htmlNull).not.toContain("<img");
    expect(htmlNull).toContain("<svg");
    expect(htmlNull).toContain("HA");

    const htmlUnsafe = renderToStaticMarkup(
      <CompanyLogo
        name="Unsafe Org"
        slug="unsafe-org"
        logoUrl="javascript:alert(1)"
        size="md"
      />
    );
    expect(htmlUnsafe).not.toContain("<img");
    expect(htmlUnsafe).toContain("UO");

    expect(normalizeSafeLogoUrl("data:image/svg+xml,<svg/>")).toBeNull();
    expect(normalizeSafeLogoUrl("//evil.example/logo.png")).toBeNull();
    expect(normalizeSafeLogoUrl("https://cdn.example.vn/logo.png")).toBe(
      "https://cdn.example.vn/logo.png"
    );
    expect(buildCompanyMonogram("SaigonCloud")).toBe("SA");
  });
});

describe("extractManagedLogoStorageKey & company profile schema", () => {
  it("only extracts keys belonging to the exact org prefix", () => {
    const orgId = "00000000-0000-4000-8000-000000300001";
    const otherOrgId = "00000000-0000-4000-8000-000000300002";

    expect(
      extractManagedLogoStorageKey(
        `/uploads/company-logos/orgs/${orgId}/logo-123.png`,
        orgId,
        "company-logos"
      )
    ).toBe(`orgs/${orgId}/logo-123.png`);

    expect(
      extractManagedLogoStorageKey(
        `/uploads/company-logos/orgs/${otherOrgId}/logo-123.png`,
        orgId,
        "company-logos"
      )
    ).toBeNull();

    expect(
      extractManagedLogoStorageKey("/logos/companies/techviet-labs.svg", orgId, "company-logos")
    ).toBeNull();
    expect(
      extractManagedLogoStorageKey("https://cdn.external.com/logo.png", orgId, "company-logos")
    ).toBeNull();
  });

  it("validates logoUrl safely in updateCompanyProfileSchema", () => {
    expect(
      updateCompanyProfileSchema.safeParse({
        name: "TechViet Labs",
        logoUrl: "https://cdn.techviet.vn/logo.png",
      }).success
    ).toBe(true);

    expect(
      updateCompanyProfileSchema.safeParse({
        name: "TechViet Labs",
        logoUrl: "/logos/companies/techviet-labs.svg",
      }).success
    ).toBe(true);

    expect(
      updateCompanyProfileSchema.safeParse({
        name: "TechViet Labs",
        logoUrl: "javascript:alert(1)",
      }).success
    ).toBe(false);

    expect(
      updateCompanyProfileSchema.safeParse({
        name: "TechViet Labs",
        logoUrl: "/logos/companies/../../secret.txt",
      }).success
    ).toBe(false);
  });

  it("normalizes relative logo URLs to absolute URLs in Google Jobs JSON-LD", () => {
    const jsonLd = buildJobPostingJsonLd(
      {
        id: "job-1",
        slug: "senior-fullstack",
        title: "Senior Fullstack Engineer",
        descriptionHtml: "<p>Build great software</p>",
        level: "senior",
        workingForm: "hybrid",
        citySlug: "ho-chi-minh",
        address: null,
        salaryCurrency: "VND",
        salaryType: "gross",
        salaryMin: 40_000_000,
        salaryMax: 60_000_000,
        isNegotiable: false,
        publishedAt: new Date("2026-03-01T00:00:00Z"),
        createdAt: new Date("2026-03-01T00:00:00Z"),
        deadlineAt: new Date("2026-12-31T00:00:00Z"),
        organization: {
          name: "TechViet Labs",
          slug: "techviet-labs",
          websiteUrl: "https://techviet.vn",
          logoUrl: "/logos/companies/techviet-labs.svg",
        },
      },
      "https://vnitjobs.me"
    );

    const org = jsonLd.hiringOrganization as Record<string, unknown>;
    expect(org.logo).toBe("https://vnitjobs.me/logos/companies/techviet-labs.svg");
  });

  it("identifies real-brand portfolio demo orgs separately from legacy test seed orgs", () => {
    expect(isPortfolioDemoOrg("vng-corporation")).toBe(true);
    expect(isPortfolioDemoOrg("fpt-software")).toBe(true);
    expect(isPortfolioDemoOrg("momo")).toBe(true);
    expect(isPortfolioDemoOrg("shopee-vietnam")).toBe(true);
    expect(isPortfolioDemoOrg("viettel-solutions")).toBe(true);
    expect(isPortfolioDemoOrg("grab-vietnam")).toBe(true);
    expect(isPortfolioDemoOrg("techviet-labs")).toBe(false);
    expect(isShowcaseOrg("techviet-labs")).toBe(true);
    expect(isShowcaseOrg("vng-corporation")).toBe(true);
    expect(isShowcaseOrg("real-employer-xyz")).toBe(false);
  });
});
