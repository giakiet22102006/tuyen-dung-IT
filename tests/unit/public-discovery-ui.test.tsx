import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { JobCard } from "@/components/jobs/job-card";
import { FilterBar } from "@/components/jobs/filter-bar";
import type { PublicJobCardItem } from "@/features/jobs/queries";
import { normalizeJobSearchFilters, type JobSearchFilters } from "@/features/jobs/schemas";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockPush,
    refresh: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  mockPush.mockReset();
});

const EMOJI_RE = /\p{Extended_Pictographic}/u;

function createMockJob(overrides: Partial<PublicJobCardItem> = {}): PublicJobCardItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "senior-fullstack-engineer-nextjs-postgres",
    title: "Senior Fullstack Engineer (Next.js / PostgreSQL)",
    level: "senior",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP. Hồ Chí Minh",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 40_000_000,
    salaryMax: 60_000_000,
    isNegotiable: false,
    salaryMinVndGrossEquiv: 40_000_000,
    salaryMaxVndGrossEquiv: 60_000_000,
    benefits: ["Thưởng tháng 13", "MacBook Pro"],
    headcount: 2,
    hiredCount: 0,
    status: "published",
    publishedAt: new Date("2026-06-01T00:00:00Z"),
    deadlineAt: new Date("2026-07-01T00:00:00Z"),
    organization: {
      id: "22222222-2222-4222-8222-222222222222",
      name: "TechViet Labs",
      slug: "techviet-labs",
      logoUrl: null,
      citySlug: "ho-chi-minh",
      companyModel: "product",
      companySize: "50_149",
      verificationStatus: "verified",
      hasVerifiedDomain: true,
      verifiedEmailDomains: ["techviet.vn"],
      trustMetrics: {
        totalApps90d: 16,
        respondedApps14d90d: 15,
        responseRate90d: 93.8,
        medianResponseHours90d: 18.5,
        sampleQualified: true,
        computedAt: new Date("2026-06-01T00:00:00Z"),
      },
    },
    skills: [
      { id: "s1", name: "TypeScript", canonicalSlug: "typescript", category: "language", requirementType: "must_have" },
      { id: "s2", name: "Next.js", canonicalSlug: "nextjs", category: "framework", requirementType: "must_have" },
      { id: "s3", name: "PostgreSQL", canonicalSlug: "postgresql", category: "database", requirementType: "must_have" },
      { id: "s4", name: "Docker", canonicalSlug: "docker", category: "cloud_devops", requirementType: "must_have" },
      { id: "s5", name: "Redis", canonicalSlug: "redis", category: "database", requirementType: "must_have" },
      { id: "s6", name: "Kubernetes", canonicalSlug: "kubernetes", category: "cloud_devops", requirementType: "must_have" },
      { id: "s7", name: "GraphQL", canonicalSlug: "graphql", category: "framework", requirementType: "nice_to_have" },
    ],
    ...overrides,
  };
}

