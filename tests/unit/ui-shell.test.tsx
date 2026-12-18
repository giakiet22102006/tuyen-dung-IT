import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { PublicShell } from "@/components/layouts/public-shell";
import { CandidateShell } from "@/components/layouts/candidate-shell";
import { WorkspaceShell } from "@/components/layouts/workspace-shell";
import { HomeMarqueeBand } from "@/components/home/home-marquee-band";
import { PlayfulBentoGrid } from "@/components/home/playful-bento-grid";
import { PlayfulHeroStage } from "@/components/home/playful-hero-stage";
import { TechLogo } from "@/components/icons/tech-logos";
import { KineticMarquee } from "@/components/motion/kinetic-marquee";
import { getCompanyMonogramTone, getSkillCategoryTone } from "@/lib/brand-color";

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockSignOut = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
  usePathname: () => null,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signOut: (...args: unknown[]) => mockSignOut(...args),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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

  it("renders the inline SVG BrandMark inside the brand link with a single view-transition-name", () => {
    const { container } = render(
      <PublicShell heroTone="dark">
        <div>Trang chủ</div>
      </PublicShell>,
    );

    const brandLink = screen.getByRole("link", { name: /VN\.ITJobs/i });
    expect(brandLink.querySelector("svg.vn-brand")).not.toBeNull();
    expect(container.querySelector("header")?.getAttribute("data-tone")).toBe("dark");

    const named = Array.from(container.querySelectorAll<SVGElement>("svg.vn-brand")).filter(
      (node) => node.style.getPropertyValue("view-transition-name") === "brand-mark",
    );
    expect(named.length).toBeLessThanOrEqual(1);
  });

  it("exposes a direct Đăng xuất action in the user menu without nested button>a elements", async () => {
    mockSignOut.mockResolvedValue({ data: { success: true }, error: null });

    const { container } = render(
      <PublicShell user={{ name: "Nguyễn Minh", email: "dev.minh@example.com" }}>
        <div>Trang công khai</div>
      </PublicShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Nguyễn Minh/i }));
    expect(container.querySelector("button a")).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Ứng viên/i }).tagName).toBe("A");

    const signOutItem = screen.getByRole("menuitem", { name: /Đăng xuất/i });
    expect(signOutItem).toBeInTheDocument();

    fireEvent.click(signOutItem);

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith("/");
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });
});

