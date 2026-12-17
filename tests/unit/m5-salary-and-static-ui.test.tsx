import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { SalaryCalculatorClient } from "@/features/salary/components/salary-calculator-client";
import { ContactFeedbackForm } from "@/features/contact/components/contact-feedback-form";
import { grossToNet2026, netToGross2026 } from "@/features/salary/calculator-2026";
import { submitContactFeedbackAction } from "@/features/admin/ops-actions";

vi.mock("@/features/admin/ops-actions", () => ({
  submitContactFeedbackAction: vi.fn(),
}));

const mockedSubmitContactFeedbackAction = vi.mocked(submitContactFeedbackAction);

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const VND_FMT = new Intl.NumberFormat("vi-VN");
const fmtVnd = (n: number) => `${VND_FMT.format(Math.round(n))} ₫`;

afterEach(() => {
  cleanup();
  mockedSubmitContactFeedbackAction.mockReset();
});

describe("SalaryCalculatorClient", () => {
  it("renders default 50M Gross -> Net with Decree 161/2026 (50.6M cap) and zero emojis", () => {
    const { container } = render(<SalaryCalculatorClient />);

    const expected = grossToNet2026({
      grossVnd: 50_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-07-01T00:00:00+07:00"),
    });

    expect(screen.getByTestId("active-sihi-cap").textContent).toBe(fmtVnd(50_600_000));
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(fmtVnd(expected.netVnd));
    expect(screen.getByTestId("employer-total-cost").textContent).toBe(
      fmtVnd(expected.employerTotalCostVnd)
    );
    expect(EMOJI_RE.test(container.textContent ?? "")).toBe(false);
  });

  it("toggles between Gross -> Net and Net -> Gross accurately", () => {
    render(<SalaryCalculatorClient initialAmountVnd={35_000_000} />);

    const grossToNetBtn = screen.getByRole("button", { name: /Gross → Net/i });
    const netToGrossBtn = screen.getByRole("button", { name: /Net → Gross/i });

    expect(grossToNetBtn.getAttribute("aria-pressed")).toBe("true");
    expect(netToGrossBtn.getAttribute("aria-pressed")).toBe("false");

    const g2nExpected = grossToNet2026({
      grossVnd: 35_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-07-01T00:00:00+07:00"),
    });
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(
      fmtVnd(g2nExpected.netVnd)
    );

    fireEvent.click(netToGrossBtn);
    expect(netToGrossBtn.getAttribute("aria-pressed")).toBe("true");
    expect(grossToNetBtn.getAttribute("aria-pressed")).toBe("false");

    const n2gExpected = netToGross2026({
      netVnd: 35_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-07-01T00:00:00+07:00"),
    });
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(
      fmtVnd(n2gExpected.grossVnd)
    );
    expect(screen.getByTestId("breakdown-gross").textContent).toBe(fmtVnd(n2gExpected.grossVnd));
  });

  it("switches Decree 161/2026 effective date between 50.6M cap and 46.8M cap", () => {
    render(<SalaryCalculatorClient />);

    // Pick 70tr preset so gross exceeds both 46.8M and 50.6M caps
    fireEvent.click(screen.getByRole("button", { name: "70tr" }));

    const h2Expected = grossToNet2026({
      grossVnd: 70_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-07-01T00:00:00+07:00"),
    });
    expect(screen.getByTestId("active-sihi-cap").textContent).toBe(fmtVnd(50_600_000));
    expect(screen.getByTestId("breakdown-bhxh").textContent).toBe(`-${fmtVnd(4_048_000)}`);
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(
      fmtVnd(h2Expected.netVnd)
    );

    // Switch to H1 2026 (01/01 - 30/06/2026, 46.8M cap)
    fireEvent.click(screen.getByRole("button", { name: /01\/01 – 30\/06\/2026/i }));

    const h1Expected = grossToNet2026({
      grossVnd: 70_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-06-30T00:00:00+07:00"),
    });
    expect(screen.getByTestId("active-sihi-cap").textContent).toBe(fmtVnd(46_800_000));
    expect(screen.getByTestId("breakdown-bhxh").textContent).toBe(`-${fmtVnd(3_744_000)}`);
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(
      fmtVnd(h1Expected.netVnd)
    );
    expect(h1Expected.netVnd).not.toBe(h2Expected.netVnd);
  });

  it("updates dependent deduction and net salary when using the dependents stepper", () => {
    render(<SalaryCalculatorClient initialAmountVnd={50_000_000} />);

    const incBtn = screen.getByRole("button", { name: "Tăng số người phụ thuộc" });
    const decBtn = screen.getByRole("button", { name: "Giảm số người phụ thuộc" });

    expect(screen.getByTestId("dependents-count").textContent).toBe("0");
    expect(screen.getByTestId("breakdown-dependent-deduction").textContent).toBe(`-${fmtVnd(0)}`);

    fireEvent.click(incBtn);
    fireEvent.click(incBtn);

    const withTwoDeps = grossToNet2026({
      grossVnd: 50_000_000,
      dependents: 2,
      region: 1,
      effectiveDate: new Date("2026-07-01T00:00:00+07:00"),
    });
    expect(screen.getByTestId("dependents-count").textContent).toBe("2");
    expect(screen.getByTestId("breakdown-dependent-deduction").textContent).toBe(
      `-${fmtVnd(12_400_000)}`
    );
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(
      fmtVnd(withTwoDeps.netVnd)
    );

    fireEvent.click(decBtn);
    expect(screen.getByTestId("dependents-count").textContent).toBe("1");
    expect(screen.getByTestId("breakdown-dependent-deduction").textContent).toBe(
      `-${fmtVnd(6_200_000)}`
    );
  });

  it("supports switching currency to USD with editable exchange rate", () => {
    render(<SalaryCalculatorClient initialAmountVnd={51_000_000} />);

    fireEvent.click(screen.getByRole("button", { name: "USD" }));
    const rateInput = screen.getByLabelText(/Tỷ giá quy đổi/i) as HTMLInputElement;
    expect(rateInput.value).toBe("25.500");

    fireEvent.click(screen.getByRole("button", { name: "$2,000" }));
    const expected = grossToNet2026({
      grossVnd: 51_000_000,
      dependents: 0,
      region: 1,
      effectiveDate: new Date("2026-07-01T00:00:00+07:00"),
    });
    expect(screen.getByTestId("primary-salary-output").textContent).toBe(fmtVnd(expected.netVnd));
  });
});