describe("JobCard", () => {
  it("renders 3-zone high-signal layout with Verified Domain badge, qualified SLA, max 4 Must-have pills +N, and tabular-nums salary", () => {
    const job = createMockJob();
    const { container } = render(<JobCard job={job} />);

    // Zone 1: 48x48 rounded-[12px] geometric emblem fallback via CompanyLogo SSOT
    const logoBox = container.querySelector(".h-12.w-12.rounded-\\[12px\\]");
    expect(logoBox).not.toBeNull();
    expect(logoBox?.textContent).toBe("TL");

    // Zone 2: title link + Emerald Verified Domain badge
    const titleLink = screen.getByRole("link", { name: job.title });
    expect(titleLink).toHaveAttribute("href", `/jobs/${job.slug}`);
    expect(screen.getByText("Verified Domain")).toBeInTheDocument();

    // Metadata line: company, city, working form, qualified SLA
    expect(screen.getByRole("link", { name: "TechViet Labs" })).toHaveAttribute(
      "href",
      "/companies/techviet-labs",
    );
    expect(screen.getByText(/TP\. Hồ Chí Minh/)).toBeInTheDocument();
    expect(screen.getByText(/Hybrid/)).toBeInTheDocument();
    expect(screen.getByText(/Phản hồi 93\.8% · ~18\.5h/)).toBeInTheDocument();

    // Max 4 Must-have pills + +2 overflow pill (6 must-have skills total)
    expect(screen.getByText("TypeScript")).toBeInTheDocument();
    expect(screen.getByText("Next.js")).toBeInTheDocument();
    expect(screen.getByText("PostgreSQL")).toBeInTheDocument();
    expect(screen.getByText("Docker")).toBeInTheDocument();
    expect(screen.queryByText("Redis")).not.toBeInTheDocument();
    expect(screen.getByText("+2")).toBeInTheDocument();

    // Zone 3: Plus Jakarta Sans bold tabular-nums salary + Gross label
    const salaryEl = screen.getByText("40 – 60 triệu");
    expect(salaryEl.className).toContain("font-bold");
    expect(salaryEl.className).toContain("tabular-nums");
    expect(screen.getByText(/Gross/i)).toBeInTheDocument();

    // Anti-slop checks: zero emojis, zero z-[9000]
    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
    expect(container.querySelector(".z-\\[9000\\]")).toBeNull();
  });

  it("shows 'Đang thu thập SLA' when trust metrics sample is not qualified and hides Verified Domain when false", () => {
    const job = createMockJob({
      salaryCurrency: "USD",
      salaryType: "net",
      salaryMin: 2200,
      salaryMax: 3200,
      organization: {
        ...createMockJob().organization,
        hasVerifiedDomain: false,
        verifiedEmailDomains: [],
        trustMetrics: {
          totalApps90d: 2,
          respondedApps14d90d: 2,
          responseRate90d: 100,
          medianResponseHours90d: 12,
          sampleQualified: false,
          computedAt: new Date("2026-06-01T00:00:00Z"),
        },
      },
      skills: [
        { id: "s1", name: "Go", canonicalSlug: "go", category: "language", requirementType: "must_have" },
        { id: "s2", name: "PostgreSQL", canonicalSlug: "postgresql", category: "database", requirementType: "must_have" },
      ],
    });

    render(<JobCard job={job} />);

    expect(screen.getByText("Đang thu thập SLA")).toBeInTheDocument();
    expect(screen.queryByText("Verified Domain")).not.toBeInTheDocument();
    expect(screen.getByText("$2,200 – $3,200")).toBeInTheDocument();
    expect(screen.getByText(/Net/i)).toBeInTheDocument();
    expect(screen.queryByText(/^\+\d+$/)).not.toBeInTheDocument();
  });
});

describe("FilterBar", () => {
  const skillsOptions = [
    { name: "TypeScript", canonicalSlug: "typescript", activeJobsCount: 5 },
    { name: "PostgreSQL", canonicalSlug: "postgresql", activeJobsCount: 4 },
    { name: "Go", canonicalSlug: "go", activeJobsCount: 2 },
  ];

  it("renders removable active filter tokens and resets all filters cleanly", () => {
    const onFiltersChange = vi.fn<(next: JobSearchFilters) => void>();
    const activeFilters = normalizeJobSearchFilters({
      q: "fullstack",
      skills: ["typescript"],
      level: ["senior"],
      workingForm: ["remote"],
      city: "ho-chi-minh",
      salaryMinVnd: 40_000_000,
      verifiedDomainOnly: true,
    });

    const { container } = render(
      <FilterBar
        filters={activeFilters}
        skillsOptions={skillsOptions}
        onFiltersChange={onFiltersChange}
      />,
    );

    // Active filter tokens should be visible
    expect(screen.getByRole("button", { name: /Xóa bộ lọc Từ khóa: fullstack/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xóa bộ lọc Kỹ năng: TypeScript/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xóa bộ lọc Thành phố: TP\. Hồ Chí Minh/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xóa bộ lọc Verified Domain/i })).toBeInTheDocument();

    // Remove a single token (skill: TypeScript)
    fireEvent.click(screen.getByRole("button", { name: /Xóa bộ lọc Kỹ năng: TypeScript/i }));
    expect(onFiltersChange).toHaveBeenCalledTimes(1);
    const afterSkillRemoval = onFiltersChange.mock.calls[0]?.[0];
    expect(afterSkillRemoval?.skills).toEqual([]);
    expect(afterSkillRemoval?.q).toBe("fullstack");
    expect(afterSkillRemoval?.city).toBe("ho-chi-minh");

    // Click reset button
    fireEvent.click(screen.getByRole("button", { name: "Đặt lại" }));
    expect(onFiltersChange).toHaveBeenCalledTimes(2);
    const afterReset = onFiltersChange.mock.calls[1]?.[0];
    expect(afterReset?.q).toBe("");
    expect(afterReset?.skills).toEqual([]);
    expect(afterReset?.level).toEqual([]);
    expect(afterReset?.workingForm).toEqual([]);
    expect(afterReset?.city).toBeNull();
    expect(afterReset?.salaryMinVnd).toBeNull();
    expect(afterReset?.verifiedDomainOnly).toBe(false);

    // Anti-slop checks: zero emojis, zero z-[9000]
    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
    expect(container.querySelector(".z-\\[9000\\]")).toBeNull();
  });
});
