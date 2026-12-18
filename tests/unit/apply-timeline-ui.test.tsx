import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { JdCvFitPanel } from "@/features/applications/components/jd-cv-fit-panel";
import { ApplyJobDrawer } from "@/features/applications/components/apply-job-drawer";
import { ApplicationTimelineView } from "@/features/applications/components/application-timeline-view";
import { JobAlertForm } from "@/features/candidate/engagement/components/job-alert-form";
import type {
  ApplyContextCvItem,
  CandidateApplicationDetail,
  JobApplyContext,
} from "@/features/applications/queries";
import type { CandidateCvItem } from "@/features/candidate/cvs/service";
import type { PublicJobScreeningQuestion } from "@/features/jobs/queries";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: mockRefresh,
  }),
}));

afterEach(() => {
  cleanup();
  mockRefresh.mockReset();
});

const EMOJI_RE = /\p{Extended_Pictographic}/u;

const SAMPLE_CV_1: ApplyContextCvItem = {
  id: "11111111-1111-4111-8111-111111111111",
  label: "Backend Senior Go/Next.js",
  source: "uploaded_pdf",
  originalFilename: "backend-senior.pdf",
  fileSizeBytes: 245_760,
  isDefault: true,
  createdAt: new Date("2026-06-01T00:00:00Z"),
};

const SAMPLE_CV_2: CandidateCvItem = {
  id: "22222222-2222-4222-8222-222222222222",
  candidateUserId: "33333333-3333-4333-8333-333333333333",
  label: "Fullstack TypeScript 2026",
  source: "uploaded_pdf",
  storageKey: "candidates/u1/cvs/cv2.pdf",
  originalFilename: "fullstack-ts.pdf",
  fileSizeBytes: 310_000,
  sha256Hash: "abcdef1234567890",
  extractedTextPreview: "TypeScript Next.js PostgreSQL",
  hasExtractedText: true,
  isDefault: false,
  createdAt: new Date("2026-06-02T00:00:00Z"),
  downloadUrl: "/api/candidate/cvs/22222222-2222-4222-8222-222222222222/file",
};

function createApplyContext(overrides: Partial<JobApplyContext> = {}): JobApplyContext {
  return {
    jobId: "44444444-4444-4444-8444-444444444444",
    organizationId: "55555555-5555-4555-8555-555555555555",
    cvs: [SAMPLE_CV_1],
    profileCompletenessScore: 80,
    applyRateTier: "high",
    isBlockedCompany: false,
    blockedByReason: null,
    blockedMatchedDomain: null,
    existingActiveApplicationId: null,
    cooldownUntil: null,
    hasAiConsent: false,
    ...overrides,
  };
}

function createApplicationDetail(
  overrides: Partial<CandidateApplicationDetail> = {},
): CandidateApplicationDetail {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    jobId: "44444444-4444-4444-8444-444444444444",
    jobSlug: "senior-fullstack-engineer",
    jobTitle: "Senior Fullstack Engineer",
    jobLevel: "senior",
    jobWorkingForm: "hybrid",
    jobCitySlug: "ho-chi-minh",
    salarySummary: "40 – 60 triệu (Gross)",
    organizationId: "55555555-5555-4555-8555-555555555555",
    organizationName: "TechViet Labs",
    organizationSlug: "techviet-labs",
    organizationLogoUrl: null,
    source: "direct_apply",
    lifecycleState: "active",
    currentStageId: "stage-applied",
    currentStageName: "Đã nộp",
    currentStageType: "applied",
    cvSourceId: SAMPLE_CV_1.id,
    cvVersionNo: 1,
    cvSnapshotFilename: "backend-senior.pdf",
    hasCvSnapshot: true,
    cvSnapshotDownloadUrl: "/api/candidate/applications/66666666-6666-4666-8666-666666666666/cv",
    coverLetter: "Rất mong được đồng hành cùng team.",
    cvRetentionConsent: false,
    knockoutFailed: false,
    firstViewedAt: null,
    firstRespondedAt: null,
    rejectionReasonCode: null,
    rejectionNotePlain: null,
    closedAt: null,
    createdAt: new Date("2026-06-10T08:00:00Z"),
    updatedAt: new Date("2026-06-10T08:00:00Z"),
    canSwapCv: true,
    canWithdraw: true,
    latestEventType: "application_submitted",
    latestEventAt: new Date("2026-06-10T08:00:00Z"),
    screeningAnswers: [],
    events: [
      {
        id: "ev-1",
        eventType: "application_submitted",
        visibility: "candidate_visible",
        payloadJson: { cvLabel: "Backend Senior Go/Next.js" },
        createdAt: new Date("2026-06-10T08:00:00Z"),
      },
    ],
    ...overrides,
  };
}