describe("ContactFeedbackForm", () => {
  it("submits valid guest feedback and displays confirmation with reportId", async () => {
    mockedSubmitContactFeedbackAction.mockResolvedValue({
      ok: true,
      reportId: "99999999-9999-4999-8999-999999999999",
      status: "open",
      createdAt: new Date("2026-07-01T00:00:00Z"),
    });

    render(<ContactFeedbackForm />);

    fireEvent.change(screen.getByLabelText(/Phân loại/i), {
      target: { value: "scam_job" },
    });
    fireEvent.change(screen.getByLabelText(/Tiêu đề ngắn gọn/i), {
      target: { value: "Báo cáo tin yêu cầu đặt cọc" },
    });
    fireEvent.change(screen.getByLabelText(/Nội dung chi tiết/i), {
      target: { value: "Tin tuyển dụng yêu cầu ứng viên chuyển khoản đặt cọc 500k trước phỏng vấn." },
    });
    fireEvent.change(screen.getByLabelText(/Email liên hệ/i), {
      target: { value: "dev@example.com" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Gửi phản hồi/i }));

    await waitFor(() => {
      expect(mockedSubmitContactFeedbackAction).toHaveBeenCalledWith({
        type: "scam_job",
        title: "Báo cáo tin yêu cầu đặt cọc",
        descriptionPlain:
          "Tin tuyển dụng yêu cầu ứng viên chuyển khoản đặt cọc 500k trước phỏng vấn.",
        reporterEmail: "dev@example.com",
      });
    });

    const statusAlert = await screen.findByRole("status");
    expect(statusAlert.textContent).toContain("99999999-9999-4999-8999-999999999999");
    expect((screen.getByLabelText(/Nội dung chi tiết/i) as HTMLTextAreaElement).value).toBe("");
  });

  it("shows server error alert when submission fails", async () => {
    mockedSubmitContactFeedbackAction.mockResolvedValue({
      ok: false,
      code: "RATE_LIMITED",
      statusCode: 429,
      error: "Bạn đã gửi quá nhiều phản hồi trong giờ qua. Vui lòng thử lại sau.",
    });

    render(<ContactFeedbackForm initialEmail="user@example.com" isAuthenticated />);

    fireEvent.change(screen.getByLabelText(/Nội dung chi tiết/i), {
      target: { value: "Đề xuất bổ sung bộ lọc theo lương Net theo từng thành phố." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi phản hồi/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("quá nhiều phản hồi");
  });

  it("blocks submission when description is too short or guest email is missing", async () => {
    render(<ContactFeedbackForm />);

    fireEvent.change(screen.getByLabelText(/Nội dung chi tiết/i), {
      target: { value: "Quá ngắn" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi phản hồi/i }));

    expect(screen.getByRole("alert").textContent).toContain("tối thiểu 10 ký tự");
    expect(mockedSubmitContactFeedbackAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Nội dung chi tiết/i), {
      target: { value: "Nội dung đủ dài nhưng chưa điền email liên hệ." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi phản hồi/i }));

    expect(screen.getByRole("alert").textContent).toContain("nhập email liên hệ");
    expect(mockedSubmitContactFeedbackAction).not.toHaveBeenCalled();
  });
});
