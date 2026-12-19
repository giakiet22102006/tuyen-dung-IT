import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import type {
  JobPipelineStageWithCount,
  WorkspaceApplicantListItem,
  WorkspaceApplicationDetail,
  WorkspaceAtsJobSummary,
} from "@/features/ats/applicants/queries";
import { AtsAiScreeningCard } from "@/features/ats/components/ats-ai-screening-card";
import { AtsWorkspace, type AtsWorkspaceProps } from "@/features/ats/components/ats-workspace";
import type { ApplicationMessagesThreadResult } from "@/features/ats/messages/schemas";
import type { OfferDto } from "@/features/ats/offers/schemas";
import type { AssignableOrgMemberItem, JobPipelineStageItem } from "@/features/ats/pipeline/service";
import type { InterviewRoundItem } from "@/features/ats/scheduling/schemas";
import type { ApplicationScorecardsSummary } from "@/features/ats/scorecards/schemas";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

const mockMoveStageAction = vi.fn();
const mockRejectAction = vi.fn();
const mockAddNoteAction = vi.fn();
const mockMarkViewedAction = vi.fn();

vi.mock("@/features/ats/applicants/actions", () => ({
  moveApplicationStageAction: (...args: unknown[]) => mockMoveStageAction(...args),
  rejectApplicationAction: (...args: unknown[]) => mockRejectAction(...args),
  addApplicationInternalNoteAction: (...args: unknown[]) => mockAddNoteAction(...args),
  markApplicationViewedAction: (...args: unknown[]) => mockMarkViewedAction(...args),
}));

const mockSubmitScorecardAction = vi.fn();
const mockGetRoundScorecardsAction = vi.fn();

vi.mock("@/features/ats/scorecards/actions", () => ({
  submitInterviewScorecardAction: (...args: unknown[]) => mockSubmitScorecardAction(...args),
  getRoundScorecardsAction: (...args: unknown[]) => mockGetRoundScorecardsAction(...args),
}));

vi.mock("@/features/ats/scheduling/actions", () => ({
  createInterviewRoundAction: vi.fn(),
  completeInterviewRoundAction: vi.fn(),
  cancelInterviewRoundAction: vi.fn(),
}));

vi.mock("@/features/ats/messages/actions", () => ({
  sendWorkspaceApplicationMessageAction: vi.fn(),
}));

vi.mock("@/features/ats/offers/actions", () => ({
  sendOfferAction: vi.fn(),
  withdrawOfferAction: vi.fn(),
}));

vi.mock("@/features/ats/pipeline/actions", () => ({
  createCustomPipelineStageAction: vi.fn(),
  renamePipelineStageAction: vi.fn(),
  deleteCustomPipelineStageAction: vi.fn(),
  upsertJobCollaboratorAction: vi.fn(),
  removeJobCollaboratorAction: vi.fn(),
}));

vi.mock("@/hooks/use-realtime-channel", () => ({
  useRealtimeChannel: () => ({ mode: "polling", connected: false }),
}));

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

const STAGE_APPLIED_ID = "11111111-1111-4111-8111-111111111111";
const STAGE_TECH_ID = "22222222-2222-4222-8222-222222222222";
const JOB_ID = "33333333-3333-4333-8333-333333333333";
const APP_1_ID = "44444444-4444-4444-8444-444444444444";
const APP_2_ID = "55555555-5555-4555-8555-555555555555";
const ROUND_1_ID = "66666666-6666-4666-8666-666666666666";
const OFFER_1_ID = "77777777-7777-4777-8777-777777777777";

const NOW = new Date("2026-08-20T09:00:00Z");

const SAMPLE_JOBS: WorkspaceAtsJobSummary[] = [
  {
    id: JOB_ID,
    organizationId: "org-1",
    title: "Senior Backend Engineer (Go)",
    slug: "senior-backend-go",
    status: "published",
    level: "senior",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    headcount: 2,
    hiredCount: 0,
    publishedAt: NOW,
    deadlineAt: null,
    createdAt: NOW,
    activeApplicantsCount: 2,
    totalApplicantsCount: 2,
    unviewedApplicantsCount: 0,
    collaboratorRole: null,
  },
];

