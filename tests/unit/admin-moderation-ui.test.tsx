import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { OrgModerationList } from "@/features/admin/components/org-moderation-list";
import { JobModerationList } from "@/features/admin/components/job-moderation-list";
import type { AdminJobListItem, AdminOrganizationListItem } from "@/features/admin/queries";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

const mockApproveOrg = vi.fn();
const mockRejectOrg = vi.fn();
const mockSuspendOrg = vi.fn();
const mockUnbanOrg = vi.fn();
const mockApproveJob = vi.fn();
const mockRejectJob = vi.fn();
const mockHideJob = vi.fn();
const mockRestoreJob = vi.fn();

vi.mock("@/features/admin/actions", () => ({
  approveOrganizationAction: (...args: unknown[]) => mockApproveOrg(...args),
  rejectOrganizationAction: (...args: unknown[]) => mockRejectOrg(...args),
  suspendOrganizationAction: (...args: unknown[]) => mockSuspendOrg(...args),
  unbanOrganizationAction: (...args: unknown[]) => mockUnbanOrg(...args),
  approveJobModerationAction: (...args: unknown[]) => mockApproveJob(...args),
  rejectJobModerationAction: (...args: unknown[]) => mockRejectJob(...args),
  adminHideJobAction: (...args: unknown[]) => mockHideJob(...args),
  adminRestoreJobAction: (...args: unknown[]) => mockRestoreJob(...args),
}));

