import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  CandidateInvitesList,
  type CandidateCvOption,
} from "@/features/talent-pool/components/candidate-invites-list";
import type { ActiveJobOption } from "@/features/talent-pool/components/send-talent-invite-dialog";
import { SentInvitesTable } from "@/features/talent-pool/components/sent-invites-table";
import { TalentPoolExplorer } from "@/features/talent-pool/components/talent-pool-explorer";
import type {
  AnonymizedTalentCard,
  CandidateTalentInviteItem,
  OrgSentTalentInviteItem,
  TalentPoolSearchResult,
} from "@/features/talent-pool/schemas";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

const mockSendTalentInviteAction = vi.fn();
const mockCancelTalentInviteAction = vi.fn();
const mockAcceptTalentInviteAction = vi.fn();
const mockDeclineTalentInviteAction = vi.fn();

vi.mock("@/features/talent-pool/actions", () => ({
  sendTalentInviteAction: (...args: unknown[]) => mockSendTalentInviteAction(...args),
  cancelTalentInviteAction: (...args: unknown[]) => mockCancelTalentInviteAction(...args),
  acceptTalentInviteAction: (...args: unknown[]) => mockAcceptTalentInviteAction(...args),
  declineTalentInviteAction: (...args: unknown[]) => mockDeclineTalentInviteAction(...args),
}));

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const SAMPLE_ACTIVE_JOBS: ActiveJobOption[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Senior Backend Engineer (Go)",
    level: "senior",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
  },
];

const SAMPLE_SKILLS_CATALOG = [
  { canonicalSlug: "golang", name: "Go" },
  { canonicalSlug: "postgresql", name: "PostgreSQL" },
  { canonicalSlug: "typescript", name: "TypeScript" },
];

const SAMPLE_ANONYMIZED_CARD: AnonymizedTalentCard = {
  candidateId: "22222222-2222-4222-8222-222222222222",
  anonymizedLabel: "Ứng viên #A1B2C3",
  headline: "Senior Go & Distributed Systems Engineer",
  level: "senior",
  yearsOfExperience: 6,
  bioSummary: "Xây dựng hệ thống microservice chịu tải cao với Go, Kafka và PostgreSQL.",
  expectedSalaryVndGross: 55_000_000,
  preferredCitySlug: "ho-chi-minh",
  preferredWorkingForm: "hybrid",
  noticePeriod: "1 tháng",
  skills: [
    { slug: "golang", name: "Go", level: "expert", years: 5 },
    { slug: "postgresql", name: "PostgreSQL", level: "senior", years: 5 },
  ],
  profileCompletenessScore: 85,
  updatedAt: new Date("2026-09-01T00:00:00Z"),
  orgInviteState: {
    status: null,
    inviteId: null,
    cooldownUntil: null,
  },
};

const SAMPLE_SEARCH_RESULT: TalentPoolSearchResult = {
  items: [SAMPLE_ANONYMIZED_CARD],
  total: 1,
  page: 1,
  pageSize: 20,
  totalPages: 1,
  dailyQuota: {
    used: 3,
    cap: 10,
    remaining: 7,
  },
};