const SAMPLE_STAGES: JobPipelineStageWithCount[] = [
  {
    id: STAGE_APPLIED_ID,
    name: "Đã nộp",
    stageType: "applied",
    sortOrder: 0,
    isSystemLocked: true,
    applicantCount: 1,
    activeCount: 1,
  },
  {
    id: STAGE_TECH_ID,
    name: "Phỏng vấn Kỹ thuật",
    stageType: "interview",
    sortOrder: 1,
    isSystemLocked: false,
    applicantCount: 1,
    activeCount: 1,
  },
];

const SAMPLE_PIPELINE_STAGES: JobPipelineStageItem[] = SAMPLE_STAGES.map((s) => ({
  id: s.id,
  jobId: JOB_ID,
  name: s.name,
  stageType: s.stageType,
  sortOrder: s.sortOrder,
  isSystemLocked: s.isSystemLocked,
  applicantCount: s.applicantCount,
}));

const SAMPLE_APPLICANTS: WorkspaceApplicantListItem[] = [
  {
    id: APP_1_ID,
    jobId: JOB_ID,
    candidateUserId: "cand-1",
    candidateName: "Nguyễn Minh Khoa",
    candidateEmail: "khoa@example.com",
    candidatePhone: "0901234567",
    candidateAvatarUrl: null,
    candidateHeadline: "Senior Go / Distributed Systems",
    candidateLevel: "senior",
    candidateYearsOfExperience: 6,
    source: "direct_apply",
    lifecycleState: "active",
    currentStageId: STAGE_TECH_ID,
    currentStageName: "Phỏng vấn Kỹ thuật",
    currentStageType: "interview",
    cvVersionNo: 1,
    cvSnapshotFilename: "khoa-cv.pdf",
    hasCvSnapshot: true,
    knockoutFailed: false,
    firstViewedAt: NOW,
    firstRespondedAt: NOW,
    rejectionReasonCode: null,
    closedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    interviewRoundsCount: 1,
    pendingOfferId: OFFER_1_ID,
  },
  {
    id: APP_2_ID,
    jobId: JOB_ID,
    candidateUserId: "cand-2",
    candidateName: "Trần Thị Lan",
    candidateEmail: "lan@example.com",
    candidatePhone: null,
    candidateAvatarUrl: null,
    candidateHeadline: "Backend Developer",
    candidateLevel: "middle",
    candidateYearsOfExperience: 2,
    source: "talent_invite",
    lifecycleState: "active",
    currentStageId: STAGE_APPLIED_ID,
    currentStageName: "Đã nộp",
    currentStageType: "applied",
    cvVersionNo: 1,
    cvSnapshotFilename: "lan-cv.pdf",
    hasCvSnapshot: true,
    knockoutFailed: true,
    firstViewedAt: null,
    firstRespondedAt: null,
    rejectionReasonCode: null,
    closedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    interviewRoundsCount: 0,
    pendingOfferId: null,
  },
];

