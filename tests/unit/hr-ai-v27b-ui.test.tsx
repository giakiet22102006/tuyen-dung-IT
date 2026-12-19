import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SuggestedKnockoutQuestion } from "@/features/ai/jd-assistant";
import type { WorkspaceApplicationDetail } from "@/features/ats/applicants/queries";
import { AtsCvPane } from "@/features/ats/components/ats-cv-pane";
import { SendTalentInviteDialog } from "@/features/talent-pool/components/send-talent-invite-dialog";
import type { AnonymizedTalentCard } from "@/features/talent-pool/schemas";
import { JobForm } from "@/features/workspace/jobs/components/job-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const mockGenerateJdFromBulletsAction = vi.fn();
const mockLintJdQualityAction = vi.fn();
const mockSuggestKnockoutQuestionsAction = vi.fn();

vi.mock("@/features/ai/jd-assistant-actions", () => ({
  generateJdFromBulletsAction: (...args: unknown[]) =>
    mockGenerateJdFromBulletsAction(...args),
  lintJdQualityAction: (...args: unknown[]) => mockLintJdQualityAction(...args),
  suggestKnockoutQuestionsAction: (...args: unknown[]) =>
    mockSuggestKnockoutQuestionsAction(...args),
}));

const mockDraftPoliteRejectionNoteAction = vi.fn();
const mockDraftTalentInviteMessageAction = vi.fn();

vi.mock("@/features/ai/hr-message-drafter-actions", () => ({
  draftPoliteRejectionNoteAction: (...args: unknown[]) =>
    mockDraftPoliteRejectionNoteAction(...args),
  draftTalentInviteMessageAction: (...args: unknown[]) =>
    mockDraftTalentInviteMessageAction(...args),
}));

vi.mock("@/features/ats/components/ats-ai-screening-card", () => ({
  AtsAiScreeningCard: () => <div data-testid="mock-ai-screening-card" />,
}));

vi.mock("@/features/ats/applicants/actions", () => ({
  moveApplicationStageAction: vi.fn(),
  rejectApplicationAction: vi.fn(),
}));

vi.mock("@/features/talent-pool/actions", () => ({
  sendTalentInviteAction: vi.fn(),
}));

vi.mock("@/features/workspace/jobs/actions", () => ({
  createWorkspaceJobAction: vi.fn(),
  publishWorkspaceJobAction: vi.fn(),
  updateWorkspaceJobAction: vi.fn(),
}));

const SAMPLE_KNOCKOUTS: SuggestedKnockoutQuestion[] = [
  {
    questionText: "Bạn có bao nhiêu năm kinh nghiệm làm việc với Go production?",
    answerType: "number",
    options: null,
    isRequired: true,
    isKnockout: true,
    knockoutExpectedAnswer: "4",
    rationale: "Đảm bảo thâm niên tối thiểu 4 năm cho cấp bậc Senior.",
  },
  {
    questionText: "Bạn có thể làm việc Hybrid tại TP.HCM không?",
    answerType: "yes_no",
    options: null,
    isRequired: true,
    isKnockout: true,
    knockoutExpectedAnswer: "yes",
    rationale: "Đảm bảo hình thức làm việc phù hợp team.",
  },
  {
    questionText: "Bạn có thể bắt đầu nhận việc trong khung thời gian nào?",
    answerType: "single_choice",
    options: ["Trong vòng 30 ngày", "Từ 31 đến 45 ngày", "Trên 45 ngày"],
    isRequired: true,
    isKnockout: true,
    knockoutExpectedAnswer: "Trong vòng 30 ngày",
    rationale: "Khớp tiến độ dự án.",
  },
];

