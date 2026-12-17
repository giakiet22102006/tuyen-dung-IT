import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import { AvailabilityManager } from "@/features/ats/availability/components/availability-manager";
import type { AvailabilitySlotItem } from "@/features/ats/scheduling/schemas";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

const mockCreateAvailabilitySlotAction = vi.fn();
const mockCreateAvailabilitySlotsBatchAction = vi.fn();
const mockCancelAvailabilitySlotAction = vi.fn();

vi.mock("@/features/ats/scheduling/actions", () => ({
  createAvailabilitySlotAction: (...args: unknown[]) => mockCreateAvailabilitySlotAction(...args),
  createAvailabilitySlotsBatchAction: (...args: unknown[]) =>
    mockCreateAvailabilitySlotsBatchAction(...args),
  cancelAvailabilitySlotAction: (...args: unknown[]) => mockCancelAvailabilitySlotAction(...args),
}));

const CURRENT_USER_ID = "11111111-1111-4111-8111-111111111111";
const TEAMMATE_USER_ID = "22222222-2222-4222-8222-222222222222";
const ORG_ID = "33333333-3333-4333-8333-333333333333";
const OPEN_SLOT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOOKED_SLOT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const BOOKED_ROUND_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TEAMMATE_SLOT_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function makeSampleSlots(): AvailabilitySlotItem[] {
  return [
    {
      id: OPEN_SLOT_ID,
      organizationId: ORG_ID,
      interviewerUserId: CURRENT_USER_ID,
      interviewerName: "Nguyễn Minh Quân",
      interviewerEmail: "quan@techviet.vn",
      startAt: new Date("2026-09-10T02:00:00.000Z"), // 09:00 GMT+7
      endAt: new Date("2026-09-10T03:00:00.000Z"), // 10:00 GMT+7
      status: "open",
      bookedByRoundId: null,
      bookedRound: null,
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    },
    {
      id: BOOKED_SLOT_ID,
      organizationId: ORG_ID,
      interviewerUserId: CURRENT_USER_ID,
      interviewerName: "Nguyễn Minh Quân",
      interviewerEmail: "quan@techviet.vn",
      startAt: new Date("2026-09-10T07:00:00.000Z"), // 14:00 GMT+7
      endAt: new Date("2026-09-10T08:00:00.000Z"), // 15:00 GMT+7
      status: "booked",
      bookedByRoundId: BOOKED_ROUND_ID,
      bookedRound: {
        roundId: BOOKED_ROUND_ID,
        applicationId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        roundNumber: 1,
        title: "Vòng 1 — Kỹ thuật Backend",
        status: "scheduled",
        scheduledStartAt: new Date("2026-09-10T07:00:00.000Z"),
        scheduledEndAt: new Date("2026-09-10T08:00:00.000Z"),
        candidateName: "Trần Hoàng Nam",
        jobTitle: "Senior Backend Engineer",
      },
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    },
    {
      id: TEAMMATE_SLOT_ID,
      organizationId: ORG_ID,
      interviewerUserId: TEAMMATE_USER_ID,
      interviewerName: "Lê Thu Hà",
      interviewerEmail: "ha@techviet.vn",
      startAt: new Date("2026-09-11T03:00:00.000Z"), // 10:00 GMT+7
      endAt: new Date("2026-09-11T03:45:00.000Z"), // 10:45 GMT+7
      status: "open",
      bookedByRoundId: null,
      bookedRound: null,
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    },
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("AvailabilityManager", () => {
  it("creates a new availability slot using Asia/Ho_Chi_Minh date, start time, and duration preset", async () => {
    const createdId = "99999999-9999-4999-8999-999999999999";
    mockCreateAvailabilitySlotAction.mockResolvedValueOnce({
      ok: true,
      data: {
        id: createdId,
        organizationId: ORG_ID,
        interviewerUserId: CURRENT_USER_ID,
        startAt: new Date("2026-09-12T02:30:00.000Z"), // 09:30 GMT+7
        endAt: new Date("2026-09-12T03:15:00.000Z"), // 10:15 GMT+7
        status: "open",
        createdAt: new Date("2026-09-02T00:00:00.000Z"),
      },
    });

    render(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="recruiter"
        initialSlots={[]}
      />
    );

    fireEvent.change(screen.getByLabelText(/Ngày phỏng vấn/i), {
      target: { value: "2026-09-12" },
    });
    fireEvent.change(screen.getByLabelText(/Giờ bắt đầu/i), {
      target: { value: "09:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "45p" }));

    expect(screen.getByLabelText(/Giờ kết thúc/i)).toHaveValue("10:15");

    fireEvent.click(screen.getByRole("button", { name: /Mở khung giờ/i }));

    await waitFor(() => {
      expect(mockCreateAvailabilitySlotAction).toHaveBeenCalledWith("techviet", {
        startAt: "2026-09-12T02:30:00.000Z",
        endAt: "2026-09-12T03:15:00.000Z",
      });
    });

    const newRow = await screen.findByTestId(`availability-slot-${createdId}`);
    expect(within(newRow).getByText(/09:30 – 10:15/)).toBeInTheDocument();
    expect(within(newRow).getByText("45p")).toBeInTheDocument();
    expect(within(newRow).getByText("Đang mở")).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("displays a crisp Rose 409 overlap alert when AVAILABILITY_SLOT_OVERLAP is returned", async () => {
    mockCreateAvailabilitySlotAction.mockResolvedValueOnce({
      ok: false,
      code: "AVAILABILITY_SLOT_OVERLAP",
      statusCode: 409,
      error: "Khung giờ trống bị trùng với một lịch đã tồn tại của người phỏng vấn.",
    });

    render(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="hiring_manager"
        initialSlots={makeSampleSlots().slice(0, 1)}
      />
    );

    fireEvent.change(screen.getByLabelText(/Ngày phỏng vấn/i), {
      target: { value: "2026-09-10" },
    });
    fireEvent.change(screen.getByLabelText(/Giờ bắt đầu/i), {
      target: { value: "09:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Mở khung giờ/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Trùng khung giờ phỏng vấn \(409\)/i);
    expect(alert).toHaveTextContent(/bị trùng với một lịch đã tồn tại/i);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("cancels an open slot via cancelAvailabilitySlotAction and disallows direct cancel on booked slots", async () => {
    mockCancelAvailabilitySlotAction.mockResolvedValueOnce({
      ok: true,
      data: {
        slotId: OPEN_SLOT_ID,
        status: "cancelled",
      },
    });

    render(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="recruiter"
        initialSlots={makeSampleSlots()}
      />
    );

    const openRow = screen.getByTestId(`availability-slot-${OPEN_SLOT_ID}`);
    const bookedRow = screen.getByTestId(`availability-slot-${BOOKED_SLOT_ID}`);

    // Booked slot must NOT allow direct cancel and must display helpful ATS hint
    expect(within(bookedRow).queryByRole("button", { name: /Hủy khung giờ/i })).toBeNull();
    expect(
      within(bookedRow).getByText(/Không thể hủy trực tiếp khung giờ đã đặt/i)
    ).toBeInTheDocument();

    // Open slot allows direct cancel
    const cancelBtn = within(openRow).getByRole("button", { name: /Hủy khung giờ/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(mockCancelAvailabilitySlotAction).toHaveBeenCalledWith("techviet", OPEN_SLOT_ID);
    });

    await waitFor(() => {
      expect(within(openRow).getByText("Đã hủy")).toBeInTheDocument();
      expect(within(openRow).queryByRole("button", { name: /Hủy khung giờ/i })).toBeNull();
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("renders candidate/round details and .ics download link for booked slots", () => {
    render(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="recruiter"
        initialSlots={makeSampleSlots()}
      />
    );

    const bookedRow = screen.getByTestId(`availability-slot-${BOOKED_SLOT_ID}`);
    expect(within(bookedRow).getByText("Đã đặt")).toBeInTheDocument();
    expect(within(bookedRow).getByText("Trần Hoàng Nam")).toBeInTheDocument();
    expect(within(bookedRow).getByText("Vòng 1 — Kỹ thuật Backend")).toBeInTheDocument();

    const icsLink = within(bookedRow).getByRole("link", { name: /Tải lịch \.ics/i });
    expect(icsLink).toHaveAttribute("href", `/api/interviews/${BOOKED_ROUND_ID}/ics`);
    expect(icsLink).toHaveAttribute("download");
  });

  it("supports scope toggle (Lịch của tôi vs Toàn đội ngũ) for HR roles and hides it for hiring_manager", () => {
    const { rerender } = render(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="recruiter"
        initialSlots={makeSampleSlots()}
      />
    );

    // Defaults to team scope for recruiter -> teammate slot visible
    expect(screen.getByTestId(`availability-slot-${TEAMMATE_SLOT_ID}`)).toBeInTheDocument();

    // Switch to "Lịch của tôi" -> teammate slot filtered out
    fireEvent.click(screen.getByRole("button", { name: /Lịch của tôi/i }));
    expect(screen.queryByTestId(`availability-slot-${TEAMMATE_SLOT_ID}`)).toBeNull();
    expect(screen.getByTestId(`availability-slot-${OPEN_SLOT_ID}`)).toBeInTheDocument();

    // Hiring manager does not see the team scope toggle
    rerender(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="hiring_manager"
        initialSlots={makeSampleSlots().slice(0, 2)}
      />
    );
    expect(screen.queryByRole("button", { name: /Toàn đội ngũ/i })).toBeNull();
  });

  it("creates multiple consecutive slots in batch mode via createAvailabilitySlotsBatchAction", async () => {
    mockCreateAvailabilitySlotsBatchAction.mockResolvedValueOnce({
      ok: true,
      data: [
        {
          id: "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          organizationId: ORG_ID,
          interviewerUserId: CURRENT_USER_ID,
          startAt: new Date("2026-09-15T02:00:00.000Z"),
          endAt: new Date("2026-09-15T03:00:00.000Z"),
          status: "open",
          createdAt: new Date("2026-09-02T00:00:00.000Z"),
        },
        {
          id: "22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          organizationId: ORG_ID,
          interviewerUserId: CURRENT_USER_ID,
          startAt: new Date("2026-09-15T03:00:00.000Z"),
          endAt: new Date("2026-09-15T04:00:00.000Z"),
          status: "open",
          createdAt: new Date("2026-09-02T00:00:00.000Z"),
        },
      ],
    });

    render(
      <AvailabilityManager
        orgSlug="techviet"
        orgName="TechViet"
        currentUserId={CURRENT_USER_ID}
        currentUserName="Nguyễn Minh Quân"
        currentUserEmail="quan@techviet.vn"
        memberRole="owner"
        initialSlots={[]}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Tạo nhanh nhiều khung/i }));
    fireEvent.change(screen.getByLabelText(/Ngày phỏng vấn/i), {
      target: { value: "2026-09-15" },
    });
    fireEvent.change(screen.getByLabelText(/Từ giờ/i), {
      target: { value: "09:00" },
    });
    fireEvent.change(screen.getByLabelText(/Đến giờ/i), {
      target: { value: "11:00" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Mở 2 khung giờ/i }));

    await waitFor(() => {
      expect(mockCreateAvailabilitySlotsBatchAction).toHaveBeenCalledWith("techviet", [
        {
          startAt: "2026-09-15T02:00:00.000Z",
          endAt: "2026-09-15T03:00:00.000Z",
        },
        {
          startAt: "2026-09-15T03:00:00.000Z",
          endAt: "2026-09-15T04:00:00.000Z",
        },
      ]);
    });

    expect(
      await screen.findByTestId("availability-slot-11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("availability-slot-22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    ).toBeInTheDocument();
  });
});