function createSampleDetail(
  role: AtsWorkspaceProps["memberRole"]
): WorkspaceApplicationDetail {
  const isHr = role !== "hiring_manager";
  return {
    id: APP_1_ID,
    jobId: JOB_ID,
    jobTitle: "Senior Backend Engineer (Go)",
    jobSlug: "senior-backend-go",
    jobStatus: "published",
    jobHeadcount: 2,
    jobHiredCount: 0,
    organizationId: "org-1",
    organizationSlug: "techviet",
    source: "direct_apply",
    lifecycleState: "active",
    currentStageId: STAGE_TECH_ID,
    currentStageName: "Phỏng vấn Kỹ thuật",
    currentStageType: "interview",
    cvVersionNo: 1,
    cvSnapshotFilename: "khoa-cv.pdf",
    hasCvSnapshot: true,
    cvSnapshotUrl: `/api/workspace/techviet/applications/${APP_1_ID}/cv`,
    cvPurgedAt: null,
    coverLetter: "Rất mong muốn đồng hành cùng đội ngũ backend TechViet.",
    knockoutFailed: false,
    cvRetentionConsent: true,
    firstViewedAt: NOW,
    firstRespondedAt: NOW,
    rejectionReasonCode: null,
    rejectionReasonLabel: null,
    rejectionNotePlain: null,
    closedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    candidate: {
      userId: "cand-1",
      name: "Nguyễn Minh Khoa",
      email: "khoa@example.com",
      phone: "0901234567",
      avatarUrl: null,
      headline: "Senior Go / Distributed Systems",
      level: "senior",
      yearsOfExperience: 6,
      bio: null,
      githubUrl: "https://github.com/khoa",
      linkedinUrl: null,
      portfolioUrl: null,
      preferredCitySlug: "ho-chi-minh",
      preferredWorkingForm: "hybrid",
      expectedSalaryVndGross: 55_000_000,
      noticePeriod: "30 ngày",
      profileCompletenessScore: 90,
    },
    stages: SAMPLE_STAGES.map(({ id, name, stageType, sortOrder, isSystemLocked }) => ({
      id,
      name,
      stageType,
      sortOrder,
      isSystemLocked,
    })),
    screeningAnswers: [
      {
        questionId: "q-1",
        questionText: "Bạn có trên 3 năm kinh nghiệm Go?",
        answerType: "yes_no",
        isRequired: true,
        isKnockout: true,
        knockoutExpectedAnswer: "true",
        answer: true,
        passedKnockout: true,
      },
    ],
    timeline: [
      {
        id: "ev-1",
        eventType: "application_submitted",
        visibility: "candidate_visible",
        actorUserId: "cand-1",
        actorName: "Nguyễn Minh Khoa",
        actorEmail: "khoa@example.com",
        payloadJson: null,
        createdAt: NOW,
      },
      {
        id: "ev-2",
        eventType: "internal_note_added",
        visibility: "internal_only",
        actorUserId: "hr-1",
        actorName: "HR TechViet",
        actorEmail: "hr@techviet.vn",
        payloadJson: { notePlain: "CV rất mạnh về Go concurrency." },
        createdAt: NOW,
      },
    ],
    interviewRounds: [],
    offers: [],
    chat: {
      messageCount: 1,
      unreadFromCandidateCount: 0,
      lastMessageAt: NOW,
      isReadOnly: false,
      readOnlyAfter: null,
      canSendMessage: isHr,
    },
    permissions: {
      canMoveStage: isHr,
      canReject: isHr,
      canAddInternalNote: true,
      canExportCsv: role === "owner" || role === "company_admin",
    },
  };
}

const SAMPLE_ROUNDS: InterviewRoundItem[] = [
  {
    id: ROUND_1_ID,
    applicationId: APP_1_ID,
    stageId: STAGE_TECH_ID,
    roundNumber: 1,
    title: "Phỏng vấn Kỹ thuật (Go)",
    locationType: "online",
    meetingLink: "https://meet.google.com/abc-defg-hij",
    locationAddress: null,
    notesPlain: null,
    status: "scheduled",
    scheduledStartAt: new Date("2026-08-25T02:00:00Z"),
    scheduledEndAt: new Date("2026-08-25T03:00:00Z"),
    icsUid: "round-1@vnitjobs.me",
    icsSequence: 1,
    minNoticeHours: 4,
    invitationExpiresAt: null,
    reminder24hSentAt: null,
    reminder2hSentAt: null,
    createdByUserId: "hr-1",
    createdAt: NOW,
    interviewers: [
      {
        userId: "hm-1",
        name: "Lê Kỹ Thuật",
        email: "hm@techviet.vn",
        avatarUrl: null,
      },
    ],
    slotOptions: [],
  },
];

const SAMPLE_OFFERS: OfferDto[] = [
  {
    id: OFFER_1_ID,
    applicationId: APP_1_ID,
    createdByUserId: "hr-1",
    createdByName: "HR TechViet",
    salaryAmount: 55_000_000,
    salaryCurrency: "VND",
    salaryType: "gross",
    salarySummary: "55 triệu (Gross)",
    startDate: new Date("2026-09-15T00:00:00Z"),
    benefitsSummaryPlain: "Thưởng tháng 13, MacBook Pro",
    notesPlain: null,
    status: "pending",
    expiresAt: new Date(Date.now() + 36 * 3_600_000),
    respondedAt: null,
    candidateResponseNote: null,
    createdAt: NOW,
  },
];

const SAMPLE_MEMBERS: AssignableOrgMemberItem[] = [
  {
    userId: "hm-1",
    memberId: "m-1",
    orgRole: "hiring_manager",
    name: "Lê Kỹ Thuật",
    email: "hm@techviet.vn",
    avatarUrl: null,
    workEmail: "hm@techviet.vn",
  },
];