vi.mock("@/features/admin/ops-actions", () => ({
  updateOrganizationQuotaAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SAMPLE_PENDING_ORG: AdminOrganizationListItem = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Hanoi AI Labs",
  slug: "hanoi-ai-labs",
  websiteUrl: "https://hanoiai.vn",
  citySlug: "ha-noi",
  taxCode: "0109876543",
  companyModel: "startup",
  companySize: "50_149",
  verificationStatus: "pending",
  verifiedEmailDomains: ["hanoiai.vn"],
  verifiedAt: null,
  bannedAt: null,
  banReason: null,
  freeActiveJobLimit: 5,
  freeMonthlyPublishCap: 10,
  dailyTalentInviteCap: 10,
  jobsCount: 2,
  membersCount: 4,
  createdAt: new Date("2026-06-01T08:00:00.000Z"),
  updatedAt: new Date("2026-06-02T08:00:00.000Z"),
};

const SAMPLE_SUSPENDED_ORG: AdminOrganizationListItem = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Scam Corp",
  slug: "scam-corp",
  websiteUrl: "https://scamcorp.example",
  citySlug: "ho-chi-minh",
  taxCode: "0301112223",
  companyModel: "outsourcing",
  companySize: "1_49",
  verificationStatus: "suspended",
  verifiedEmailDomains: [],
  verifiedAt: null,
  bannedAt: new Date("2026-06-03T10:00:00.000Z"),
  banReason: "Thu phí ứng viên trái quy định",
  freeActiveJobLimit: 5,
  freeMonthlyPublishCap: 10,
  dailyTalentInviteCap: 10,
  jobsCount: 3,
  membersCount: 1,
  createdAt: new Date("2026-05-15T08:00:00.000Z"),
  updatedAt: new Date("2026-06-03T10:00:00.000Z"),
};

const SAMPLE_SCAM_JOB: AdminJobListItem = {
  id: "33333333-3333-4333-8333-333333333333",
  title: "Tuyển gấp lập trình viên đặt cọc hồ sơ",
  slug: "tuyen-gap-lap-trinh-vien-dat-coc",
  status: "pending_moderation",
  level: "junior",
  workingForm: "remote",
  citySlug: "ho-chi-minh",
  salaryCurrency: "VND",
  salaryType: "gross",
  salaryMin: 20_000_000,
  salaryMax: 30_000_000,
  isNegotiable: false,
  headcount: 2,
  hiredCount: 0,
  pausedByEmployer: false,
  moderationReason: "Phát hiện dấu hiệu yêu cầu đặt cọc phí hồ sơ",
  publishedAt: null,
  firstPublishedAt: null,
  deadlineAt: new Date("2026-08-01T00:00:00.000Z"),
  createdAt: new Date("2026-06-10T09:00:00.000Z"),
  updatedAt: new Date("2026-06-10T09:30:00.000Z"),
  organization: {
    id: SAMPLE_PENDING_ORG.id,
    name: "Hanoi AI Labs",
    slug: "hanoi-ai-labs",
    verificationStatus: "pending",
    verifiedEmailDomains: ["hanoiai.vn"],
    bannedAt: null,
  },
  scamAssessment: {
    riskLevel: "high",
    decision: "require_moderation",
    deterministicOverride: true,
    matchedRules: ["deposit_or_fee_request"],
    reasons: ["Nội dung chứa yêu cầu đặt cọc hoặc thu phí ứng viên."],
    modelName: "deterministic-override",
    createdAt: new Date("2026-06-10T09:30:00.000Z"),
  },
};

const SAMPLE_EMPLOYER_PAUSED_JOB: AdminJobListItem = {
  id: "44444444-4444-4444-8444-444444444444",
  title: "Senior TypeScript Backend Engineer",
  slug: "senior-typescript-backend-engineer",
  status: "paused",
  level: "senior",
  workingForm: "hybrid",
  citySlug: "ha-noi",
  salaryCurrency: "VND",
  salaryType: "gross",
  salaryMin: 45_000_000,
  salaryMax: 65_000_000,
  isNegotiable: false,
  headcount: 1,
  hiredCount: 0,
  pausedByEmployer: true,
  moderationReason: null,
  publishedAt: new Date("2026-06-01T09:00:00.000Z"),
  firstPublishedAt: new Date("2026-06-01T09:00:00.000Z"),
  deadlineAt: new Date("2026-08-01T00:00:00.000Z"),
  createdAt: new Date("2026-06-01T09:00:00.000Z"),
  updatedAt: new Date("2026-06-05T09:00:00.000Z"),
  organization: {
    id: SAMPLE_PENDING_ORG.id,
    name: "TechViet Labs",
    slug: "techviet-labs",
    verificationStatus: "verified",
    verifiedEmailDomains: ["techviet.vn"],
    bannedAt: null,
  },
  scamAssessment: {
    riskLevel: "low",
    decision: "allow",
    deterministicOverride: false,
    matchedRules: [],
    reasons: [],
    modelName: "gemini-3.5-flash-lite",
    createdAt: new Date("2026-06-01T09:00:00.000Z"),
  },
};

const SAMPLE_ADMIN_HIDDEN_JOB: AdminJobListItem = {
  ...SAMPLE_EMPLOYER_PAUSED_JOB,
  id: "55555555-5555-4555-8555-555555555555",
  title: "DevOps Engineer (Admin Paused)",
  slug: "devops-engineer-admin-paused",
  pausedByEmployer: false,
  moderationReason: "Tạm ẩn để xác minh thông tin doanh nghiệp",
};

describe("OrgModerationList", () => {
  it("renders status badges, verified email domains, taxCode, websiteUrl, and reactivation safety notice", () => {
    render(
      <OrgModerationList
        organizations={[SAMPLE_PENDING_ORG, SAMPLE_SUSPENDED_ORG]}
        activeStatus="all"
        pendingCount={1}
      />
    );

    expect(screen.getByText("Hanoi AI Labs")).toBeInTheDocument();
    expect(screen.getByText("@hanoiai.vn")).toBeInTheDocument();
    expect(screen.getByText("0109876543")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /hanoiai\.vn/i })).toHaveAttribute(
      "href",
      "https://hanoiai.vn/"
    );
    expect(screen.getByText("Đang chờ Admin duyệt")).toBeInTheDocument();
    expect(screen.getByText("Đang tạm khóa")).toBeInTheDocument();
    expect(screen.getByText(/Thu phí ứng viên trái quy định/)).toBeInTheDocument();
    expect(
      screen.getByText(/không tự kích hoạt lại tin đã bị HR chủ động tạm dừng/i)
    ).toBeInTheDocument();

    // Filter tabs
    expect(screen.getByRole("link", { name: /Chờ duyệt/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Đã xác thực/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tạm khóa/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tất cả/i })).toBeInTheDocument();
  });

  it("enforces required reason validation (>= 3 chars) on Reject and Suspend before invoking actions", async () => {
    mockRejectOrg.mockResolvedValue({ ok: true });
    mockSuspendOrg.mockResolvedValue({ ok: true });

    render(
      <OrgModerationList
        organizations={[SAMPLE_PENDING_ORG]}
        activeStatus="pending"
        pendingCount={1}
      />
    );

    // Open Reject form
    fireEvent.click(screen.getByRole("button", { name: /Từ chối/i }));
    const confirmRejectBtn = screen.getByRole("button", { name: /Xác nhận từ chối/i });

    // Submit empty reason -> blocked with validation error
    fireEvent.click(confirmRejectBtn);
    expect(screen.getByText(/tối thiểu 3 ký tự/i)).toBeInTheDocument();
    expect(mockRejectOrg).not.toHaveBeenCalled();

    // Enter valid reason -> calls rejectOrganizationAction
    const reasonInput = screen.getByLabelText(/Lý do thao tác/i);
    fireEvent.change(reasonInput, { target: { value: "Thiếu thông tin giấy phép" } });
    fireEvent.click(confirmRejectBtn);

    await waitFor(() => {
      expect(mockRejectOrg).toHaveBeenCalledWith({
        organizationId: SAMPLE_PENDING_ORG.id,
        reason: "Thiếu thông tin giấy phép",
      });
    });

    // Open Suspend form and check validation
    fireEvent.click(screen.getByRole("button", { name: /Tạm khóa/i }));
    const confirmSuspendBtn = screen.getByRole("button", { name: /Xác nhận tạm khóa/i });
    fireEvent.click(confirmSuspendBtn);
    expect(screen.getByText(/tối thiểu 3 ký tự/i)).toBeInTheDocument();
    expect(mockSuspendOrg).not.toHaveBeenCalled();
  });

  it("calls approveOrganizationAction and unbanOrganizationAction when triggered", async () => {
    mockApproveOrg.mockResolvedValue({ ok: true });
    mockUnbanOrg.mockResolvedValue({ ok: true });

    render(
      <OrgModerationList
        organizations={[SAMPLE_PENDING_ORG, SAMPLE_SUSPENDED_ORG]}
        activeStatus="all"
        pendingCount={1}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Phê duyệt/i }));
    await waitFor(() => {
      expect(mockApproveOrg).toHaveBeenCalledWith({
        organizationId: SAMPLE_PENDING_ORG.id,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Mở khóa/i }));
    await waitFor(() => {
      expect(mockUnbanOrg).toHaveBeenCalledWith({
        organizationId: SAMPLE_SUSPENDED_ORG.id,
      });
    });
  });
});

