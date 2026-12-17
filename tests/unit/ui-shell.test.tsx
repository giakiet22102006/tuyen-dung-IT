import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { PublicShell } from "@/components/layouts/public-shell";
import { CandidateShell } from "@/components/layouts/candidate-shell";
import { WorkspaceShell } from "@/components/layouts/workspace-shell";

afterEach(() => {
  cleanup();
});

describe("PublicShell and CopilotDrawerPlaceholder", () => {
  it("renders Trợ lý AI trigger in header without floating z-[9000] button, toggles with Ctrl+K and closes on Escape", () => {
    const { container } = render(
      <PublicShell>
        <div>Nội dung trang công khai</div>
      </PublicShell>,
    );

    expect(screen.getByRole("link", { name: /VN\.ITJobs/i })).toBeInTheDocument();
    expect(screen.getByText("Nội dung trang công khai")).toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: /Trợ lý AI/i });
    expect(trigger).toBeInTheDocument();
    expect(container.querySelector(".z-\\[9000\\]")).toBeNull();

    // Drawer is initially closed
    expect(screen.queryByRole("dialog", { name: /Trợ lý nghề nghiệp AI/i })).not.toBeInTheDocument();

    // Open with Ctrl+K
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: /Trợ lý nghề nghiệp AI/i })).toBeInTheDocument();

    // Close with Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Trợ lý nghề nghiệp AI/i })).not.toBeInTheDocument();

    // Open by clicking trigger button and close by clicking backdrop
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: /Trợ lý nghề nghiệp AI/i })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("sheet-backdrop"));
    expect(screen.queryByRole("dialog", { name: /Trợ lý nghề nghiệp AI/i })).not.toBeInTheDocument();
  });
});

describe("CandidateShell", () => {
  it("renders all candidate sub-navigation links", () => {
    render(
      <CandidateShell
        user={{ name: "Nguyễn Minh", email: "dev.minh@example.com" }}
        currentPath="/candidate/profile"
      >
        <div>Hồ sơ ứng viên</div>
      </CandidateShell>,
    );

    expect(screen.getByRole("link", { name: /Hồ sơ & CV/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Đơn ứng tuyển/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Lời mời/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bảo mật 2FA/i })).toBeInTheDocument();
  });
});

describe("WorkspaceShell", () => {
  it("renders active org name, slug context, and mapped Vietnamese role label", () => {
    render(
      <WorkspaceShell
        org={{ name: "FPT Software", slug: "fpt-software" }}
        memberRole="recruiter"
        userOrgs={[
          { name: "FPT Software", slug: "fpt-software" },
          { name: "TechViet Labs", slug: "techviet-labs" },
        ]}
      >
        <div>Bảng điều khiển ATS</div>
      </WorkspaceShell>,
    );

    expect(screen.getByText("FPT Software")).toBeInTheDocument();
    expect(screen.getByText("/workspace/fpt-software")).toBeInTheDocument();
    expect(screen.getByText("HR Recruiter")).toBeInTheDocument();
    expect(screen.getByText("Bảng điều khiển ATS")).toBeInTheDocument();
  });
});

describe("globals.css design system tokens", () => {
  it("contains all required semantic CSS custom properties, :user-invalid, and reduced-motion rule", () => {
    const cssPath = path.resolve(process.cwd(), "src/app/globals.css");
    const css = fs.readFileSync(cssPath, "utf8");

    const requiredTokens = [
      "--bg-canvas: #fafaf8",
      "--bg-surface: #ffffff",
      "--bg-subtle: #f3f2ee",
      "--border-default: #e7e5e4",
      "--border-strong: #d6d3d1",
      "--text-primary: #0f172a",
      "--text-secondary: #334155",
      "--text-muted: #526074",
      "--accent-primary: #1d4ed8",
      "--accent-primary-hover: #1e40af",
      "--accent-primary-soft: #eff6ff",
      "--on-primary: #ffffff",
      "--status-success: #059669",
      "--status-warning: #d97706",
      "--status-danger: #dc2626",
    ];

    for (const token of requiredTokens) {
      expect(css.toLowerCase()).toContain(token);
    }

    expect(css).toContain(":user-invalid");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