describe("JdCvFitPanel", () => {
  it("blocks analysis until opt-in checkbox is ticked and renders score + 3 actionable fixes", async () => {
    const onAnalyze = vi.fn().mockResolvedValue({
      ok: true as const,
      data: {
        overallScore: 84,
        deterministicScore: 80,
        mustHaveMatched: ["TypeScript", "Next.js", "PostgreSQL"],
        mustHaveMissing: ["Kubernetes"],
        niceToHaveMatched: ["Docker"],
        niceToHaveMissing: ["GraphQL"],
        top3ActionableFixes: [
          "Bổ sung dự án triển khai Kubernetes hoặc Helm chart thực tế.",
          "Nêu rõ số liệu tối ưu hóa truy vấn PostgreSQL ở dự án gần nhất.",
          "Thêm ví dụ sử dụng GraphQL hoặc API gateway trong phần kinh nghiệm.",
        ] as [string, string, string],
        summary: "CV khớp 3/4 kỹ năng bắt buộc và 1/2 kỹ năng ưu tiên.",
        source: "gemini" as const,
        redactedPiiApplied: true as const,
        promptInjectionDetected: false,
      },
    });

    const { container } = render(
      <JdCvFitPanel
        jobId="44444444-4444-4444-8444-444444444444"
        jobTitle="Senior Fullstack Engineer"
        cvs={[SAMPLE_CV_1]}
        hasPriorAiConsent={false}
        onAnalyze={onAnalyze}
      />,
    );

    // Privacy disclosure badge visible (user-facing Vietnamese, no raw function name)
    expect(screen.getByText("Đã ẩn danh PII")).toBeInTheDocument();

    // Analyze button disabled before opt-in checkbox is ticked
    const analyzeBtn = screen.getByRole("button", { name: /Phân tích mức độ phù hợp/i });
    expect(analyzeBtn).toBeDisabled();

    // Tick opt-in checkbox
    const optInCheckbox = screen.getByRole("checkbox");
    fireEvent.click(optInCheckbox);
    expect(analyzeBtn).toBeEnabled();

    // Run analysis
    fireEvent.click(analyzeBtn);

    await waitFor(() => {
      expect(onAnalyze).toHaveBeenCalledWith({
        jobId: "44444444-4444-4444-8444-444444444444",
        cvId: SAMPLE_CV_1.id,
        aiConsentGranted: true,
      });
    });

    const scoreEl = await screen.findByTestId("jd-cv-fit-score");
    expect(scoreEl).toHaveTextContent("84%");
    expect(scoreEl.className).toContain("font-display");
    expect(scoreEl.className).toContain("tabular-nums");
    expect(scoreEl.className).not.toContain("font-mono");
    expect(scoreEl.className).toContain("status-success");

    expect(screen.getByText("TypeScript")).toBeInTheDocument();
    expect(screen.getByText("Kubernetes")).toBeInTheDocument();
    expect(
      screen.getByText(/Bổ sung dự án triển khai Kubernetes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Nêu rõ số liệu tối ưu hóa truy vấn PostgreSQL/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Thêm ví dụ sử dụng GraphQL/i),
    ).toBeInTheDocument();

    // Zero emojis
    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });
});

