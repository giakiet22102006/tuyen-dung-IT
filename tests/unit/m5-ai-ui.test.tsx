import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PublicShell } from "@/components/layouts/public-shell";
import {
  CopilotDrawer,
  renderInlineFormattedText,
} from "@/features/ai/components/copilot-drawer";
import type { CopilotResponse } from "@/features/ai/copilot";
import { lintJdQuality, type JdGenerationResult, type JdLintResult } from "@/features/ai/jd-assistant";
import { JdCvFitPanel } from "@/features/applications/components/jd-cv-fit-panel";
import type {
  InterviewKitResult,
  ScreeningSummaryResult,
} from "@/features/ai/screening-kit";
import { AtsAiScreeningCard } from "@/features/ats/components/ats-ai-screening-card";
import { AiJdAssistantPanel } from "@/features/workspace/jobs/components/ai-jd-assistant-panel";

const mockGetCachedScreeningAndKitAction = vi.fn();
const mockGenerateScreeningSummaryAction = vi.fn();
const mockGenerateInterviewKitAction = vi.fn();

vi.mock("@/features/ai/screening-kit-actions", () => ({
  getCachedScreeningAndKitAction: (...args: unknown[]) =>
    mockGetCachedScreeningAndKitAction(...args),
  generateScreeningSummaryAction: (...args: unknown[]) =>
    mockGenerateScreeningSummaryAction(...args),
  generateInterviewKitAction: (...args: unknown[]) =>
    mockGenerateInterviewKitAction(...args),
}));

const mockGenerateJdFromBulletsAction = vi.fn();
const mockLintJdQualityAction = vi.fn();

vi.mock("@/features/ai/jd-assistant-actions", () => ({
  generateJdFromBulletsAction: (...args: unknown[]) =>
    mockGenerateJdFromBulletsAction(...args),
  lintJdQualityAction: (...args: unknown[]) => mockLintJdQualityAction(...args),
}));

const APP_ID = "44444444-4444-4444-8444-444444444444";

const SAMPLE_SUMMARY: ScreeningSummaryResult = {
  executiveSummary: "Ứng viên có 6 năm kinh nghiệm Go/PostgreSQL chịu tải cao, khớp mạnh yêu cầu backend.",
  estimatedYears: 6,
  matchedHighlights: [
    "Thiết kế hệ thống microservice Go phục vụ 50k RPS",
    "Kinh nghiệm tối ưu PostgreSQL và Redis caching",
  ],
  redFlags: ["Chưa nêu rõ kinh nghiệm vận hành Kubernetes production"],
  verdict: "strong_fit",
  source: "gemini",
  redactedPiiApplied: true,
  cvVersionNo: 2,
  modelName: "gemini-3.5-flash-lite",
};