const BLIND_LOCKED_SCORECARDS: ApplicationScorecardsSummary = {
  applicationId: APP_1_ID,
  rounds: [
    {
      roundId: ROUND_1_ID,
      applicationId: APP_1_ID,
      roundNumber: 1,
      roundTitle: "Phỏng vấn Kỹ thuật (Go)",
      myScorecard: null,
      peersLocked: true,
      submittedCount: 1,
      totalInterviewersCount: 2,
      peerScorecards: [],
      averages: null,
    },
  ],
};

const UNLOCKED_SCORECARDS: ApplicationScorecardsSummary = {
  applicationId: APP_1_ID,
  rounds: [
    {
      roundId: ROUND_1_ID,
      applicationId: APP_1_ID,
      roundNumber: 1,
      roundTitle: "Phỏng vấn Kỹ thuật (Go)",
      myScorecard: {
        id: "sc-1",
        interviewRoundId: ROUND_1_ID,
        applicationId: APP_1_ID,
        evaluatorUserId: "hm-1",
        evaluatorName: "Lê Kỹ Thuật",
        evaluatorRole: "hiring_manager",
        technicalScore: 5,
        problemSolvingScore: 4,
        communicationScore: 4,
        cultureFitScore: 5,
        recommendation: "strong_hire",
        strengthsPlain: "Kiến thức hệ thống phân tán xuất sắc",
        concernsPlain: null,
        submittedAt: NOW,
      },
      peersLocked: false,
      submittedCount: 2,
      totalInterviewersCount: 2,
      peerScorecards: [
        {
          id: "sc-2",
          interviewRoundId: ROUND_1_ID,
          applicationId: APP_1_ID,
          evaluatorUserId: "peer-1",
          evaluatorName: "Phạm Đồng Nghiệp",
          evaluatorRole: "recruiter",
          technicalScore: 4,
          problemSolvingScore: 4,
          communicationScore: 5,
          cultureFitScore: 4,
          recommendation: "hire",
          strengthsPlain: "Giao tiếp rõ ràng",
          concernsPlain: "Cần thêm kinh nghiệm K8s",
          submittedAt: NOW,
        },
      ],
      averages: {
        technical: 4.5,
        problemSolving: 4.0,
        communication: 4.5,
        cultureFit: 4.5,
        overall: 4.38,
        totalSubmitted: 2,
        recommendationBreakdown: {
          strong_hire: 1,
          hire: 1,
          lean_no_hire: 0,
          no_hire: 0,
        },
      },
    },
  ],
};

function buildProps(
  overrides: Partial<AtsWorkspaceProps> = {}
): AtsWorkspaceProps {
  const memberRole = overrides.memberRole ?? "owner";
  const isHiringManager = memberRole === "hiring_manager";
  const initialMessages: ApplicationMessagesThreadResult = {
    applicationId: APP_1_ID,
    messages: [
      {
        id: "msg-1",
        applicationId: APP_1_ID,
        senderUserId: "cand-1",
        senderName: "Nguyễn Minh Khoa",
        senderSide: "candidate",
        bodyPlain: "Xin chào anh chị HR!",
        readAt: NOW,
        createdAt: NOW,
      },
    ],
    unreadCount: 0,
    isReadOnly: isHiringManager,
    readOnlyReason: isHiringManager ? "hiring_manager_readonly" : null,
    readOnlyAt: null,
  };

  return {
    orgSlug: "techviet",
    memberRole,
    routeMode: "job-ats",
    jobs: SAMPLE_JOBS,
    activeJob: {
      id: JOB_ID,
      title: "Senior Backend Engineer (Go)",
      headcount: 2,
      hiredCount: 0,
    },
    stagesWithCounts: SAMPLE_STAGES,
    applicants: SAMPLE_APPLICANTS,
    selectedApplication: createSampleDetail(memberRole),
    initialScorecards: BLIND_LOCKED_SCORECARDS,
    initialRounds: SAMPLE_ROUNDS,
    initialMessages,
    initialOffers: SAMPLE_OFFERS,
    pipelineStages: SAMPLE_PIPELINE_STAGES,
    collaborators: [],
    assignableMembers: SAMPLE_MEMBERS,
    openAvailabilitySlots: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetCachedScreeningAndKitAction.mockResolvedValue({
    ok: true,
    data: {
      applicationId: APP_1_ID,
      cvVersionNo: 1,
      cvPurged: false,
      consentRestricted: false,
      summary: null,
      interviewKit: null,
    },
  });
});

afterEach(() => {
  cleanup();
});

