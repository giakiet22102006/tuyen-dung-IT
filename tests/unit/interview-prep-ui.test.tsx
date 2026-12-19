import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { CandidateInterviewPrepResult } from "@/features/ai/interview-prep";
import { ApplicationTimelineView } from "@/features/applications/components/application-timeline-view";
import { CandidateInterviewPrepCard } from "@/features/applications/components/candidate-interview-prep-card";
import type { CandidateApplicationDetail } from "@/features/applications/queries";
import type { CandidateInterviewRoundItem } from "@/features/ats/scheduling/schemas";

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

const SAMPLE_PREP_RESULT: CandidateInterviewPrepResult = {
  roundSummary:
    "Vòng Phỏng vấn Kỹ thuật tập trung vào TypeScript, PostgreSQL và kiến trúc hệ thống chịu lỗi.",
  focusAreas: [
    {
      topic: "Tối ưu truy vấn PostgreSQL",
      tag: "strength",
      rationale: "Kinh nghiệm xử lý index và transaction đã có trong CV.",
    },
    {
      topic: "Nền tảng Kubernetes",
      tag: "gap",
      rationale: "Kỹ năng bắt buộc chưa nêu rõ trong CV, cần ôn kỹ Pod & Probes.",
    },
    {
      topic: "Thiết kế API TypeScript",
      tag: "strength",
      rationale: "Thế mạnh cốt lõi phù hợp vị trí Senior.",
    },
  ],
  practiceQuestions: [
    {
      question: "Câu 1: Bạn tối ưu truy vấn PostgreSQL chậm như thế nào?",
      whyAsked: "Kiểm tra kỹ năng đọc EXPLAIN ANALYZE.",
      answerFramework: "Dùng STAR kèm chỉ số latency trước/sau.",
      pitfallToAvoid: "Không nhắc chi phí ghi của index.",
    },
    {
      question: "Câu 2: Phân biệt readinessProbe và livenessProbe trong Kubernetes?",
      whyAsked: "Đánh giá hiểu biết vận hành container.",
      answerFramework: "So sánh hành vi cắt traffic và restart container.",
      pitfallToAvoid: "Nhầm lẫn mục đích hai probe.",
    },
    {
      question: "Câu 3: Thiết kế API idempotent cho thanh toán như thế nào?",
      whyAsked: "Kiểm tra tư duy chịu lỗi ở cấp bậc Senior.",
      answerFramework: "Idempotency key + unique constraint + transaction.",
      pitfallToAvoid: "Chỉ lưu trạng thái trên bộ nhớ tiến trình.",
    },
    {
      question: "Câu 4: Kể một sự cố production bạn từng điều tra root-cause?",
      whyAsked: "Kiểm tra năng lực debugging có hệ thống.",
      answerFramework: "Khoanh vùng lỗi -> nguyên nhân gốc -> chống regression.",
      pitfallToAvoid: "Chỉ nêu giải pháp vá tạm.",
    },
    {
      question: "Câu 5: Cách bạn giải quyết bất đồng kỹ thuật trong team?",
      whyAsked: "Đánh giá giao tiếp và văn hóa làm việc nhóm.",
      answerFramework: "Dùng benchmark và trade-off khách quan.",
      pitfallToAvoid: "Tranh luận cảm tính thiếu dữ liệu.",
    },
  ],
  questionsToAskInterviewer: [
    "Ưu tiên kỹ thuật lớn nhất của team trong 6 tháng tới là gì?",
    "Quy trình review code và testing hiện tại ra sao?",
    "Kỳ vọng cho vị trí này sau 90 ngày đầu là gì?",
  ],
  preparationChecklist: [
    "Kiểm tra mạng, camera và micro trước 15 phút.",
    "Ôn lại 2 dự án nổi bật nhất trong CV.",
    "Ôn kiến thức nền tảng Kubernetes.",
    "Chuẩn bị sẵn 3 câu hỏi cho hội đồng.",
  ],
  source: "gemini",
  modelName: "gemini-4-hydrogen",
  roundTitle: "Vòng 1 — Phỏng vấn Kỹ thuật",
  redactedPiiApplied: true,
};