const SAMPLE_APPLICATION: WorkspaceApplicationDetail = {
  id: "44444444-4444-4444-8444-444444444444",
  jobId: "33333333-3333-4333-8333-333333333333",
  jobTitle: "Senior Go Backend Engineer",
  jobSlug: "senior-go-backend-engineer",
  jobStatus: "published",
  jobHeadcount: 2,
  jobHiredCount: 0,
  organizationId: "11111111-1111-4111-8111-111111111111",
  organizationSlug: "techviet-labs",
  source: "direct_apply",
  lifecycleState: "active",
  currentStageId: "stage-1",
  currentStageName: "Sàng lọc CV",
  currentStageType: "screening",
  cvVersionNo: 1,
  cvSnapshotFilename: null,
  hasCvSnapshot: false,
  cvSnapshotUrl: null,
  cvPurgedAt: null,
  coverLetter: null,
  knockoutFailed: false,
  cvRetentionConsent: false,
  firstViewedAt: null,
  firstRespondedAt: null,
  rejectionReasonCode: null,
  rejectionReasonLabel: null,
  rejectionNotePlain: null,
  closedAt: null,
  createdAt: new Date("2026-06-01T08:00:00Z"),
  updatedAt: new Date("2026-06-01T08:00:00Z"),
  candidate: {
    userId: "22222222-2222-4222-8222-222222222222",
    name: "Trần Minh Quân",
    email: "quan@example.com",
    phone: "0909111222",
    avatarUrl: null,
    headline: "Senior Go Engineer",
    level: "senior",
    yearsOfExperience: 5,
    bio: null,
    githubUrl: null,
    linkedinUrl: null,
    portfolioUrl: null,
    preferredCitySlug: "ho-chi-minh",
    preferredWorkingForm: "hybrid",
    expectedSalaryVndGross: 50_000_000,
    noticePeriod: "30 days",
    profileCompletenessScore: 85,
  },
  stages: [
    { id: "stage-1", name: "Sàng lọc CV", stageType: "screening", sortOrder: 1, isSystemLocked: false },
    { id: "stage-2", name: "Phỏng vấn kỹ thuật", stageType: "interview", sortOrder: 2, isSystemLocked: false },
  ],
  screeningAnswers: [],
  timeline: [],
  interviewRounds: [],
  offers: [],
  chat: {
    messageCount: 0,
    unreadFromCandidateCount: 0,
    lastMessageAt: null,
    isReadOnly: false,
    readOnlyAfter: null,
    canSendMessage: true,
  },
  permissions: {
    canMoveStage: true,
    canReject: true,
    canAddInternalNote: true,
    canExportCsv: true,
  },
};