const SAMPLE_INTERVIEW_KIT: InterviewKitResult = {
  questions: [
    {
      question: "Bạn xử lý backpressure thế nào trong pipeline Go 50k RPS?",
      targetCvProjectOrGap: "Dự án Payment Gateway bằng Go",
      whatGoodLooksLike: "Nêu rõ worker pool, bounded channels, circuit breaker và metrics.",
      followUpProbe: "Nếu Redis downstream chậm 500ms thì hệ thống degradation ra sao?",
    },
    {
      question: "Cách bạn tối ưu truy vấn PostgreSQL bị lock contention cao?",
      targetCvProjectOrGap: "Tối ưu PostgreSQL cho hệ thống đơn hàng",
      whatGoodLooksLike: "Phân tích EXPLAIN ANALYZE, index composite, lock ordering.",
      followUpProbe: "Bạn kiểm soát deadlock khi nhiều transaction cập nhật cùng lúc thế nào?",
    },
    {
      question: "Chiến lược cache invalidation với Redis để tránh stale data?",
      targetCvProjectOrGap: "Caching tầng API với Redis",
      whatGoodLooksLike: "So sánh cache-aside, TTL jitter, pub/sub invalidation.",
      followUpProbe: "Bạn phòng ngừa cache stampede như thế nào?",
    },
    {
      question: "Bạn tiếp cận quan sát hệ thống (observability) và SLO ra sao?",
      targetCvProjectOrGap: "Khoảng trống về vận hành Kubernetes/SRE",
      whatGoodLooksLike: "Đề cập structured logs, distributed tracing, p95/p99 latency.",
      followUpProbe: "Chỉ số nào bạn đặt alert đầu tiên khi deploy bản mới?",
    },
    {
      question: "Hãy mô tả một sự cố production nghiêm trọng nhất bạn từng xử lý.",
      targetCvProjectOrGap: "Kinh nghiệm phản ứng sự cố Senior",
      whatGoodLooksLike: "Trình bày rõ root cause, mitigation tức thời và postmortem.",
      followUpProbe: "Bạn đã thay đổi quy trình CI/CD gì sau sự cố đó?",
    },
  ],
  source: "gemini",
  redactedPiiApplied: true,
  cvVersionNo: 2,
  modelName: "gemini-3.8-flash",
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PublicShell footer & CopilotDrawer (M5)", () => {
  it("renders updated footer links (/about, /contact, /docs, /privacy) without /feedback", () => {
    render(
      <PublicShell>
        <div>Trang chủ</div>
      </PublicShell>
    );

    expect(screen.getByRole("link", { name: /Giới thiệu/i })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("link", { name: /Liên hệ & Góp ý/i })).toHaveAttribute(
      "href",
      "/contact"
    );
    expect(screen.getByRole("link", { name: /Tài liệu API & AI Agent/i })).toHaveAttribute(
      "href",
      "/docs"
    );
    expect(screen.getByRole("link", { name: /Quyền riêng tư/i })).toHaveAttribute(
      "href",
      "/privacy"
    );
    expect(screen.queryByRole("link", { name: /Góp ý & Báo lỗi/i })).toBeNull();
  });

  it("displays domain-lock refusal alert with 2 clickable quick-action links for off-topic prompt", async () => {
    const blockedResponse: CopilotResponse = {
      blocked: true,
      blockReason: "off_topic",
      reply:
        "Mình chỉ hỗ trợ tìm việc làm IT, tư vấn CV công nghệ và tính lương Gross/Net 2026 trên VN.ITJobs.",
      interactionId: null,
      quickActions: [
        { label: "Tìm việc IT đang mở", href: "/search" },
        { label: "Tính lương Gross ↔ Net 2026", href: "/salary" },
      ],
      jobs: [],
      salarySummary: null,
      companies: [],
      toolsUsed: [],
      source: "pre_router_blocked",
      redactedPiiApplied: true,
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: blockedResponse }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const onOpenChange = vi.fn();
    render(<CopilotDrawer open={true} onOpenChange={onOpenChange} />);

    const input = screen.getByRole("textbox", { name: /Trợ lý nghề nghiệp AI/i });
    fireEvent.change(input, { target: { value: "Cách nấu phở bò ngon nhất?" } });
    fireEvent.click(screen.getByRole("button", { name: /Gửi câu hỏi/i }));

    const refusal = await screen.findByTestId("copilot-domain-refusal");
    expect(refusal).toHaveTextContent(/Câu hỏi nằm ngoài phạm vi hỗ trợ/i);
    expect(refusal).toHaveTextContent(/chỉ hỗ trợ tìm việc làm IT/i);

    const jobsLink = screen.getByRole("link", { name: /Tìm việc IT đang mở/i });
    const salaryLink = screen.getByRole("link", { name: /Tính lương Gross ↔ Net 2026/i });
    expect(jobsLink).toHaveAttribute("href", "/search");
    expect(salaryLink).toHaveAttribute("href", "/salary");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ai/copilot",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("renders inline CopilotJobCard, CopilotSalarySummary, and CopilotCompanyTrustCard for in-domain replies and supports clear chat", async () => {
    const inDomainResponse: CopilotResponse = {
      blocked: false,
      blockReason: "in_domain",
      reply: "Tìm thấy 1 vị trí Backend Go phù hợp kèm ước tính lương 2026.",
      interactionId: "int-123",
      quickActions: [],
      jobs: [
        {
          id: "job-1",
          slug: "senior-go-backend-techviet",
          title: "Senior Go Backend Engineer",
          companyName: "TechViet Labs",
          companySlug: "techviet-labs",
          level: "senior",
          workingForm: "remote",
          citySlug: "ho-chi-minh",
          cityLabel: "TP. Hồ Chí Minh",
          salaryDisplay: "45 – 60 triệu",
          salaryTypeLabel: "Gross",
          skills: ["Go", "PostgreSQL", "Redis"],
          hasVerifiedDomain: true,
          responseRate90d: 94,
          href: "/jobs/senior-go-backend-techviet",
        },
      ],
      salarySummary: {
        mode: "gross_to_net",
        grossVnd: 45_000_000,
        netVnd: 37_250_000,
        totalInsuranceVnd: 4_725_000,
        pitVnd: 3_025_000,
        employerTotalCostVnd: 54_675_000,
        dependents: 1,
        region: 1,
        policyCode: "vn_2026_h2_decree_161",
        effectiveFrom: "2026-07-01",
        siHiCap: 50_600_000,
      },
      companies: [
        {
          id: "org-1",
          name: "TechViet Labs",
          slug: "techviet-labs",
          cityLabel: "TP. Hồ Chí Minh",
          hasVerifiedDomain: true,
          activeJobsCount: 4,
          responseRate90d: 94,
          medianResponseHours90d: 14,
          sampleQualified: true,
          href: "/companies/techviet-labs",
        },
      ],
      toolsUsed: ["search_active_jobs", "calculate_salary_2026"],
      source: "gemini",
      redactedPiiApplied: true,
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: inDomainResponse }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CopilotDrawer open={true} onOpenChange={vi.fn()} />);

    // Click first sample prompt chip
    fireEvent.click(screen.getByRole("button", { name: /Tìm việc làm Backend Go\/Node\.js/i }));

    const jobLink = await screen.findByRole("link", { name: /Senior Go Backend Engineer/i });
    expect(jobLink).toHaveAttribute("href", "/jobs/senior-go-backend-techviet");
    expect(jobLink).toHaveTextContent("45 – 60 triệu");

    const salaryCard = screen.getByTestId("copilot-salary-summary");
    expect(salaryCard).toHaveTextContent("45.000.000 ₫");
    expect(salaryCard).toHaveTextContent("37.250.000 ₫");
    expect(salaryCard.querySelector(".tabular-nums")).not.toBeNull();
    expect(salaryCard.querySelector(".font-mono")).toBeNull();

    const companyLink = screen.getByRole("link", { name: /TechViet Labs.*việc đang mở/i });
    expect(companyLink).toHaveAttribute("href", "/companies/techviet-labs");
    expect(companyLink).toHaveTextContent(/94%/i);

    // Clear chat resets back to sample prompt chips
    fireEvent.click(screen.getByRole("button", { name: /Cuộc trò chuyện mới/i }));
    expect(screen.getByText(/Gợi ý câu hỏi nhanh/i)).toBeInTheDocument();
  });

  it("renders bold, safe internal links, nested bold links, and blocks unsafe links as plain text", () => {
    const onNavigate = vi.fn();

    render(
      <div data-testid="inline-md-sample">
        {renderInlineFormattedText(
          "Xem **Lương Net**, [Senior Go](/jobs/senior-go-1), **[TechViet](/companies/techviet)**, [Tính lương](/salary), [Tìm việc](/search?q=go) — chặn [XSS](javascript:alert(1)), [Evil](https://evil.com), [Proto](//evil.com), [Data](data:text/html,hi), [Trav](/jobs/../admin), [Priv](/admin/users).",
          onNavigate
        )}
      </div>
    );

    const container = screen.getByTestId("inline-md-sample");
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(4);

    const jobLink = screen.getByRole("link", { name: "Senior Go" });
    expect(jobLink).toHaveAttribute("href", "/jobs/senior-go-1");

    const companyLink = screen.getByRole("link", { name: "TechViet" });
    expect(companyLink).toHaveAttribute("href", "/companies/techviet");
    expect(companyLink.closest("strong")).not.toBeNull();

    const salaryLink = screen.getByRole("link", { name: "Tính lương" });
    expect(salaryLink).toHaveAttribute("href", "/salary");

    const searchLink = screen.getByRole("link", { name: "Tìm việc" });
    expect(searchLink).toHaveAttribute("href", "/search?q=go");

    // Clicking a safe internal link triggers onNavigate (drawer close)
    fireEvent.click(companyLink);
    expect(onNavigate).toHaveBeenCalledTimes(1);

    // Unsafe links must NOT render as anchor elements and remain plain text
    expect(screen.queryByRole("link", { name: "XSS" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Evil" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Proto" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Data" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Trav" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Priv" })).toBeNull();
    expect(container).toHaveTextContent("[XSS](javascript:alert(1))");
    expect(container).toHaveTextContent("[Evil](https://evil.com)");
    expect(container).toHaveTextContent("[Proto](//evil.com)");
  });

  it("renders single-asterisk italic, inline code, and auto-links safe internal route backticks without linking unsafe paths", () => {
    const onNavigate = vi.fn();

    render(
      <div data-testid="inline-md-polish">
        {renderInlineFormattedText(
          "Công ty *TechViet Labs* đang mở `/jobs/techviet-senior-fullstack` dùng `Next.js 16` — không link `https://evil.com` hay `/admin/users` (2 * 3 = 6).",
          onNavigate
        )}
      </div>
    );

    const container = screen.getByTestId("inline-md-polish");
    const italicEl = container.querySelector("em");
    expect(italicEl).not.toBeNull();
    expect(italicEl?.textContent).toBe("TechViet Labs");

    const autoJobLink = screen.getByRole("link", { name: "/jobs/techviet-senior-fullstack" });
    expect(autoJobLink).toHaveAttribute("href", "/jobs/techviet-senior-fullstack");
    fireEvent.click(autoJobLink);
    expect(onNavigate).toHaveBeenCalledTimes(1);

    const codeEls = Array.from(container.querySelectorAll("code")).map((el) => el.textContent);
    expect(codeEls).toEqual(["Next.js 16", "https://evil.com", "/admin/users"]);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(container).toHaveTextContent("2 * 3 = 6");
  });

  it("closes CopilotDrawer when clicking a safe internal markdown link inside assistant reply", async () => {
    const replyWithLink: CopilotResponse = {
      blocked: false,
      blockReason: "in_domain",
      reply: "Gợi ý xem **[Senior Rust](/jobs/senior-rust-hn)** hoặc [Bảng lương](/salary).",
      interactionId: "int-md-link",
      quickActions: [],
      jobs: [],
      salarySummary: null,
      companies: [],
      toolsUsed: ["search_active_jobs"],
      source: "gemini",
      redactedPiiApplied: true,
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: replyWithLink }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const onOpenChange = vi.fn();
    render(<CopilotDrawer open={true} onOpenChange={onOpenChange} />);

    const input = screen.getByRole("textbox", { name: /Trợ lý nghề nghiệp AI/i });
    fireEvent.change(input, { target: { value: "Tìm việc Rust" } });
    fireEvent.click(screen.getByRole("button", { name: /Gửi câu hỏi/i }));

    const rustLink = await screen.findByRole("link", { name: "Senior Rust" });
    expect(rustLink).toHaveAttribute("href", "/jobs/senior-rust-hn");
    fireEvent.click(rustLink);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("AtsAiScreeningCard (M5)", () => {
  it("generates 30s screening summary and exact 5 technical interview questions", async () => {
    mockGetCachedScreeningAndKitAction.mockResolvedValueOnce({
      ok: true,
      data: {
        applicationId: APP_ID,
        cvVersionNo: 2,
        cvPurged: false,
        summary: null,
        interviewKit: null,
      },
    });
    mockGenerateScreeningSummaryAction.mockResolvedValueOnce({
      ok: true,
      data: SAMPLE_SUMMARY,
    });
    mockGenerateInterviewKitAction.mockResolvedValueOnce({
      ok: true,
      data: SAMPLE_INTERVIEW_KIT,
    });

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(
      <AtsAiScreeningCard
        orgSlug="techviet"
        applicationId={APP_ID}
        hasCvSnapshot={true}
        cvVersionNo={2}
      />
    );

    expect(screen.getByText("Đã che PII")).toBeInTheDocument();

    await waitFor(() => {
      expect(mockGetCachedScreeningAndKitAction).toHaveBeenCalledWith("techviet", APP_ID);
    });

    // Trigger 30s Summary
    fireEvent.click(screen.getByRole("button", { name: /Tạo tóm tắt 30 giây/i }));
    const summaryBox = await screen.findByTestId("ai-screening-summary-result");
    expect(summaryBox).toHaveTextContent("Rất phù hợp");
    expect(screen.getByTestId("ai-screening-estimated-years")).toHaveTextContent("6 năm");
    expect(screen.getByTestId("ai-screening-estimated-years").className).toContain("tabular-nums");
    expect(summaryBox).toHaveTextContent(/50k RPS/i);
    expect(summaryBox).toHaveTextContent(/Kubernetes production/i);

    // Trigger 5-Question Interview Kit
    fireEvent.click(screen.getByRole("button", { name: /Tạo 5 câu hỏi phỏng vấn kỹ thuật/i }));
    const kitBox = await screen.findByTestId("ai-interview-kit-result");

    for (let i = 1; i <= 5; i++) {
      expect(screen.getByTestId(`interview-kit-question-${i}`)).toBeInTheDocument();
    }
    expect(kitBox).toHaveTextContent(/backpressure/i);
    expect(kitBox).toHaveTextContent(/Payment Gateway/i);

    // Copy kit button
    fireEvent.click(screen.getByRole("button", { name: /Sao chép bộ câu hỏi/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText("Đã sao chép")).toBeInTheDocument();
  });

  it("handles CV_PURGED gracefully when hasCvSnapshot is false", () => {
    render(
      <AtsAiScreeningCard
        orgSlug="techviet"
        applicationId={APP_ID}
        hasCvSnapshot={false}
        cvVersionNo={1}
      />
    );

    expect(screen.getByTestId("ai-screening-cv-purged")).toHaveTextContent(
      /Luật Bảo vệ dữ liệu cá nhân 91\/2025\/QH15/i
    );
    expect(screen.queryByRole("button", { name: /Tạo tóm tắt 30 giây/i })).toBeNull();
    expect(mockGetCachedScreeningAndKitAction).not.toHaveBeenCalled();
  });
});

describe("AiJdAssistantPanel (M5)", () => {
  const baseFormValues = {
    title: "Senior Go Backend Engineer",
    level: "senior" as const,
    workingForm: "hybrid" as const,
    citySlug: "ho-chi-minh",
    descriptionHtml: "<p>Mô tả công việc ngắn</p>",
    salaryCurrency: "VND" as const,
    salaryType: "gross" as const,
    salaryMin: 40_000_000,
    salaryMax: 60_000_000,
    isNegotiable: false,
    mustHaveSkillIds: ["skill-1"],
    niceToHaveSkillIds: [],
    benefits: [],
  };

  it("generates JD from bullets, applies to form on 1-click, and displays linter warnings", async () => {
    const generated: JdGenerationResult = {
      descriptionHtml: "<h3>Trách nhiệm chính</h3><ul><li>Xây dựng microservice Go.</li></ul>",
      suggestedMustHaveSkillIds: ["skill-1", "skill-2"],
      suggestedNiceToHaveSkillIds: ["skill-3"],
      suggestedMustHaveSkills: [
        { id: "skill-1", name: "Go", canonicalSlug: "go", category: "language" },
        { id: "skill-2", name: "PostgreSQL", canonicalSlug: "postgresql", category: "database" },
      ],
      suggestedNiceToHaveSkills: [
        { id: "skill-3", name: "Redis", canonicalSlug: "redis", category: "database" },
      ],
      suggestedBenefits: ["Thưởng tháng 13", "Bảo hiểm sức khỏe PVI"],
      lintResult: {
        qualityScore: 92,
        grade: "A",
        warnings: [],
        source: "deterministic",
      },
      source: "gemini",
    };

    const lintWithWarnings: JdLintResult = {
      qualityScore: 64,
      grade: "C",
      warnings: [
        {
          code: "NEGOTIABLE_SALARY",
          severity: "warning",
          message: "Tin tuyển dụng đang để lương Thỏa thuận.",
          suggestion: "Công khai khoảng lương cụ thể giúp tăng tỷ lệ ứng viên phù hợp.",
        },
        {
          code: "DESCRIPTION_TOO_SHORT",
          severity: "error",
          message: "Mô tả công việc quá ngắn.",
          suggestion: "Bổ sung trách nhiệm, stack kỹ thuật và quy trình phỏng vấn.",
        },
      ],
      source: "deterministic",
    };

    mockGenerateJdFromBulletsAction.mockResolvedValueOnce({
      ok: true,
      data: generated,
    });
    mockLintJdQualityAction.mockResolvedValueOnce({
      ok: true,
      data: lintWithWarnings,
    });

    const onApplyGenerated = vi.fn();
    render(
      <AiJdAssistantPanel
        orgSlug="techviet"
        currentFormValues={baseFormValues}
        onApplyGenerated={onApplyGenerated}
      />
    );

    const bulletsTextarea = screen.getByLabelText(/Gạch đầu dòng yêu cầu chính/i);
    fireEvent.change(bulletsTextarea, {
      target: {
        value: [
          "- Xây dựng backend microservice bằng Go",
          "- Tối ưu truy vấn PostgreSQL và Redis",
          "- Làm việc Hybrid tại TP.HCM, lương 40-60 triệu Gross",
        ].join("\n"),
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /Sinh JD từ gạch đầu dòng/i }));

    const preview = await screen.findByTestId("ai-jd-generated-preview");
    expect(preview).toHaveTextContent(/Xây dựng microservice Go/i);
    expect(preview).toHaveTextContent("PostgreSQL");
    expect(preview).toHaveTextContent("Redis");
    expect(screen.getByTestId("ai-jd-source-badge")).toHaveTextContent("Gemini AI");

    fireEvent.click(screen.getByRole("button", { name: /Áp dụng vào biểu mẫu tin/i }));
    expect(onApplyGenerated).toHaveBeenCalledWith({
      descriptionHtml: generated.descriptionHtml,
      mustHaveSkillIds: generated.suggestedMustHaveSkillIds,
      niceToHaveSkillIds: generated.suggestedNiceToHaveSkillIds,
      benefits: generated.suggestedBenefits,
    });

    // Run Quality Linter
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra chất lượng JD/i }));

    await waitFor(() => {
      expect(screen.getByTestId("jd-lint-score")).toHaveTextContent("64/100");
    });
    expect(screen.getByTestId("jd-lint-score").className).toContain("tabular-nums");
    expect(screen.getByTestId("jd-lint-grade")).toHaveTextContent("Hạng C");
    expect(screen.getByText(/Mô tả công việc quá ngắn/i)).toBeInTheDocument();
    expect(screen.getByText(/Công khai khoảng lương cụ thể/i)).toBeInTheDocument();
  });

  it("displays deterministic fallback source badge when JD is generated without Gemini", async () => {
    const fallbackGenerated: JdGenerationResult = {
      descriptionHtml: "<h3>Tổng quan</h3><p>Xây dựng hệ thống .NET Core backend.</p>",
      suggestedMustHaveSkillIds: ["skill-1"],
      suggestedNiceToHaveSkillIds: [],
      suggestedMustHaveSkills: [
        { id: "skill-1", name: ".NET", canonicalSlug: "dotnet", category: "framework" },
      ],
      suggestedNiceToHaveSkills: [],
      suggestedBenefits: ["Lương tháng 13"],
      lintResult: {
        qualityScore: 86,
        grade: "A",
        warnings: [],
        source: "deterministic",
      },
      source: "deterministic_fallback",
    };

    mockGenerateJdFromBulletsAction.mockResolvedValueOnce({
      ok: true,
      data: fallbackGenerated,
    });

    render(
      <AiJdAssistantPanel
        orgSlug="techviet"
        currentFormValues={baseFormValues}
        onApplyGenerated={vi.fn()}
      />
    );

    const bulletsTextarea = screen.getByLabelText(/Gạch đầu dòng yêu cầu chính/i);
    fireEvent.change(bulletsTextarea, {
      target: {
        value: [
          "- Xây dựng dịch vụ ASP.NET Core Web API",
          "- Tối ưu SQL Server và Redis",
          "- Thiết kế giao diện sắc nét cho admin portal",
        ].join("\n"),
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /Sinh JD từ gạch đầu dòng/i }));

    await screen.findByTestId("ai-jd-generated-preview");
    expect(screen.getByTestId("ai-jd-source-badge")).toHaveTextContent("Bản mẫu tất định");
  });

  it("does not trigger false SALARY_TYPE_CONFLICT for .NET / ASP.NET or 'sắc nét' in Gross JDs", () => {
    const dotnetResult = lintJdQuality({
      title: "Senior .NET / ASP.NET Core Developer",
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      descriptionHtml:
        "<p>Phát triển hệ thống microservice bằng .NET 8, ASP.NET Core, C# và PostgreSQL. Thiết kế kiến trúc sắc nét, tối ưu hiệu năng cao, CI/CD tự động hóa đầy đủ cho đội ngũ kỹ sư phần mềm.</p>",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 40_000_000,
      salaryMax: 60_000_000,
      isNegotiable: false,
      mustHaveSkillIds: ["skill-dotnet"],
      niceToHaveSkillIds: [],
      benefits: ["Lương tháng 13"],
    });

    expect(dotnetResult.warnings.some((w) => w.code === "SALARY_TYPE_CONFLICT")).toBe(false);

    const realConflict = lintJdQuality({
      title: "Senior Backend Developer",
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      descriptionHtml:
        "<p>Phát triển hệ thống backend bằng Go và PostgreSQL. Thu nhập 45 triệu Net mỗi tháng, môi trường kỹ thuật minh bạch và review code chuẩn mực.</p>",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 40_000_000,
      salaryMax: 50_000_000,
      isNegotiable: false,
      mustHaveSkillIds: ["skill-go"],
      niceToHaveSkillIds: [],
      benefits: ["Lương tháng 13"],
    });

    expect(realConflict.warnings.some((w) => w.code === "SALARY_TYPE_CONFLICT")).toBe(true);
  });
});

describe("JdCvFitPanel IT Profile Mode & AI Retry (v2.7-A)", () => {
  it("allows JD–CV Fit using IT Profile when cvs is empty and shows Retry AI button on deterministic_only", async () => {
    const onAnalyze = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true as const,
        data: {
          overallScore: 76,
          deterministicScore: 76,
          mustHaveMatched: ["TypeScript", "Next.js"],
          mustHaveMissing: ["PostgreSQL"],
          niceToHaveMatched: [],
          niceToHaveMissing: ["Redis"],
          top3ActionableFixes: ["Fix 1", "Fix 2", "Fix 3"] as [string, string, string],
          summary: "Phân tích tất định từ Hồ sơ IT.",
          source: "deterministic_only" as const,
          redactedPiiApplied: true as const,
          promptInjectionDetected: false,
        },
      })
      .mockResolvedValueOnce({
        ok: true as const,
        data: {
          overallScore: 82,
          deterministicScore: 76,
          mustHaveMatched: ["TypeScript", "Next.js"],
          mustHaveMissing: ["PostgreSQL"],
          niceToHaveMatched: [],
          niceToHaveMissing: ["Redis"],
          top3ActionableFixes: ["AI Fix 1", "AI Fix 2", "AI Fix 3"] as [string, string, string],
          summary: "Phân tích Gemini AI từ Hồ sơ IT.",
          source: "gemini" as const,
          redactedPiiApplied: true as const,
          promptInjectionDetected: false,
        },
      });

    render(
      <JdCvFitPanel
        jobId="44444444-4444-4444-8444-444444444444"
        jobTitle="Senior Fullstack Engineer"
        cvs={[]}
        hasPriorAiConsent={true}
        hasItProfileForFit={true}
        onAnalyze={onAnalyze}
      />
    );

    expect(
      screen.getByRole("option", { name: /Hồ sơ IT trên VN\.ITJobs/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Phân tích mức độ phù hợp/i }));

    await waitFor(() => {
      expect(onAnalyze).toHaveBeenCalledWith({
        jobId: "44444444-4444-4444-8444-444444444444",
        sourceType: "profile",
        aiConsentGranted: true,
      });
    });

    const retryBtn = await screen.findByRole("button", { name: /Thử lại bằng AI/i });
    await waitFor(() => {
      expect(retryBtn).toBeEnabled();
    });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId("jd-cv-fit-score")).toHaveTextContent("82%");
    });
    expect(screen.queryByRole("button", { name: /Thử lại bằng AI/i })).toBeNull();
  });
});
