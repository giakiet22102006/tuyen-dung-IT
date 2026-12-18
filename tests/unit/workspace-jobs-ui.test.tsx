import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { grossToNet2026 } from "@/features/salary/calculator-2026";
import { JobForm, type SkillOption } from "@/features/workspace/jobs/components/job-form";
import { WorkspaceJobsTable } from "@/features/workspace/jobs/components/workspace-jobs-table";
import type {
  WorkspaceJobDetail,
  WorkspaceJobListItem,
  WorkspaceQuotaUsage,
} from "@/features/workspace/jobs/service";
import { VerifiedDomainCard } from "@/features/workspace/verification/components/verified-domain-card";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

const mockCreateJobAction = vi.fn();
const mockUpdateJobAction = vi.fn();
const mockPublishJobAction = vi.fn();
const mockPauseJobAction = vi.fn();
const mockResumeJobAction = vi.fn();
const mockCloseJobAction = vi.fn();

vi.mock("@/features/workspace/jobs/actions", () => ({
  createWorkspaceJobAction: (...args: unknown[]) => mockCreateJobAction(...args),
  updateWorkspaceJobAction: (...args: unknown[]) => mockUpdateJobAction(...args),
  publishWorkspaceJobAction: (...args: unknown[]) => mockPublishJobAction(...args),
  pauseWorkspaceJobAction: (...args: unknown[]) => mockPauseJobAction(...args),
  resumeWorkspaceJobAction: (...args: unknown[]) => mockResumeJobAction(...args),
  closeWorkspaceJobAction: (...args: unknown[]) => mockCloseJobAction(...args),
}));

const mockRequestDomainOtp = vi.fn();
const mockConfirmDomainOtp = vi.fn();

vi.mock("@/features/workspace/verification/actions", () => ({
  requestDomainVerificationOtpAction: (...args: unknown[]) => mockRequestDomainOtp(...args),
  confirmDomainVerificationOtpAction: (...args: unknown[]) => mockConfirmDomainOtp(...args),
  updateCompanyProfileAction: vi.fn(),
  submitOrgForVerificationAction: vi.fn(),
}));

const SAMPLE_SKILLS: SkillOption[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "TypeScript", canonicalSlug: "typescript", category: "language" },
  { id: "22222222-2222-4222-8222-222222222222", name: "PostgreSQL", canonicalSlug: "postgresql", category: "database" },
];