describe("AtsWorkspace (3-Pane Mini-ATS UI)", () => {
  it("renders stage counts in tabular-nums and filters applicants by stage and knockout", () => {
    render(<AtsWorkspace {...buildProps({ memberRole: "owner" })} />);

    const allCount = screen.getByTestId("stage-count-all");
    expect(allCount).toHaveTextContent("2");
    expect(allCount.className).not.toContain("font-mono");
    expect(allCount.className).toContain("tabular-nums");

    const techCount = screen.getByTestId(`stage-count-${STAGE_TECH_ID}`);
    expect(techCount).toHaveTextContent("1");
    expect(techCount.className).toContain("tabular-nums");

    // Both applicants visible initially
    expect(screen.getAllByText("Nguyễn Minh Khoa").length).toBeGreaterThan(0);
    expect(screen.getByText("Trần Thị Lan")).toBeInTheDocument();

    // Filter Knockout -> Không đạt
    fireEvent.click(screen.getByRole("button", { name: "Không đạt" }));
    expect(screen.getByText("Trần Thị Lan")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nguyễn Minh Khoa/i })).toBeNull();

    // Owner sees CSV export link and Pipeline button
    const csvLink = screen.getByRole("link", { name: /Xuất CSV/i });
    expect(csvLink).toHaveAttribute(
      "href",
      `/api/workspace/techviet/jobs/${JOB_ID}/export-csv`
    );
    expect(screen.getByRole("button", { name: /Pipeline & Cộng tác viên/i })).toBeInTheDocument();
  });

  it("enforces hiring_manager restricted controls across stage move, reject, chat, offer, and CSV export", () => {
    render(<AtsWorkspace {...buildProps({ memberRole: "hiring_manager" })} />);

    // No CSV export, no Pipeline settings, no Stage move, no Reject button
    expect(screen.queryByRole("link", { name: /Xuất CSV/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Pipeline & Cộng tác viên/i })).toBeNull();
    expect(screen.queryByLabelText(/Chuyển vòng/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Từ chối hồ sơ/i })).toBeNull();

    // Displays clear role notice
    expect(screen.getByTestId("hm-readonly-notice")).toHaveTextContent(
      /Hiring Manager chỉ xem hồ sơ/i
    );

    // Chat tab shows hiring_manager_readonly banner and hides send input/button
    fireEvent.click(screen.getByRole("tab", { name: /Chat 1-1/i }));
    expect(screen.getByTestId("chat-readonly-banner")).toHaveTextContent(
      /Hiring Manager chỉ được xem lịch sử trao đổi/i
    );
    expect(screen.queryByRole("button", { name: /Gửi tin nhắn/i })).toBeNull();

    // Offer tab hides Withdraw Offer and Send Offer controls
    fireEvent.click(screen.getByRole("tab", { name: /Offer/i }));
    expect(screen.queryByRole("button", { name: /Thu hồi Offer/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Gửi Offer/i })).toBeNull();
  });

  it("displays Blind Scorecard lock banner when peersLocked=true and reveals peer scores & tabular-nums averages when unlocked", () => {
    const { rerender } = render(
      <AtsWorkspace
        {...buildProps({
          memberRole: "hiring_manager",
          initialScorecards: BLIND_LOCKED_SCORECARDS,
        })}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: /Scorecard/i }));

    expect(screen.getByTestId("blind-scorecard-lock-banner")).toHaveTextContent(
      /Điểm đồng nghiệp đang bị khóa/i
    );
    expect(screen.queryByTestId("scorecard-unlocked-averages")).toBeNull();
    expect(screen.queryByText("Phạm Đồng Nghiệp")).toBeNull();

    // Now render unlocked view after submission
    rerender(
      <AtsWorkspace
        {...buildProps({
          memberRole: "hiring_manager",
          initialScorecards: UNLOCKED_SCORECARDS,
        })}
      />
    );

    expect(screen.queryByTestId("blind-scorecard-lock-banner")).toBeNull();
    const avgBox = screen.getByTestId("scorecard-unlocked-averages");
    expect(avgBox).toHaveTextContent("4.38/5");
    expect(avgBox.querySelector(".tabular-nums")).not.toBeNull();
    expect(avgBox.querySelector(".font-mono")).toBeNull();
    expect(screen.getByText("Phạm Đồng Nghiệp")).toBeInTheDocument();
  });

  it("validates Reject dialog reason and max 1000-char note before calling rejectApplicationAction", async () => {
    mockRejectAction.mockResolvedValueOnce({
      ok: true,
      data: {
        applicationId: APP_1_ID,
        jobId: JOB_ID,
        lifecycleState: "rejected",
      },
    });

    render(<AtsWorkspace {...buildProps({ memberRole: "recruiter" })} />);

    // Recruiter does NOT see CSV export (owner/company_admin only)
    expect(screen.queryByRole("link", { name: /Xuất CSV/i })).toBeNull();

    // Open Reject dialog
    fireEvent.click(screen.getByRole("button", { name: /Từ chối hồ sơ/i }));

    const dialogSubmitBtn = screen.getAllByRole("button", { name: /Từ chối hồ sơ/i }).at(-1)!;

    // 1. Submit without selecting a reason -> error alert, action NOT called
    fireEvent.click(dialogSubmitBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(/chọn lý do từ chối/i);
    expect(mockRejectAction).not.toHaveBeenCalled();

    // 2. Select valid reason but note > 1000 chars -> error alert, action NOT called
    fireEvent.change(screen.getByLabelText(/Lý do từ chối/i), {
      target: { value: "skills_mismatch" },
    });
    fireEvent.change(screen.getByLabelText(/Ghi chú thêm cho ứng viên/i), {
      target: { value: "a".repeat(1001) },
    });
    fireEvent.click(dialogSubmitBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(/tối đa 1\.000 ký tự/i);
    expect(mockRejectAction).not.toHaveBeenCalled();

    // 3. Valid note -> calls rejectApplicationAction
    fireEvent.change(screen.getByLabelText(/Ghi chú thêm cho ứng viên/i), {
      target: { value: "Cảm ơn bạn đã tham gia ứng tuyển." },
    });
    fireEvent.click(dialogSubmitBtn);

    await waitFor(() => {
      expect(mockRejectAction).toHaveBeenCalledWith("techviet", {
        applicationId: APP_1_ID,
        rejectionReasonCode: "skills_mismatch",
        rejectionNotePlain: "Cảm ơn bạn đã tham gia ứng tuyển.",
      });
    });
  });

  it("renders tabular-nums instant skill-match badges and sorts applicants by best_match vs newest", () => {
    const olderHighMatch: WorkspaceApplicantListItem = {
      ...SAMPLE_APPLICANTS[1]!,
      id: APP_2_ID,
      candidateName: "Trần Thị Lan",
      createdAt: new Date("2026-08-19T09:00:00Z"),
      skillMatch: {
        score: 85,
        mustHaveMatched: 3,
        mustHaveTotal: 3,
        niceToHaveMatched: 1,
        niceToHaveTotal: 2,
        hasSignal: true,
      },
    };
    const newerLowMatch: WorkspaceApplicantListItem = {
      ...SAMPLE_APPLICANTS[0]!,
      id: APP_1_ID,
      candidateName: "Nguyễn Minh Khoa",
      createdAt: new Date("2026-08-20T09:00:00Z"),
      skillMatch: {
        score: 40,
        mustHaveMatched: 1,
        mustHaveTotal: 3,
        niceToHaveMatched: 1,
        niceToHaveTotal: 2,
        hasSignal: true,
      },
    };

    render(
      <AtsWorkspace
        {...buildProps({
          applicants: [newerLowMatch, olderHighMatch],
        })}
      />
    );

    const highBadge = screen.getByTestId(`applicant-skill-match-${APP_2_ID}`);
    expect(highBadge).toHaveTextContent("Khớp 4/5 · 85%");
    expect(highBadge.className).toContain("tabular-nums");

    const lowBadge = screen.getByTestId(`applicant-skill-match-${APP_1_ID}`);
    expect(lowBadge).toHaveTextContent("Khớp 2/5 · 40%");

    const listSection = screen.getByLabelText("Danh sách ứng viên");
    const getApplicantOrder = () =>
      within(listSection)
        .getAllByRole("button")
        .filter((btn) => /Nguyễn Minh Khoa|Trần Thị Lan/.test(btn.textContent ?? ""))
        .map((btn) => (btn.textContent?.includes("Trần Thị Lan") ? "Lan" : "Khoa"));

    // Default sort is "newest" -> Khoa (Aug 20) before Lan (Aug 19)
    expect(getApplicantOrder()).toEqual(["Khoa", "Lan"]);

    // Switch to "Độ khớp cao nhất" -> Lan (85%) before Khoa (40%)
    fireEvent.click(screen.getByRole("button", { name: "Độ khớp cao nhất" }));
    expect(getApplicantOrder()).toEqual(["Lan", "Khoa"]);

    // Switch back to "Mới nhất"
    fireEvent.click(screen.getByRole("button", { name: "Mới nhất" }));
    expect(getApplicantOrder()).toEqual(["Khoa", "Lan"]);
  });
});