describe("JobModerationList", () => {
  it("renders scam risk badge, deterministic override badge, moderationReason, and pausedByEmployer indicator", () => {
    render(
      <JobModerationList
        jobs={[SAMPLE_SCAM_JOB, SAMPLE_EMPLOYER_PAUSED_JOB, SAMPLE_ADMIN_HIDDEN_JOB]}
        activeStatus="all"
        pendingCount={1}
      />
    );

    // Scam risk high + deterministic override + moderationReason
    expect(screen.getByText(/Rủi ro lừa đảo: Cao/i)).toBeInTheDocument();
    expect(screen.getByText("Cảnh báo từ khóa tất định")).toBeInTheDocument();
    expect(
      screen.getByText(/Phát hiện dấu hiệu yêu cầu đặt cọc phí hồ sơ/i)
    ).toBeInTheDocument();

    // pausedByEmployer badge & restore guard
    expect(screen.getByText(/HR chủ động tạm dừng/i)).toBeInTheDocument();

    const restoreButtons = screen.getAllByRole("button", { name: /Khôi phục tin/i });
    expect(restoreButtons).toHaveLength(2);
    // First paused job is pausedByEmployer=true -> disabled
    expect(restoreButtons[0]).toBeDisabled();
    // Second paused job is admin-paused (pausedByEmployer=false) -> enabled
    expect(restoreButtons[1]).not.toBeDisabled();
  });

  it("validates required reason on Reject and calls approveJobModerationAction / adminRestoreJobAction", async () => {
    mockApproveJob.mockResolvedValue({ ok: true });
    mockRejectJob.mockResolvedValue({ ok: true });
    mockRestoreJob.mockResolvedValue({ ok: true });

    render(
      <JobModerationList
        jobs={[SAMPLE_SCAM_JOB, SAMPLE_ADMIN_HIDDEN_JOB]}
        activeStatus="all"
        pendingCount={1}
      />
    );

    // Reject requires reason >= 3 chars
    fireEvent.click(screen.getByRole("button", { name: /Từ chối/i }));
    fireEvent.click(screen.getByRole("button", { name: /Xác nhận từ chối/i }));
    expect(screen.getByText(/tối thiểu 3 ký tự/i)).toBeInTheDocument();
    expect(mockRejectJob).not.toHaveBeenCalled();

    const reasonInput = screen.getByLabelText(/Lý do thao tác/i);
    fireEvent.change(reasonInput, { target: { value: "Vi phạm chính sách chống thu phí" } });
    fireEvent.click(screen.getByRole("button", { name: /Xác nhận từ chối/i }));

    await waitFor(() => {
      expect(mockRejectJob).toHaveBeenCalledWith({
        jobId: SAMPLE_SCAM_JOB.id,
        reason: "Vi phạm chính sách chống thu phí",
      });
    });

    // Approve pending job
    fireEvent.click(screen.getByRole("button", { name: /Phê duyệt/i }));
    await waitFor(() => {
      expect(mockApproveJob).toHaveBeenCalledWith({
        jobId: SAMPLE_SCAM_JOB.id,
      });
    });

    // Restore admin-paused job
    fireEvent.click(screen.getByRole("button", { name: /Khôi phục tin/i }));
    await waitFor(() => {
      expect(mockRestoreJob).toHaveBeenCalledWith({
        jobId: SAMPLE_ADMIN_HIDDEN_JOB.id,
      });
    });
  });
});