function createSampleJobDetail(overrides: Partial<WorkspaceJobDetail> = {}): WorkspaceJobDetail {
  const now = new Date("2026-08-10T00:00:00Z");
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    title: "Senior Backend Engineer (Go)",
    slug: "techviet-senior-backend-go-1234",
    level: "senior",
    workingForm: "hybrid",
    citySlug: "ho-chi-minh",
    address: "Quận 1, TP.HCM",
    salaryCurrency: "VND",
    salaryType: "gross",
    salaryMin: 40_000_000,
    salaryMax: 60_000_000,
    isNegotiable: false,
    benefits: ["Thưởng tháng 13"],
    descriptionHtml: "<p>Xây dựng hệ thống backend chịu tải cao.</p>",
    headcount: 2,
    hiredCount: 0,
    status: "published",
    pausedByEmployer: false,
    moderationReason: null,
    publishedAt: now,
    firstPublishedAt: now,
    deadlineAt: null,
    viewsCount: 42,
    applicationsCount: 3,
    roleEditLocked: false,
    mustHaveSkillIds: [SAMPLE_SKILLS[0]!.id],
    niceToHaveSkillIds: [],
    screeningQuestions: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("JobForm", () => {
  it("shows live 2026 Gross->Net preview in tabular-nums when entering 40,000,000 VND Gross", () => {
    render(<JobForm orgSlug="techviet" mode="create" skillsCatalog={SAMPLE_SKILLS} />);

    const minInput = screen.getByLabelText(/Lương tối thiểu/i);
    fireEvent.change(minInput, { target: { value: "40000000" } });

    const preview = screen.getByTestId("salary-preview-2026");
    expect(preview).toBeInTheDocument();

    const expectedNet = grossToNet2026({ grossVnd: 40_000_000, dependents: 0, region: 1 }).netVnd;
    const formattedExpected = new Intl.NumberFormat("vi-VN").format(Math.round(expectedNet));
    expect(preview.textContent).toContain(formattedExpected);
    expect(preview.querySelector(".tabular-nums")).not.toBeNull();
    expect(preview.querySelector(".font-mono")).toBeNull();
  });

  it("keeps Must-have and Nice-to-have skills strictly disjoint", () => {
    render(<JobForm orgSlug="techviet" mode="create" skillsCatalog={SAMPLE_SKILLS} />);

    const mustButtons = screen.getAllByRole("button", { name: /^Bắt buộc$/i });
    const niceButtons = screen.getAllByRole("button", { name: /^Ưu tiên$/i });

    // Select TypeScript as Must-have
    fireEvent.click(mustButtons[0]!);
    expect(screen.getByRole("button", { name: /Bỏ kỹ năng bắt buộc TypeScript/i })).toBeInTheDocument();

    // Selecting TypeScript as Nice-to-have must move it out of Must-have
    fireEvent.click(niceButtons[0]!);
    expect(screen.queryByRole("button", { name: /Bỏ kỹ năng bắt buộc TypeScript/i })).toBeNull();
    expect(screen.getByRole("button", { name: /Bỏ kỹ năng ưu tiên TypeScript/i })).toBeInTheDocument();
  });

  it("adds screening questions and reveals Knockout expected answer input when Knockout is toggled", () => {
    render(<JobForm orgSlug="techviet" mode="create" skillsCatalog={SAMPLE_SKILLS} />);

    const addBtn = screen.getByRole("button", { name: /Thêm câu hỏi/i });
    fireEvent.click(addBtn);

    expect(screen.getByLabelText(/Nội dung câu hỏi/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Đáp án kỳ vọng \(Knockout\)/i)).toBeNull();

    const knockoutCheckbox = screen.getByLabelText(/Bật Knockout/i);
    fireEvent.click(knockoutCheckbox);

    expect(screen.getByLabelText(/Đáp án kỳ vọng \(Knockout\)/i)).toBeInTheDocument();

    const deleteBtn = screen.getByRole("button", { name: /Xóa câu hỏi 1/i });
    fireEvent.click(deleteBtn);
    expect(screen.queryByLabelText(/Nội dung câu hỏi/i)).toBeNull();
  });

  it("disables title and level inputs and displays lock banner when roleEditLocked is true", () => {
    const lockedJob = createSampleJobDetail({ roleEditLocked: true });
    render(
      <JobForm
        orgSlug="techviet"
        mode="edit"
        initialJob={lockedJob}
        skillsCatalog={SAMPLE_SKILLS}
      />
    );

    const titleInput = screen.getByLabelText(/Tiêu đề công việc/i) as HTMLInputElement;
    const levelSelect = screen.getByLabelText(/Cấp bậc/i) as HTMLSelectElement;

    expect(titleInput.disabled).toBe(true);
    expect(levelSelect.disabled).toBe(true);
    expect(screen.getByText(/Tiêu đề và cấp bậc đã được khóa/i)).toBeInTheDocument();
  });
});

describe("WorkspaceJobsTable", () => {
  const sampleQuota: WorkspaceQuotaUsage = {
    activeJobsUsed: 3,
    activeJobsLimit: 5,
    monthlyPublishesUsed: 4,
    monthlyPublishesCap: 10,
    canPublishNew: true,
    canResumeExisting: true,
  };

  const sampleJobs: WorkspaceJobListItem[] = [
    createSampleJobDetail({ id: "job-1", title: "Senior TypeScript Engineer", status: "published" }),
    createSampleJobDetail({ id: "job-2", title: "Go Platform Engineer", status: "draft" }),
  ];

  it("renders quota progress banner and hides write buttons for hiring_manager (canWrite=false)", () => {
    render(
      <WorkspaceJobsTable
        orgSlug="techviet"
        jobs={sampleJobs}
        quota={sampleQuota}
        canWrite={false}
      />
    );

    expect(
      screen.getByText(/3\/5 tin đang mở · 4\/10 lượt đăng \/ 30 ngày/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Senior TypeScript Engineer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Xuất bản tin/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Tạm dừng tin/i })).toBeNull();
  });
});

describe("VerifiedDomainCard", () => {
  it("rejects free webmail domains like @gmail.com on client without calling server action", async () => {
    render(
      <VerifiedDomainCard
        orgSlug="techviet"
        initialVerifiedDomains={["techviet.vn"]}
      />
    );

    // Displays verified domain Emerald badge
    expect(screen.getByText("@techviet.vn")).toBeInTheDocument();

    const emailInput = screen.getByLabelText(/Email doanh nghiệp/i);
    fireEvent.change(emailInput, { target: { value: "hr@gmail.com" } });

    const sendBtn = screen.getByRole("button", { name: /Gửi mã OTP/i });
    fireEvent.click(sendBtn);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/email miễn phí/i);
    expect(mockRequestDomainOtp).not.toHaveBeenCalled();
  });

  it("completes 2-step OTP verification and adds new @domain badge", async () => {
    mockRequestDomainOtp.mockResolvedValueOnce({
      ok: true,
      domain: "newcorp.vn",
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    mockConfirmDomainOtp.mockResolvedValueOnce({
      ok: true,
      domain: "newcorp.vn",
      verifiedEmailDomains: ["techviet.vn", "newcorp.vn"],
    });

    render(
      <VerifiedDomainCard
        orgSlug="techviet"
        initialVerifiedDomains={["techviet.vn"]}
      />
    );

    const emailInput = screen.getByLabelText(/Email doanh nghiệp/i);
    fireEvent.change(emailInput, { target: { value: "hr@newcorp.vn" } });
    fireEvent.click(screen.getByRole("button", { name: /Gửi mã OTP/i }));

    const otpInput = await screen.findByLabelText(/Mã xác thực OTP/i);
    fireEvent.change(otpInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Xác minh tên miền/i }));

    await waitFor(() => {
      expect(screen.getByText("@newcorp.vn")).toBeInTheDocument();
    });
    expect(mockConfirmDomainOtp).toHaveBeenCalledWith("techviet", {
      workEmail: "hr@newcorp.vn",
      otp: "123456",
    });
  });
});