function createApplicationDetail(
  overrides: Partial<CandidateApplicationDetail> = {},
): CandidateApplicationDetail {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    jobId: "44444444-4444-4444-8444-444444444444",
    jobSlug: "senior-backend-engineer",
    jobTitle: "Senior Backend Engineer",
    jobLevel: "senior",
    jobWorkingForm: "hybrid",
    jobCitySlug: "ho-chi-minh",
    salarySummary: "45 – 65 triệu (Gross)",
    organizationId: "55555555-5555-4555-8555-555555555555",
    organizationName: "TechViet Labs",
    organizationSlug: "techviet-labs",
    organizationLogoUrl: null,
    source: "direct_apply",
    lifecycleState: "active",
    currentStageId: "stage-interview",
    currentStageName: "Phỏng vấn kỹ thuật",
    currentStageType: "interview",
    cvSourceId: "11111111-1111-4111-8111-111111111111",
    cvVersionNo: 1,
    cvSnapshotFilename: "backend-senior.pdf",
    hasCvSnapshot: true,
    cvSnapshotDownloadUrl: "/api/candidate/applications/66666666-6666-4666-8666-666666666666/cv",
    coverLetter: null,
    cvRetentionConsent: false,
    knockoutFailed: false,
    firstViewedAt: null,
    firstRespondedAt: null,
    rejectionReasonCode: null,
    rejectionNotePlain: null,
    closedAt: null,
    createdAt: new Date("2026-06-10T08:00:00Z"),
    updatedAt: new Date("2026-06-10T08:00:00Z"),
    canSwapCv: false,
    canWithdraw: true,
    latestEventType: "interview_invited",
    latestEventAt: new Date("2026-06-11T08:00:00Z"),
    screeningAnswers: [],
    events: [
      {
        id: "ev-1",
        eventType: "application_submitted",
        visibility: "candidate_visible",
        payloadJson: { cvLabel: "Backend Senior" },
        createdAt: new Date("2026-06-10T08:00:00Z"),
      },
    ],
    ...overrides,
  };
}

function createRound(
  status: CandidateInterviewRoundItem["status"],
  idSuffix = "1",
): CandidateInterviewRoundItem {
  return {
    id: `77777777-7777-4777-8777-77777777777${idSuffix}`,
    applicationId: "66666666-6666-4666-8666-666666666666",
    roundNumber: 1,
    title: "Vòng 1 — Phỏng vấn Kỹ thuật",
    locationType: "online",
    meetingLink: null,
    locationAddress: null,
    notesPlain: null,
    status,
    scheduledStartAt: null,
    scheduledEndAt: null,
    icsUid: "ics-test-round@vnitjobs.me",
    icsSequence: 0,
    minNoticeHours: 4,
    invitationExpiresAt: null,
    interviewers: [],
    slotOptions: [],
    createdAt: new Date("2026-06-11T08:00:00Z"),
  };
}