const SAMPLE_TALENT_CARD: AnonymizedTalentCard = {
  candidateId: "55555555-5555-4555-8555-555555555555",
  anonymizedLabel: "Ứng viên #A1B2C3",
  headline: "Senior Go & PostgreSQL Engineer",
  level: "senior",
  yearsOfExperience: 5,
  bioSummary: "5 năm phát triển microservice Go/PostgreSQL.",
  expectedSalaryVndGross: 55_000_000,
  preferredCitySlug: "ho-chi-minh",
  preferredWorkingForm: "hybrid",
  noticePeriod: "30 ngày",
  profileCompletenessScore: 90,
  updatedAt: new Date("2026-06-01T08:00:00Z"),
  skills: [
    { slug: "go", name: "Go", level: "expert", years: 5 },
    { slug: "postgresql", name: "PostgreSQL", level: "advanced", years: 4 },
  ],
  orgInviteState: {
    status: null,
    inviteId: null,
    cooldownUntil: null,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("Feature 3 UI — Knockout Questions in JobForm & AiJdAssistantPanel", () => {
  it("appends single and all AI knockout questions into JobForm with deduplication and preserves existing questions", async () => {
    mockSuggestKnockoutQuestionsAction.mockResolvedValueOnce({
      ok: true,
      data: {
        questions: SAMPLE_KNOCKOUTS,
        source: "gemini",
      },
    });

    render(
      <JobForm
        orgSlug="techviet-labs"
        mode="create"
        skillsCatalog={[
          { id: "s-1", name: "Go", canonicalSlug: "go", category: "language" },
          { id: "s-2", name: "PostgreSQL", canonicalSlug: "postgresql", category: "database" },
        ]}
      />
    );

    // Fill job title
    fireEvent.change(screen.getByLabelText(/Tiêu đề công việc/i), {
      target: { value: "Senior Go Backend Engineer" },
    });

    // Add 1 manual question first to verify existing questions are preserved
    fireEvent.click(screen.getByRole("button", { name: /Thêm câu hỏi/i }));
    const existingInput = screen.getByLabelText(/Nội dung câu hỏi/i);
    fireEvent.change(existingInput, {
      target: { value: "Bạn có thể làm việc Hybrid tại TP.HCM không?" },
    });

    // Click standalone "Gợi ý câu hỏi Knockout (AI)"
    fireEvent.click(screen.getByRole("button", { name: /Gợi ý câu hỏi Knockout \(AI\)/i }));

    const knockoutPreview = await screen.findByTestId("ai-jd-knockout-preview");
    expect(knockoutPreview).toHaveTextContent(/Go production/i);
    expect(screen.getByTestId("ai-jd-knockout-source-badge")).toHaveTextContent("Gemini AI");

    // Pre-existing manual question (#2 Hybrid) should immediately render disabled "Đã thêm"
    const alreadyAddedInitially = screen.getAllByRole("button", { name: /^Đã thêm$/i });
    expect(alreadyAddedInitially).toHaveLength(1);
    expect(alreadyAddedInitially[0]).toBeDisabled();

    // Append 1 question (#1 Go)
    const addOneButtons = screen.getAllByRole("button", { name: /\+ Thêm câu này/i });
    expect(addOneButtons).toHaveLength(2);
    fireEvent.click(addOneButtons[0]!);
    expect(screen.getByTestId("ai-jd-knockout-notice")).toHaveTextContent(
      "Đã thêm 1 câu hỏi vào danh sách sàng lọc."
    );
    expect(screen.getAllByRole("button", { name: /^Đã thêm$/i })).toHaveLength(2);

    // Append all remaining (should dedupe both the existing manual question and the 1 just added -> adds only 1 more!)
    fireEvent.click(screen.getByRole("button", { name: /\+ Thêm tất cả/i }));
    expect(screen.getByTestId("ai-jd-knockout-notice")).toHaveTextContent(
      "Đã thêm 1 câu hỏi vào danh sách sàng lọc."
    );
    expect(screen.getAllByRole("button", { name: /^Đã thêm$/i })).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Đã thêm tất cả/i })).toBeDisabled();

    // Total questions in JobForm = 1 manual + 2 unique AI = 3
    expect(screen.getByText("Câu hỏi #1")).toBeInTheDocument();
    expect(screen.getByText("Câu hỏi #2")).toBeInTheDocument();
    expect(screen.getByText("Câu hỏi #3")).toBeInTheDocument();
    expect(screen.queryByText("Câu hỏi #4")).toBeNull();
  });

  it("respects the 15-question cap when appending AI knockout questions", async () => {
    mockSuggestKnockoutQuestionsAction.mockResolvedValueOnce({
      ok: true,
      data: {
        questions: SAMPLE_KNOCKOUTS,
        source: "deterministic_fallback",
      },
    });

    const initialQuestions = Array.from({ length: 14 }, (_, idx) => ({
      id: `existing-${idx}`,
      questionText: `Câu hỏi có sẵn số ${idx + 1}`,
      answerType: "yes_no" as const,
      options: null,
      isRequired: true,
      isKnockout: false,
      knockoutExpectedAnswer: null,
      sortOrder: idx,
    }));

    render(
      <JobForm
        orgSlug="techviet-labs"
        mode="edit"
        skillsCatalog={[]}
        initialJob={{
          id: "job-1",
          slug: "senior-go",
          title: "Senior Go Backend Engineer",
          level: "senior",
          workingForm: "hybrid",
          citySlug: "ho-chi-minh",
          address: null,
          salaryCurrency: "VND",
          salaryType: "gross",
          salaryMin: 40_000_000,
          salaryMax: 60_000_000,
          isNegotiable: false,
          benefits: [],
          descriptionHtml: "<p>Mô tả công việc đầy đủ cho vị trí Senior Go Backend.</p>",
          headcount: 1,
          hiredCount: 0,
          deadlineAt: null,
          status: "draft",
          pausedByEmployer: false,
          moderationReason: null,
          publishedAt: null,
          firstPublishedAt: null,
          viewsCount: 0,
          applicationsCount: 0,
          roleEditLocked: false,
          mustHaveSkillIds: [],
          niceToHaveSkillIds: [],
          screeningQuestions: initialQuestions,
          createdAt: new Date(),
          updatedAt: new Date(),
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Gợi ý câu hỏi Knockout \(AI\)/i }));
    await screen.findByTestId("ai-jd-knockout-preview");

    // 14 existing + 3 suggested -> only 1 can be added (cap 15)
    fireEvent.click(screen.getByRole("button", { name: /\+ Thêm tất cả/i }));
    expect(screen.getByTestId("ai-jd-knockout-notice")).toHaveTextContent(
      "Đã thêm 1 câu hỏi vào danh sách sàng lọc."
    );
    expect(screen.getByText("Câu hỏi #15")).toBeInTheDocument();
    expect(screen.queryByText("Câu hỏi #16")).toBeNull();
  });
});