describe("ApplyJobDrawer", () => {
  const screeningQuestions: PublicJobScreeningQuestion[] = [
    {
      id: "77777777-7777-4777-8777-777777777777",
      sortOrder: 1,
      questionText: "Bạn có sẵn sàng làm Hybrid tại TP.HCM không?",
      answerType: "yes_no",
      optionsJson: null,
      isRequired: true,
      isKnockout: true,
    },
    {
      id: "88888888-8888-4888-8888-888888888888",
      sortOrder: 2,
      questionText: "Số năm kinh nghiệm làm việc với TypeScript?",
      answerType: "number",
      optionsJson: null,
      isRequired: true,
      isKnockout: false,
    },
  ];

  it("requires PDPL consent and blocked-company confirmation warning when target company is blocked", async () => {
    const onSubmitApplication = vi.fn().mockResolvedValue({
      ok: true as const,
      data: {
        applicationId: "99999999-9999-4999-8999-999999999999",
        jobId: "44444444-4444-4444-8444-444444444444",
        jobSlug: "senior-fullstack-engineer",
        organizationId: "55555555-5555-4555-8555-555555555555",
        cvVersionNo: 1,
        knockoutFailed: false,
      },
    });

    const { container } = render(
      <ApplyJobDrawer
        jobId="44444444-4444-4444-8444-444444444444"
        jobTitle="Senior Fullstack Engineer"
        organizationName="TechViet Labs"
        screeningQuestions={screeningQuestions}
        applyContext={createApplyContext({
          isBlockedCompany: true,
          blockedByReason: "domain",
          blockedMatchedDomain: "techviet.vn",
        })}
        open={true}
        onOpenChange={vi.fn()}
        onSubmitApplication={onSubmitApplication}
      />,
    );

    // Blocked company warning banner is displayed
    expect(
      screen.getByText(/Bạn đang chặn công ty này trong cài đặt Riêng tư/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/@techviet\.vn/i)).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Xác nhận nộp hồ sơ/i });
    expect(submitBtn).toBeDisabled();

    // Tick PDPL consent only — still disabled because blocked company confirmation is unticked
    const pdplCheckbox = screen.getByLabelText(/Luật 91\/2025\/QH15/i);
    fireEvent.click(pdplCheckbox);
    expect(submitBtn).toBeDisabled();

    // Tick blocked company confirmation — now enabled
    const blockedCheckbox = screen.getByLabelText(/vẫn muốn nộp hồ sơ vào công ty đang bị chặn/i);
    fireEvent.click(blockedCheckbox);
    expect(submitBtn).toBeEnabled();

    // Answer screening questions & submit
    fireEvent.click(screen.getByLabelText("Có"));
    fireEvent.change(screen.getByPlaceholderText("Nhập số..."), {
      target: { value: "5" },
    });

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSubmitApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          jobId: "44444444-4444-4444-8444-444444444444",
          cvId: SAMPLE_CV_1.id,
          pdplConsent: true,
          confirmApplyToBlockedCompany: true,
        }),
      );
    });

    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });
});

describe("ApplicationTimelineView", () => {
  it("enables In-Place CV Swap in applied stage and shows snapshot download link & Soft Withdraw cooldown dialog", () => {
    const app = createApplicationDetail({
      lifecycleState: "active",
      currentStageType: "applied",
      currentStageName: "Đã nộp",
    });

    const { container } = render(
      <ApplicationTimelineView application={app} availableCvs={[SAMPLE_CV_2]} />,
    );

    // Snapshot download link & version badge
    expect(screen.getByText("v1")).toBeInTheDocument();
    const downloadLink = screen.getByRole("link", { name: /Xem bản CV đã nộp/i });
    expect(downloadLink).toHaveAttribute(
      "href",
      `/api/candidate/applications/${app.id}/cv`,
    );

    // Swap CV enabled in applied stage
    const swapBtn = screen.getByRole("button", { name: /Cập nhật CV mới/i });
    expect(swapBtn).toBeEnabled();

    // Soft Withdraw opens dialog with 30-day cooldown notice
    const withdrawBtn = screen.getByRole("button", { name: /Rút hồ sơ/i });
    fireEvent.click(withdrawBtn);
    expect(screen.getByText(/chờ 30 ngày/i)).toBeInTheDocument();

    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });

  it("disables In-Place CV Swap once application moves to screening stage", () => {
    const app = createApplicationDetail({
      lifecycleState: "active",
      currentStageType: "screening",
      currentStageName: "Sàng lọc CV",
      canSwapCv: false,
    });

    const { container } = render(
      <ApplicationTimelineView application={app} availableCvs={[SAMPLE_CV_2]} />,
    );

    const swapBtn = screen.getByRole("button", { name: /Cập nhật CV mới/i });
    expect(swapBtn).toBeDisabled();
    expect(
      screen.getByText(/Hồ sơ đã chuyển sang bước tiếp theo nên không thể đổi CV/i),
    ).toBeInTheDocument();

    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });
});

describe("JobAlertForm", () => {
  it("submits guest email and frequency cleanly with zero emojis", async () => {
    const onSubmitAlert = vi.fn().mockResolvedValue({
      ok: true as const,
      data: {
        id: "alert-1",
        email: "guest@example.com",
        frequency: "weekly" as const,
        isActive: true,
        unsubscribeToken: "tok",
      },
    });

    const { container } = render(
      <JobAlertForm
        compact
        isSignedIn={false}
        filters={{ q: "Next.js", skills: ["typescript"] }}
        onSubmitAlert={onSubmitAlert}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Email nhận thông báo/i), {
      target: { value: "guest@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Tần suất gửi/i), {
      target: { value: "weekly" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Đăng ký nhận tin/i }));

    await waitFor(() => {
      expect(onSubmitAlert).toHaveBeenCalledWith({
        email: "guest@example.com",
        frequency: "weekly",
        filters: { q: "Next.js", skills: ["typescript"] },
      });
    });

    expect(
      await screen.findByText(/Đã đăng ký Job Alert thành công/i),
    ).toBeInTheDocument();
    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });
});