describe("AtsAiScreeningCard (PDPL consentRestricted banner & Retry AI)", () => {
  it("immediately shows PDPL consentRestricted banner from cache check and hides Retry AI button", async () => {
    mockGetCachedScreeningAndKitAction.mockResolvedValueOnce({
      ok: true,
      data: {
        applicationId: APP_1_ID,
        cvVersionNo: 1,
        cvPurged: false,
        consentRestricted: true,
        summary: null,
        interviewKit: null,
      },
    });
    mockGenerateScreeningSummaryAction.mockResolvedValueOnce({
      ok: true,
      data: {
        executiveSummary: "Phân tích tất định không gọi LLM.",
        estimatedYears: 5,
        matchedHighlights: ["Go"],
        redFlags: [],
        verdict: "potential_fit",
        source: "deterministic_fallback",
        redactedPiiApplied: true,
        cvVersionNo: 1,
        modelName: "deterministic-screening-v1",
        consentRestricted: true,
      },
    });

    render(
      <AtsAiScreeningCard
        orgSlug="techviet"
        applicationId={APP_1_ID}
        hasCvSnapshot
        cvVersionNo={1}
      />
    );

    expect(await screen.findByTestId("ai-screening-consent-restricted")).toHaveTextContent(
      /Luật PDPL 91\/2025\/QH15/i
    );

    fireEvent.click(screen.getByRole("button", { name: /Tạo tóm tắt 30 giây/i }));
    expect(await screen.findByTestId("ai-screening-summary-result")).toHaveTextContent(
      "Phân tích tất định không gọi LLM."
    );
    expect(screen.queryByTestId("ai-screening-retry-summary")).toBeNull();
  });

  it("shows Retry AI button when fallback occurs with consent granted and retries Gemini on click", async () => {
    mockGetCachedScreeningAndKitAction.mockResolvedValueOnce({
      ok: true,
      data: {
        applicationId: APP_1_ID,
        cvVersionNo: 1,
        cvPurged: false,
        consentRestricted: false,
        summary: null,
        interviewKit: null,
      },
    });
    mockGenerateScreeningSummaryAction
      .mockResolvedValueOnce({
        ok: true,
        data: {
          executiveSummary: "Fallback tạm thời khi Gemini timeout.",
          estimatedYears: 5,
          matchedHighlights: ["Go"],
          redFlags: [],
          verdict: "potential_fit",
          source: "deterministic_fallback",
          redactedPiiApplied: true,
          cvVersionNo: 1,
          modelName: "deterministic-screening-v1",
          consentRestricted: false,
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          executiveSummary: "Tóm tắt trực tiếp từ Gemini AI.",
          estimatedYears: 6,
          matchedHighlights: ["Go", "PostgreSQL"],
          redFlags: [],
          verdict: "strong_fit",
          source: "gemini",
          redactedPiiApplied: true,
          cvVersionNo: 1,
          modelName: "gemini-3.5-flash-lite",
          consentRestricted: false,
        },
      });

    render(
      <AtsAiScreeningCard
        orgSlug="techviet"
        applicationId={APP_1_ID}
        hasCvSnapshot
        cvVersionNo={1}
      />
    );

    await waitFor(() => {
      expect(mockGetCachedScreeningAndKitAction).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId("ai-screening-consent-restricted")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Tạo tóm tắt 30 giây/i }));
    const retryBtn = await screen.findByTestId("ai-screening-retry-summary");
    expect(retryBtn).toHaveTextContent("Thử lại bằng AI");

    fireEvent.click(retryBtn);
    await waitFor(() => {
      expect(screen.getByTestId("ai-screening-summary-result")).toHaveTextContent(
        "Tóm tắt trực tiếp từ Gemini AI."
      );
    });
    expect(screen.queryByTestId("ai-screening-retry-summary")).toBeNull();
  });
});