const SAMPLE_SENT_INVITES: OrgSentTalentInviteItem[] = [
  {
    id: "33333333-3333-4333-8333-333333333331",
    jobId: SAMPLE_ACTIVE_JOBS[0]!.id,
    jobTitle: "Senior Backend Engineer (Go)",
    jobSlug: "techviet-senior-backend-go",
    candidateUserId: "22222222-2222-4222-8222-222222222221",
    anonymizedLabel: "Ứng viên #PEND01",
    candidateHeadline: "Backend Engineer",
    candidateLevel: "senior",
    status: "pending",
    messagePlain: "Team Platform đang tìm Senior Go cùng xây dựng hệ thống core.",
    resultingApplicationId: null,
    invitedByName: "Lan HR",
    expiresAt: new Date("2026-09-20T00:00:00Z"),
    respondedAt: null,
    createdAt: new Date("2026-09-06T00:00:00Z"),
    // Defensive check: even if contact were somehow present on a pending row, UI must NEVER render it
    contact: {
      name: "Leaked Pending Name",
      email: "leaked.pending@example.com",
      phone: "0909111222",
    },
  },
  {
    id: "33333333-3333-4333-8333-333333333332",
    jobId: SAMPLE_ACTIVE_JOBS[0]!.id,
    jobTitle: "Senior Backend Engineer (Go)",
    jobSlug: "techviet-senior-backend-go",
    candidateUserId: "22222222-2222-4222-8222-222222222222",
    anonymizedLabel: "Ứng viên #DECL02",
    candidateHeadline: "Fullstack Engineer",
    candidateLevel: "middle",
    status: "declined",
    messagePlain: "Rất mong được trao đổi cùng bạn.",
    resultingApplicationId: null,
    invitedByName: "Lan HR",
    expiresAt: new Date("2026-09-20T00:00:00Z"),
    respondedAt: new Date("2026-09-07T00:00:00Z"),
    createdAt: new Date("2026-09-06T00:00:00Z"),
    contact: null,
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    jobId: SAMPLE_ACTIVE_JOBS[0]!.id,
    jobTitle: "Senior Backend Engineer (Go)",
    jobSlug: "techviet-senior-backend-go",
    candidateUserId: "22222222-2222-4222-8222-222222222223",
    anonymizedLabel: "Ứng viên #ACCP03",
    candidateHeadline: "Staff Go Engineer",
    candidateLevel: "senior",
    status: "accepted",
    messagePlain: "Mời bạn tham gia phỏng vấn vòng kỹ thuật với CTO.",
    resultingApplicationId: "44444444-4444-4444-8444-444444444444",
    invitedByName: "Lan HR",
    expiresAt: new Date("2026-09-20T00:00:00Z"),
    respondedAt: new Date("2026-09-08T00:00:00Z"),
    createdAt: new Date("2026-09-06T00:00:00Z"),
    contact: {
      name: "Nguyễn Văn Minh",
      email: "minh.dev@example.vn",
      phone: "0901234567",
    },
  },
];

const SAMPLE_CANDIDATE_INVITES: CandidateTalentInviteItem[] = [
  {
    id: "55555555-5555-4555-8555-555555555551",
    status: "pending",
    messagePlain: "Chào bạn, team TechViet rất ấn tượng với kinh nghiệm Go & PostgreSQL của bạn.",
    resultingApplicationId: null,
    invitedByName: "Lan HR",
    expiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    respondedAt: null,
    createdAt: new Date(),
    organization: {
      id: "66666666-6666-4666-8666-666666666661",
      name: "TechViet Labs",
      slug: "techviet-labs",
      logoUrl: null,
      citySlug: "ho-chi-minh",
      verificationStatus: "verified",
      hasVerifiedDomain: true,
      verifiedEmailDomains: ["techviet.vn"],
    },
    job: {
      id: SAMPLE_ACTIVE_JOBS[0]!.id,
      title: "Senior Backend Engineer (Go)",
      slug: "techviet-senior-backend-go",
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      salaryCurrency: "VND",
      salaryType: "gross",
      salaryMin: 45_000_000,
      salaryMax: 65_000_000,
      isNegotiable: false,
      status: "published",
      deadlineAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      isAcceptingApplications: true,
    },
  },
];