describe("KineticMarquee WCAG 2.2.2 pause control", () => {
  it("renders a keyboard button that flips Tạm dừng / Chạy tiếp without aria-pressed and pauses the track", () => {
    const { container } = render(
      <KineticMarquee
        label="Kỹ năng IT phổ biến"
        items={[
          <a key="ts" href="#typescript">
            TypeScript
          </a>,
          <button key="go" type="button">
            Go
          </button>,
        ]}
      />,
    );

    const region = screen.getByRole("region", { name: "Kỹ năng IT phổ biến" });
    expect(region.getAttribute("data-paused")).toBe("false");

    // Clone row stays hidden from screen readers and tab order via aria-hidden + tabIndex=-1,
    // without `inert` so pointer hover & clicks work 100% across both copies.
    const clone = container.querySelector(".vn-marquee-clone");
    expect(clone?.getAttribute("aria-hidden")).toBe("true");
    expect(clone?.hasAttribute("inert")).toBe(false);
    const clonedInteractive = clone?.querySelectorAll("a, button") ?? [];
    expect(clonedInteractive.length).toBe(2);
    for (const el of clonedInteractive) {
      expect(el.getAttribute("tabindex")).toBe("-1");
    }

    const pauseButton = screen.getByRole("button", { name: "Tạm dừng" });
    expect(pauseButton.tagName).toBe("BUTTON");
    expect(pauseButton.hasAttribute("aria-pressed")).toBe(false);

    fireEvent.click(pauseButton);
    expect(region.getAttribute("data-paused")).toBe("true");

    const resumeButton = screen.getByRole("button", { name: "Chạy tiếp" });
    expect(resumeButton.hasAttribute("aria-pressed")).toBe(false);

    fireEvent.click(resumeButton);
    expect(region.getAttribute("data-paused")).toBe("false");
    expect(screen.getByRole("button", { name: "Tạm dừng" })).toBeInTheDocument();
  });

  it("renders HomeMarqueeBand cleanly without a visible pause button (hover/focus-pause)", () => {
    render(
      <HomeMarqueeBand
        skills={[
          { label: "TypeScript", href: "/viec-lam-it/typescript", category: "language" },
          { label: "Go", href: "/viec-lam-it/go", category: "language" },
        ]}
      />,
    );

    expect(screen.queryByRole("button", { name: /Tạm dừng|Chạy tiếp/i })).toBeNull();
    expect(screen.getByRole("region", { name: "Kỹ năng IT phổ biến" })).toBeInTheDocument();
  });

  it("renders PlayfulHeroStage and PlayfulBentoGrid interactive toys without emojis", () => {
    const emojiRe = /\p{Extended_Pictographic}/u;

    const { container: heroContainer } = render(<PlayfulHeroStage />);
    expect(emojiRe.test(heroContainer.textContent ?? "")).toBe(false);
    const saveDemoBtn = screen.getByRole("button", { name: "Lưu thử tin minh họa" });
    fireEvent.click(saveDemoBtn);
    expect(screen.getByText("Đã lưu!")).toBeInTheDocument();

    cleanup();

    render(
      <PlayfulHeroStage
        jobs={[
          {
            id: "j1",
            href: "/jobs/vng-fullstack",
            title: "Senior Fullstack Engineer",
            companyName: "VNG Corporation",
            companySlug: "vng-corporation",
            companyLogoUrl: "/logos/companies/vng-corporation.svg",
            hasVerifiedDomain: true,
            isPortfolioDemo: true,
            locationLabel: "TP. Hồ Chí Minh · Hybrid",
            salaryPrimary: "45 – 65 triệu",
            salarySubtext: "Gross / tháng · Chuẩn Luật Thuế 2026",
            skills: [{ name: "TypeScript" }],
          },
          {
            id: "j2",
            href: "/jobs/momo-backend-go",
            title: "Staff Backend Engineer (Go)",
            companyName: "MoMo",
            companySlug: "momo",
            companyLogoUrl: "/logos/companies/momo.svg",
            hasVerifiedDomain: true,
            isPortfolioDemo: true,
            locationLabel: "TP. Hồ Chí Minh · Hybrid",
            salaryPrimary: "55 – 80 triệu",
            salarySubtext: "Gross / tháng · Chuẩn Luật Thuế 2026",
            skills: [{ name: "Go" }],
          },
        ]}
      />,
    );
    expect(screen.getByText("Senior Fullstack Engineer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Xem việc làm 2: Staff Backend Engineer/i }));
    expect(screen.getByText("Staff Backend Engineer (Go)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Xem ngay/i })).toHaveAttribute(
      "href",
      "/jobs/momo-backend-go",
    );

    cleanup();

    const { container: bentoContainer } = render(<PlayfulBentoGrid />);
    expect(emojiRe.test(bentoContainer.textContent ?? "")).toBe(false);
    expect(bentoContainer.textContent ?? "").not.toContain("NaN");
    fireEvent.click(screen.getByRole("button", { name: "55tr" }));
    expect(screen.getByText("55 triệu ₫")).toBeInTheDocument();
    expect(bentoContainer.textContent ?? "").not.toContain("NaN");

    fireEvent.click(screen.getByRole("radio", { name: /Thứ Sáu/i }));
    expect(screen.getByText(/Đã chốt Thứ Sáu/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Nộp thử Scorecard để mở khóa điểm đồng đội/i }),
    );
    expect(screen.getByText(/Mở khóa nhận xét đồng đội/i)).toBeInTheDocument();
    expect(bentoContainer.querySelector(".lucide-sparkles")).toBeNull();
  });

  it("renders bespoke TechLogo SVG marks and removes generic Lucide Sparkles from PublicShell and Marquee", () => {
    const { container: shellContainer } = render(
      <PublicShell>
        <div>Nội dung</div>
      </PublicShell>,
    );
    expect(shellContainer.querySelector(".lucide-sparkles")).toBeNull();
    cleanup();

    const { container: marqueeContainer } = render(
      <HomeMarqueeBand
        skills={[
          { label: "TypeScript", href: "/viec-lam-it/typescript", category: "language" },
          { label: "PostgreSQL", href: "/viec-lam-it/postgresql", category: "database" },
          { label: "Docker", href: "/viec-lam-it/docker", category: "cloud_devops" },
        ]}
      />,
    );
    expect(marqueeContainer.querySelector(".lucide-sparkles")).toBeNull();
    expect(marqueeContainer.querySelectorAll("svg").length).toBeGreaterThanOrEqual(6);
    cleanup();

    for (const stack of ["TypeScript", "Next.js", "React", "Docker", "Kubernetes", "PostgreSQL", "AWS", "Go", "Rust", "CustomStack"]) {
      const { container } = render(<TechLogo name={stack} />);
      const svg = container.querySelector("svg");
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      cleanup();
    }
  });
});

describe("CandidateShell", () => {
  it("renders BrandMark, all candidate sub-navigation links, and direct sign-out button", () => {
    const { container } = render(
      <CandidateShell
        user={{ name: "Nguyễn Minh", email: "dev.minh@example.com" }}
        currentPath="/candidate/profile"
      >
        <div>Hồ sơ ứng viên</div>
      </CandidateShell>,
    );

    expect(container.querySelector("svg.vn-brand")).not.toBeNull();
    expect(screen.getByRole("link", { name: /Hồ sơ & CV/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Đơn ứng tuyển/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Lời mời/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Bảo mật 2FA/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Đăng xuất/i })).toBeInTheDocument();
  });
});

describe("WorkspaceShell", () => {
  it("renders BrandMark, active org name, slug context, Vietnamese role label, and valid menu items", () => {
    const { container } = render(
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

    expect(container.querySelector("svg.vn-brand")).not.toBeNull();
    expect(screen.getByText("FPT Software")).toBeInTheDocument();
    expect(screen.getByText("/workspace/fpt-software")).toBeInTheDocument();
    expect(screen.getByText("HR Recruiter")).toBeInTheDocument();
    expect(screen.getByText("Bảng điều khiển ATS")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Đăng xuất/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /FPT Software/i }));
    expect(container.querySelector("button a")).toBeNull();
  });
});

describe("globals.css design system tokens (v2.1 Kinetic Tri-Tone)", () => {
  const cssPath = path.resolve(process.cwd(), "src/app/globals.css");
  const css = fs.readFileSync(cssPath, "utf8");
  const lower = css.toLowerCase();

  it("contains all required v2.1 Kinetic Tri-Tone semantic CSS custom properties", () => {
    const requiredTokens = [
      "--bg-canvas: #fafafa",
      "--bg-surface: #ffffff",
      "--bg-subtle: #f4f4f5",
      "--border-default: #e4e4e7",
      "--border-strong: #d4d4d8",
      "--text-primary: #09090b",
      "--text-secondary: #3f3f46",
      "--text-muted: #52525b",
      "--stage-bg: #0b101b",
      "--stage-surface: #111827",
      "--stage-elevated: #1a2234",
      "--stage-text: #fafafa",
      "--stage-text-muted: #a1a1aa",
      "--accent-primary: #059669",
      "--accent-primary-hover: #047857",
      "--accent-primary-soft: #ecfdf5",
      "--accent-signal: #10b981",
      "--accent-signal-bright: #34d399",
      "--accent-sky: #0284c7",
      "--accent-sky-hover: #0369a1",
      "--accent-sky-soft: #e0f2fe",
      "--accent-sky-text: #075985",
      "--accent-sky-bright: #38bdf8",
      "--accent-coral: #ea580c",
      "--accent-coral-hover: #c2410c",
      "--accent-coral-soft: #fff7ed",
      "--accent-coral-text: #9a3412",
      "--accent-coral-bright: #fb923c",
      "--accent-amber-bright: #fbbf24",
      "--on-primary: #ffffff",
      "--status-success: #059669",
      "--status-warning: #d97706",
      "--status-danger: #dc2626",
      "--ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1)",
      "--font-display: var(--font-jakarta)",
    ];

    for (const token of requiredTokens) {
      expect(lower).toContain(token);
    }

    // Spring easing: linear() upgrade with a cubic-bezier fallback.
    expect(css).toMatch(/--ease-spring:\s*cubic-bezier\(/);
    expect(css).toMatch(/--ease-spring:\s*linear\(/);
    expect(css).toContain(":user-invalid");
    expect(css).toMatch(/html,\s*body\s*\{\s*overflow-x:\s*clip;/);
  });

  it("maps deterministic company monogram and skill category tones cleanly", () => {
    const toneA = getCompanyMonogramTone("techviet-labs");
    const toneB = getCompanyMonogramTone("techviet-labs");
    expect(toneA).toEqual(toneB);
    expect(toneA.bg).toMatch(/^bg-\[#/);
    expect(toneA.text).toMatch(/^text-\[#/);
    expect(toneA.border).toMatch(/^border-\[#/);

    expect(getSkillCategoryTone("TypeScript").family).toBe("sky");
    expect(getSkillCategoryTone("language", "Next.js").family).toBe("sky");
    expect(getSkillCategoryTone("Go").family).toBe("emerald");
    expect(getSkillCategoryTone("database", "PostgreSQL").family).toBe("emerald");
    expect(getSkillCategoryTone("cloud_devops", "Docker").family).toBe("coral");
    expect(getSkillCategoryTone("Kubernetes").family).toBe("coral");
    expect(getSkillCategoryTone("Python AI").family).toBe("amber");
    expect(getSkillCategoryTone("ai_data", "Kafka").family).toBe("amber");
  });

  it("uses opt-in reduced motion instead of the global 0.01ms override", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("prefers-reduced-motion: no-preference");
    expect(css).not.toContain("animation-duration: 0.01ms");
    expect(css).not.toMatch(/transition:\s*all/);
    expect(css).toContain("@view-transition");
    expect(css).toMatch(/::view-transition-old\(\*\)[\s\S]*animation:\s*none\s*!important/);
  });

  it("declares GPU-only kinetic keyframes and scroll-driven reveal with timeline after shorthand", () => {
    for (const name of [
      "vn-marquee-x",
      "vn-marquee-y",
      "vn-page-enter",
      "vn-shake",
      "vn-logo-draw",
      "vn-scroll-reveal",
    ]) {
      expect(css).toContain(`@keyframes ${name}`);
    }

    expect(css).toContain("@supports ((animation-timeline: view()) and (animation-range: entry))");
    const revealBlock = css.slice(css.indexOf(".vn-reveal {"));
    const shorthandIdx = revealBlock.indexOf("animation: vn-scroll-reveal");
    const timelineIdx = revealBlock.indexOf("animation-timeline: view()");
    const rangeIdx = revealBlock.indexOf("animation-range:");
    expect(shorthandIdx).toBeGreaterThanOrEqual(0);
    expect(timelineIdx).toBeGreaterThan(shorthandIdx);
    expect(rangeIdx).toBeGreaterThan(shorthandIdx);
  });
});