describe("CandidateInterviewPrepCard & ApplicationTimelineView visibility", () => {
  it("shows interview prep card when active and in interview stage, and hides when applied or rejected or only cancelled/expired rounds", () => {
    // 1. Active + interview stage -> visible
    const { rerender } = render(
      <ApplicationTimelineView
        application={createApplicationDetail({
          lifecycleState: "active",
          currentStageType: "interview",
        })}
        availableCvs={[]}
      />,
    );
    expect(screen.getByText("Bộ ôn tập phỏng vấn cá nhân hóa (AI)")).toBeInTheDocument();

    // 2. Active + applied stage with no rounds -> hidden
    rerender(
      <ApplicationTimelineView
        application={createApplicationDetail({
          lifecycleState: "active",
          currentStageType: "applied",
        })}
        availableCvs={[]}
      />,
    );
    expect(screen.queryByText("Bộ ôn tập phỏng vấn cá nhân hóa (AI)")).not.toBeInTheDocument();

    // 3. Active + applied stage with only cancelled/expired rounds -> hidden
    rerender(
      <ApplicationTimelineView
        application={createApplicationDetail({
          lifecycleState: "active",
          currentStageType: "applied",
        })}
        availableCvs={[]}
        interviewRounds={[createRound("cancelled", "1"), createRound("expired", "2")]}
      />,
    );
    expect(screen.queryByText("Bộ ôn tập phỏng vấn cá nhân hóa (AI)")).not.toBeInTheDocument();

    // 4. Active + screening stage with scheduled round -> visible
    rerender(
      <ApplicationTimelineView
        application={createApplicationDetail({
          lifecycleState: "active",
          currentStageType: "screening",
        })}
        availableCvs={[]}
        interviewRounds={[createRound("scheduled", "3")]}
      />,
    );
    expect(screen.getByText("Bộ ôn tập phỏng vấn cá nhân hóa (AI)")).toBeInTheDocument();

    // 5. Rejected even with interview stage + scheduled round -> hidden (fresh mount)
    cleanup();
    render(
      <ApplicationTimelineView
        application={createApplicationDetail({
          lifecycleState: "rejected",
          currentStageType: "interview",
        })}
        availableCvs={[]}
        interviewRounds={[createRound("scheduled", "4")]}
      />,
    );
    expect(screen.queryByText("Bộ ôn tập phỏng vấn cá nhân hóa (AI)")).not.toBeInTheDocument();
  });

  it("requires PDPL opt-in checkbox when initialHasAiConsent is false, generates prep kit, and supports non-exclusive native <details> accordion with no headings inside <summary>", async () => {
    const onGeneratePrep = vi.fn().mockResolvedValue({
      ok: true as const,
      data: SAMPLE_PREP_RESULT,
    });

    const { container } = render(
      <CandidateInterviewPrepCard
        applicationId="66666666-6666-4666-8666-666666666666"
        initialHasAiConsent={false}
        onGeneratePrep={onGeneratePrep}
      />,
    );

    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).not.toBeChecked();

    const generateBtn = screen.getByRole("button", { name: /Tạo bộ ôn tập phỏng vấn AI/i });
    expect(generateBtn).toBeDisabled();

    fireEvent.click(checkbox);
    expect(generateBtn).toBeEnabled();

    fireEvent.click(generateBtn);

    await waitFor(() => {
      expect(onGeneratePrep).toHaveBeenCalledWith({
        applicationId: "66666666-6666-4666-8666-666666666666",
        grantAiConsentNow: true,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(SAMPLE_PREP_RESULT.roundSummary)).toBeInTheDocument();
    });

    // Verify native <details> & <summary> structure (5 practice questions)
    const detailsElements = Array.from(container.querySelectorAll("details"));
    expect(detailsElements).toHaveLength(5);

    for (const detailsEl of detailsElements) {
      const summaryEl = detailsEl.querySelector("summary");
      expect(summaryEl).not.toBeNull();
      // Accessibility rule: NO heading tags inside <summary>
      expect(summaryEl?.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
    }

    // Non-exclusive accordion: open multiple <details> simultaneously
    detailsElements[0]!.open = true;
    detailsElements[1]!.open = true;
    expect(detailsElements[0]!.open).toBe(true);
    expect(detailsElements[1]!.open).toBe(true);

    // Zero emojis across rendered UI
    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });

  it("shows Retry AI button when displaying a deterministic fallback prep kit", async () => {
    const fallbackPrep: CandidateInterviewPrepResult = {
      ...SAMPLE_PREP_RESULT,
      source: "deterministic_fallback",
      modelName: "deterministic-interview-prep-v1",
    };

    const onGeneratePrep = vi.fn().mockResolvedValue({
      ok: true as const,
      data: SAMPLE_PREP_RESULT,
    });

    render(
      <CandidateInterviewPrepCard
        applicationId="66666666-6666-4666-8666-666666666666"
        initialPrep={fallbackPrep}
        initialHasAiConsent={true}
        onGeneratePrep={onGeneratePrep}
      />,
    );

    expect(screen.getByText("Phân tích tất định")).toBeInTheDocument();
    const retryBtn = screen.getByRole("button", { name: /Thử lại bằng AI/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(onGeneratePrep).toHaveBeenCalledWith({
        applicationId: "66666666-6666-4666-8666-666666666666",
        grantAiConsentNow: false,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Gemini AI")).toBeInTheDocument();
    });
  });
});
