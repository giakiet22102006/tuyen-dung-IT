import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { SignUpForm } from "@/features/auth/components/sign-up-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: {
      email: vi.fn(),
      social: vi.fn(),
    },
    signUp: {
      email: vi.fn(),
    },
  },
}));

afterEach(() => {
  cleanup();
});

describe("SignInForm accessibility & autofill compliance", () => {
  it("uses semantic form, proper autofill attributes, spellcheck=false, and password toggle without blocking paste", () => {
    const { container } = render(<SignInForm nextPath="/workspace" />);

    const form = container.querySelector("form");
    expect(form).not.toBeNull();

    const emailInput = screen.getByLabelText(/Email/i) as HTMLInputElement;
    expect(emailInput.tagName).toBe("INPUT");
    expect(emailInput.type).toBe("email");
    expect(emailInput.getAttribute("autocomplete")).toBe("username");
    expect(emailInput.getAttribute("spellcheck")).toBe("false");
    expect(emailInput.required).toBe(true);
    expect(emailInput.getAttribute("aria-invalid")).toBe("false");

    const passwordInput = screen.getByLabelText(/^Mật khẩu/i) as HTMLInputElement;
    expect(passwordInput.tagName).toBe("INPUT");
    expect(passwordInput.type).toBe("password");
    expect(passwordInput.getAttribute("autocomplete")).toBe("current-password");
    expect(passwordInput.required).toBe(true);
    expect(passwordInput.getAttribute("aria-invalid")).toBe("false");

    // Must never block paste on password input
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    passwordInput.dispatchEvent(pasteEvent);
    expect(pasteEvent.defaultPrevented).toBe(false);

    // Show/hide password toggle
    const toggleBtn = screen.getByRole("button", { name: /Hiện mật khẩu/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe("text");
    const hideBtn = screen.getByRole("button", { name: /Ẩn mật khẩu/i });
    fireEvent.click(hideBtn);
    expect(passwordInput.type).toBe("password");

    // Google OAuth button
    expect(screen.getByRole("button", { name: /Tiếp tục với Google/i })).toBeInTheDocument();
  });
});

describe("SignUpForm accessibility, autofill & validate-after-interaction compliance", () => {
  it("renders single name field, new-password without confirm fields, hint above password via aria-describedby, and validates on blur", () => {
    const { container } = render(<SignUpForm nextPath="/candidate" />);

    const form = container.querySelector("form");
    expect(form).not.toBeNull();

    // Single full name input with autocomplete="name"
    const nameInput = screen.getByLabelText(/Họ và tên/i) as HTMLInputElement;
    expect(nameInput.getAttribute("autocomplete")).toBe("name");
    expect(nameInput.getAttribute("aria-invalid")).toBe("false");

    // Single email input (no confirm email)
    const emailInputs = container.querySelectorAll('input[type="email"]');
    expect(emailInputs).toHaveLength(1);
    const emailInput = emailInputs[0] as HTMLInputElement;
    expect(emailInput.getAttribute("autocomplete")).toBe("username");
    expect(emailInput.getAttribute("spellcheck")).toBe("false");
    expect(emailInput.getAttribute("aria-invalid")).toBe("false");

    // Single password input (no confirm password)
    const passwordInputs = container.querySelectorAll('input[type="password"]');
    expect(passwordInputs).toHaveLength(1);
    const passwordInput = passwordInputs[0] as HTMLInputElement;
    expect(passwordInput.getAttribute("autocomplete")).toBe("new-password");
    expect(passwordInput.getAttribute("aria-invalid")).toBe("false");

    // Password strength hint list placed ABOVE password input and linked via aria-describedby
    const describedBy = passwordInput.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    const hintIds = (describedBy ?? "").split(/\s+/).filter(Boolean);
    const hintElement = hintIds
      .map((id) => document.getElementById(id))
      .find((el) => el !== null && /8 ký tự/i.test(el.textContent ?? ""));
    expect(hintElement).toBeTruthy();
    // Node.DOCUMENT_POSITION_FOLLOWING (4) means passwordInput comes AFTER hintElement in DOM
    expect(
      (hintElement!.compareDocumentPosition(passwordInput) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    ).toBe(true);

    // No premature validation error on initial load; invalid blur flips aria-invalid to "true"
    fireEvent.change(emailInput, { target: { value: "not-an-email" } });
    fireEvent.blur(emailInput);
    expect(emailInput.getAttribute("aria-invalid")).toBe("true");

    fireEvent.change(passwordInput, { target: { value: "short" } });
    fireEvent.blur(passwordInput);
    expect(passwordInput.getAttribute("aria-invalid")).toBe("true");
  });
});