const SAMPLE_CANDIDATE_CVS: CandidateCvOption[] = [
  {
    id: "77777777-7777-4777-8777-777777777771",
    label: "Backend Go Senior 2026",
    originalFilename: "minh-go-senior.pdf",
    isDefault: true,
    fileSizeBytes: 245_760,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("TalentPoolExplorer", () => {
  it("renders anonymized candidate cards with zero email/phone/real name, daily quota in tabular-nums, and zero emojis", () => {
    const { container } = render(
      <TalentPoolExplorer
        orgSlug="techviet-labs"
        orgName="TechViet Labs"
        searchResult={SAMPLE_SEARCH_RESULT}
        sentInvites={SAMPLE_SENT_INVITES}
        activeJobs={SAMPLE_ACTIVE_JOBS}
        skillsCatalog={SAMPLE_SKILLS_CATALOG}
      />
    );

    const quotaMeter = screen.getByTestId("daily-quota-meter");
    expect(quotaMeter.textContent).toContain("3/10 lượt mời hôm nay · Asia/Ho_Chi_Minh");
    expect(quotaMeter.querySelector(".tabular-nums")).not.toBeNull();
    expect(quotaMeter.querySelector(".font-mono")).toBeNull();

    const card = screen.getByTestId(`anonymized-candidate-card-${SAMPLE_ANONYMIZED_CARD.candidateId}`);
    expect(card.textContent).toContain("Ứng viên #A1B2C3");
    expect(card.textContent).toContain("Senior Go & Distributed Systems Engineer");
    expect(card.textContent).toContain("55 triệu VND Gross");

    // Strictly zero email, phone, or social URLs on anonymized cards
    expect(card.textContent).not.toMatch(/@/);
    expect(card.textContent).not.toMatch(/0\d{9}/);
    expect(card.textContent).not.toMatch(/github\.com|linkedin\.com/i);

    // Zero emojis across rendered UI
    expect(container.textContent).not.toMatch(EMOJI_REGEX);
  });

  it("opens SendTalentInviteDialog and submits sendTalentInviteAction", async () => {
    mockSendTalentInviteAction.mockResolvedValueOnce({
      ok: true,
      result: {
        inviteId: "88888888-8888-4888-8888-888888888888",
        status: "pending",
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        dailyQuota: { used: 4, cap: 10, remaining: 6 },
      },
    });

    render(
      <TalentPoolExplorer
        orgSlug="techviet-labs"
        orgName="TechViet Labs"
        searchResult={SAMPLE_SEARCH_RESULT}
        sentInvites={[]}
        activeJobs={SAMPLE_ACTIVE_JOBS}
        skillsCatalog={SAMPLE_SKILLS_CATALOG}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Gửi lời mời ứng tuyển/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Gửi lời mời tới ứng viên ẩn danh/i)).toBeInTheDocument();

    const textarea = within(dialog).getByLabelText(/Lời nhắn ngắn gọn tới ứng viên/i);
    fireEvent.change(textarea, {
      target: { value: "Team Backend rất mong được trao đổi với bạn về vị trí Senior Go." },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: /^Gửi lời mời$/i }));

    await waitFor(() => {
      expect(mockSendTalentInviteAction).toHaveBeenCalledWith("techviet-labs", {
        candidateUserId: SAMPLE_ANONYMIZED_CARD.candidateId,
        jobId: SAMPLE_ACTIVE_JOBS[0]!.id,
        messagePlain: "Team Backend rất mong được trao đổi với bạn về vị trí Senior Go.",
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("daily-quota-meter").textContent).toContain(
        "4/10 lượt mời hôm nay · Asia/Ho_Chi_Minh"
      );
    });
  });
});

describe("SentInvitesTable", () => {
  it("hides contact on pending/declined rows and reveals name/email/phone ONLY on accepted rows", () => {
    const { container } = render(
      <SentInvitesTable orgSlug="techviet-labs" invites={SAMPLE_SENT_INVITES} />
    );

    const pendingRow = screen.getByTestId("sent-invite-row-33333333-3333-4333-8333-333333333331");
    expect(pendingRow.textContent).toContain("Ẩn cho tới khi ứng viên đồng ý");
    expect(pendingRow.textContent).not.toContain("Leaked Pending Name");
    expect(pendingRow.textContent).not.toContain("leaked.pending@example.com");
    expect(pendingRow.textContent).not.toContain("0909111222");

    const declinedRow = screen.getByTestId("sent-invite-row-33333333-3333-4333-8333-333333333332");
    expect(declinedRow.textContent).toContain("Ẩn cho tới khi ứng viên đồng ý");

    const acceptedRow = screen.getByTestId("sent-invite-row-33333333-3333-4333-8333-333333333333");
    expect(acceptedRow.textContent).toContain("Nguyễn Văn Minh");
    expect(acceptedRow.textContent).toContain("minh.dev@example.vn");
    expect(acceptedRow.textContent).toContain("0901234567");

    expect(container.textContent).not.toMatch(EMOJI_REGEX);
  });

  it("calls cancelTalentInviteAction when clicking cancel on a pending invite", async () => {
    mockCancelTalentInviteAction.mockResolvedValueOnce({
      ok: true,
      result: {
        inviteId: "33333333-3333-4333-8333-333333333331",
        status: "cancelled_by_employer",
        respondedAt: new Date(),
      },
    });
    const onCancelled = vi.fn();

    render(
      <SentInvitesTable
        orgSlug="techviet-labs"
        invites={SAMPLE_SENT_INVITES}
        onInviteCancelled={onCancelled}
      />
    );

    const pendingRow = screen.getByTestId("sent-invite-row-33333333-3333-4333-8333-333333333331");
    fireEvent.click(within(pendingRow).getByRole("button", { name: /Thu hồi lời mời/i }));

    await waitFor(() => {
      expect(mockCancelTalentInviteAction).toHaveBeenCalledWith(
        "techviet-labs",
        "33333333-3333-4333-8333-333333333331"
      );
      expect(onCancelled).toHaveBeenCalledWith("33333333-3333-4333-8333-333333333331");
    });
  });
});

describe("CandidateInvitesList", () => {
  it("renders Verified Domain badge, salary in tabular-nums, and requires Vault CV when CV list is empty", async () => {
    const { container } = render(
      <CandidateInvitesList initialInvites={SAMPLE_CANDIDATE_INVITES} candidateCvs={[]} />
    );

    expect(screen.getByText("Verified Domain")).toBeInTheDocument();
    expect(screen.getByText("45 triệu – 65 triệu VND (Gross)")).toBeInTheDocument();
    expect(container.querySelector(".tabular-nums")).not.toBeNull();
    expect(container.textContent).not.toMatch(EMOJI_REGEX);

    fireEvent.click(screen.getByRole("button", { name: /Đồng ý & Chọn CV/i }));
    const dialog = await screen.findByRole("dialog");

    const vaultLink = within(dialog).getByRole("link", { name: /Mở Kho CV/i });
    expect(vaultLink).toHaveAttribute("href", "/candidate/cvs");

    const confirmBtn = within(dialog).getByRole("button", { name: /Xác nhận đồng ý & Nộp CV/i });
    expect(confirmBtn).toBeDisabled();
  });

  it("requires PDPL consent checkbox before calling acceptTalentInviteAction and links to created application", async () => {
    mockAcceptTalentInviteAction.mockResolvedValueOnce({
      ok: true,
      result: {
        inviteId: SAMPLE_CANDIDATE_INVITES[0]!.id,
        applicationId: "99999999-9999-4999-8999-999999999999",
        orgSlug: "techviet-labs",
        status: "accepted",
        respondedAt: new Date(),
      },
    });

    render(
      <CandidateInvitesList
        initialInvites={SAMPLE_CANDIDATE_INVITES}
        candidateCvs={SAMPLE_CANDIDATE_CVS}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Đồng ý & Chọn CV/i }));
    const dialog = await screen.findByRole("dialog");

    const confirmBtn = within(dialog).getByRole("button", { name: /Xác nhận đồng ý & Nộp CV/i });
    expect(confirmBtn).toBeDisabled();

    const pdplCheckbox = within(dialog).getByLabelText(/Luật Bảo vệ dữ liệu cá nhân 91\/2025\/QH15/i);
    fireEvent.click(pdplCheckbox);
    expect(confirmBtn).not.toBeDisabled();

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockAcceptTalentInviteAction).toHaveBeenCalledWith({
        inviteId: SAMPLE_CANDIDATE_INVITES[0]!.id,
        cvId: SAMPLE_CANDIDATE_CVS[0]!.id,
        pdplConsent: true,
        cvRetentionConsent: false,
        coverLetter: undefined,
      });
    });

    const appLinks = await screen.findAllByRole("link", { name: /Xem đơn ứng tuyển/i });
    expect(appLinks[0]).toHaveAttribute(
      "href",
      "/candidate/applications/99999999-9999-4999-8999-999999999999"
    );
  });

  it("shows 30-day cooldown notice in decline dialog and calls declineTalentInviteAction", async () => {
    mockDeclineTalentInviteAction.mockResolvedValueOnce({
      ok: true,
      result: {
        inviteId: SAMPLE_CANDIDATE_INVITES[0]!.id,
        status: "declined",
        respondedAt: new Date(),
      },
    });

    render(
      <CandidateInvitesList
        initialInvites={SAMPLE_CANDIDATE_INVITES}
        candidateCvs={SAMPLE_CANDIDATE_CVS}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Từ chối$/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/30 ngày/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Xác nhận từ chối/i }));

    await waitFor(() => {
      expect(mockDeclineTalentInviteAction).toHaveBeenCalledWith(SAMPLE_CANDIDATE_INVITES[0]!.id);
    });
  });
});
