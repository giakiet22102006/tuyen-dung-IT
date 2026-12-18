import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TwoFactorSetupCard } from "@/features/auth/components/two-factor-setup-card";

const mockRefresh = vi.fn();
const mockEnableTwoFactor = vi.fn();
const mockVerifyTotp = vi.fn();
const mockDisableTwoFactor = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    twoFactor: {
      enable: (...args: unknown[]) => mockEnableTwoFactor(...args),
      verifyTotp: (...args: unknown[]) => mockVerifyTotp(...args),
      disable: (...args: unknown[]) => mockDisableTwoFactor(...args),
    },
  },
}));

const SAMPLE_TOTP_URI =
  "otpauth://totp/VN.ITJobs:admin%40vnitjobs.me?secret=JBSWY3DPEHPK3PXP&issuer=VN.ITJobs&algorithm=SHA1&digits=6&period=30";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TwoFactorSetupCard zero-network QR SVG", () => {
  it("renders a scannable inline SVG QR code from totpURI with zero outbound network calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    mockEnableTwoFactor.mockResolvedValueOnce({
      data: {
        totpURI: SAMPLE_TOTP_URI,
        backupCodes: ["111111-aaaaaa", "222222-bbbbbb"],
      },
      error: null,
    });

    const { container } = render(
      <TwoFactorSetupCard initialEnabled={false} userEmail="admin@vnitjobs.me" enforce2fa />,
    );

    const passwordInput = screen.getByLabelText(/Xác nhận mật khẩu hiện tại/i);
    fireEvent.change(passwordInput, { target: { value: "StrongPass123!" } });
    fireEvent.click(screen.getByRole("button", { name: /Bắt đầu thiết lập 2FA/i }));

    await waitFor(() => {
      expect(mockEnableTwoFactor).toHaveBeenCalledWith({ password: "StrongPass123!" });
    });

    const qrSvg = await screen.findByTestId("totp-qr-svg");
    expect(qrSvg.tagName.toLowerCase()).toBe("svg");
    expect(qrSvg.getAttribute("role")).toBe("img");

    const viewBox = qrSvg.getAttribute("viewBox") ?? "";
    const parts = viewBox.split(" ").map(Number);
    expect(parts).toHaveLength(4);
    expect(parts[2]).toBeGreaterThanOrEqual(29); // >= 21 modules + 2 * 4 quiet-zone modules
    expect(parts[2]).toBe(parts[3]);

    const bgRect = qrSvg.querySelector("rect");
    expect(bgRect?.getAttribute("fill")).toBe("#FFFFFF");

    const qrPath = qrSvg.querySelector("path");
    expect(qrPath).not.toBeNull();
    expect((qrPath?.getAttribute("d") ?? "").length).toBeGreaterThan(100);
    expect(qrPath?.getAttribute("fill")).toBe("#09090B");

    // Manual secret key & copy button rendered alongside QR
    expect(screen.getByTestId("totp-secret")).toHaveTextContent("JBSWY3DPEHPK3PXP");
    expect(screen.getByTestId("totp-uri")).toHaveTextContent(SAMPLE_TOTP_URI);
    expect(screen.getByRole("button", { name: /Sao chép khóa/i })).toBeInTheDocument();

    // Strictly zero external image tags or network fetch calls leaking TOTP secret
    expect(container.querySelector("img")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