describe("Feature 4 UI — ATS Reject Dialog & Talent Invite AI Drafter", () => {
  it("prompts for reason first, drafts polite rejection note, allows editing and 1-step Undo in AtsCvPane", async () => {
    mockDraftPoliteRejectionNoteAction.mockResolvedValueOnce({
      ok: true,
      data: {
        messagePlain:
          "Chào bạn, cảm ơn bạn đã ứng tuyển Senior Go Backend Engineer tại TechViet Labs.",
        source: "gemini",
        redactedPiiApplied: true,
      },
    });

    render(
      <AtsCvPane
        orgSlug="techviet-labs"
        memberRole="recruiter"
        application={SAMPLE_APPLICATION}
        onApplicationMutated={vi.fn()}
      />
    );

    // Open Reject Dialog
    fireEvent.click(screen.getByRole("button", { name: /Từ chối hồ sơ/i }));

    // Click draft without selecting reason -> inline hint
    fireEvent.click(screen.getByRole("button", { name: /Soạn nháp AI/i }));
    expect(screen.getByTestId("reject-draft-reason-hint")).toHaveTextContent(
      /Chọn lý do từ chối trước/i
    );
    expect(mockDraftPoliteRejectionNoteAction).not.toHaveBeenCalled();

    // Type manual note, select reason + tone, then draft AI
    const noteTextarea = document.getElementById("reject-note-textarea") as HTMLTextAreaElement;
    expect(noteTextarea).not.toBeNull();
    fireEvent.change(noteTextarea, { target: { value: "Ghi chú nháp ban đầu của HR" } });
    fireEvent.change(screen.getByLabelText(/Lý do từ chối/i), {
      target: { value: "skills_mismatch" },
    });
    fireEvent.change(screen.getByLabelText(/Giọng văn soạn nháp từ chối/i), {
      target: { value: "constructive" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Soạn nháp AI/i }));

    await waitFor(() => {
      expect(noteTextarea.value).toContain("Chào bạn, cảm ơn bạn đã ứng tuyển");
    });
    expect(screen.getByTestId("reject-draft-source-badge")).toHaveTextContent("Gemini AI");
    expect(mockDraftPoliteRejectionNoteAction).toHaveBeenCalledWith("techviet-labs", {
      applicationId: SAMPLE_APPLICATION.id,
      rejectionReasonCode: "skills_mismatch",
      tone: "constructive",
      hrHint: "Ghi chú nháp ban đầu của HR",
    });

    // 1-step Undo restores previous manual text
    fireEvent.click(screen.getByRole("button", { name: /Hoàn tác/i }));
    expect(noteTextarea.value).toBe("Ghi chú nháp ban đầu của HR");
  });

  it("drafts anonymous talent invite message with tone selector and 1-step Undo in SendTalentInviteDialog", async () => {
    mockDraftTalentInviteMessageAction.mockResolvedValueOnce({
      ok: true,
      data: {
        messagePlain:
          "Chào bạn, TechViet Labs rất ấn tượng với kinh nghiệm Go và PostgreSQL của bạn.",
        source: "deterministic_fallback",
        redactedPiiApplied: true,
      },
    });

    render(
      <SendTalentInviteDialog
        orgSlug="techviet-labs"
        open={true}
        onOpenChange={vi.fn()}
        candidate={SAMPLE_TALENT_CARD}
        activeJobs={[
          {
            id: "66666666-6666-4666-8666-666666666666",
            title: "Senior Go Backend Engineer",
            level: "senior",
            workingForm: "hybrid",
            citySlug: "ho-chi-minh",
          },
        ]}
        dailyQuota={{ used: 2, cap: 10, remaining: 8 }}
      />
    );

    const textarea = screen.getByLabelText(/Lời nhắn ngắn gọn tới ứng viên/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Nháp tay ban đầu" } });
    fireEvent.change(screen.getByLabelText(/Giọng văn lời mời AI/i), {
      target: { value: "executive" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Soạn nháp AI/i }));

    await waitFor(() => {
      expect(textarea.value).toContain("Chào bạn, TechViet Labs rất ấn tượng");
    });
    expect(screen.getByTestId("invite-draft-source-badge")).toHaveTextContent("Bản mẫu tất định");
    expect(mockDraftTalentInviteMessageAction).toHaveBeenCalledWith("techviet-labs", {
      candidateUserId: SAMPLE_TALENT_CARD.candidateId,
      jobId: "66666666-6666-4666-8666-666666666666",
      tone: "executive",
    });

    // Editable after AI draft
    fireEvent.change(textarea, { target: { value: `${textarea.value} Hẹn gặp bạn!` } });
    expect(textarea.value).toContain("Hẹn gặp bạn!");

    // 1-step Undo restores previous manual text
    fireEvent.click(screen.getByRole("button", { name: /Hoàn tác/i }));
    expect(textarea.value).toBe("Nháp tay ban đầu");
  });
});
