import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CandidateProfileForm } from "@/features/candidate/profile/components/candidate-profile-form";
import { CvVaultManager } from "@/features/candidate/cvs/components/cv-vault-manager";
import { PrivacyBlockManager } from "@/features/candidate/privacy/components/privacy-block-manager";
import type { CandidateProfileView } from "@/features/candidate/profile/service";
import type { CandidateCvItem } from "@/features/candidate/cvs/service";
import type { CandidatePrivacyBlocks } from "@/features/candidate/privacy/service";
import { MAX_CV_SIZE_BYTES } from "@/lib/constants";

const mockUpsertProfile = vi.fn();
const mockGeneratePdf = vi.fn();
const mockSetDefaultCv = vi.fn();
const mockRenameCv = vi.fn();
const mockDeleteCv = vi.fn();
const mockBlockCompany = vi.fn();
const mockUnblockCompany = vi.fn();
const mockBlockDomain = vi.fn();
const mockUnblockDomain = vi.fn();

vi.mock("@/features/candidate/profile/actions", () => ({
  upsertCandidateProfileAction: (...args: unknown[]) => mockUpsertProfile(...args),
  generateProfileCvAction: (...args: unknown[]) => mockGeneratePdf(...args),
}));

vi.mock("@/features/candidate/cvs/actions", () => ({
  setDefaultCvAction: (...args: unknown[]) => mockSetDefaultCv(...args),
  renameCvAction: (...args: unknown[]) => mockRenameCv(...args),
  deleteCvAction: (...args: unknown[]) => mockDeleteCv(...args),
}));

vi.mock("@/features/candidate/privacy/actions", () => ({
  blockCompanyAction: (...args: unknown[]) => mockBlockCompany(...args),
  unblockCompanyAction: (...args: unknown[]) => mockUnblockCompany(...args),
  blockDomainAction: (...args: unknown[]) => mockBlockDomain(...args),
  unblockDomainAction: (...args: unknown[]) => mockUnblockDomain(...args),
}));

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

function buildProfileView(overrides?: Partial<CandidateProfileView["profile"]>, cvCount = 0): CandidateProfileView {
  return {
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Nguyễn Minh",
      email: "dev.minh@example.com",
      phone: "0901234567",
      avatarUrl: null,
      emailVerified: true,
    },
    profile: {
      userId: "11111111-1111-4111-8111-111111111111",
      headline: null,
      level: null,
      yearsOfExperience: null,
      bio: null,
      githubUrl: null,
      linkedinUrl: null,
      portfolioUrl: null,
      openToWork: false,
      expectedSalaryVndGross: null,
      preferredCitySlug: null,
      preferredWorkingForm: null,
      noticePeriod: null,
      skills: [],
      workExperience: [],
      projects: [],
      education: [],
      certificates: [],
      languages: [],
      profileCompletenessScore: 0,
      updatedAt: null,
      ...overrides,
    },
    cvCount,
    completeness: {
      score: 0,
      highTierUnlocked: false,
      checklist: [],
    },
  };
}

function buildCvItem(index: number, overrides?: Partial<CandidateCvItem>): CandidateCvItem {
  const id = `22222222-2222-4222-8222-22222222220${index}`;
  return {
    id,
    candidateUserId: "11111111-1111-4111-8111-111111111111",
    label: `Backend Senior CV #${index}`,
    source: index === 1 ? "generated_profile" : "uploaded_pdf",
    storageKey: `candidates/u1/cvs/${id}.pdf`,
    originalFilename: `backend-cv-${index}.pdf`,
    fileSizeBytes: 245_760,
    sha256Hash: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
    extractedTextPreview: "TypeScript Node.js PostgreSQL",
    hasExtractedText: true,
    isDefault: index === 1,
    createdAt: new Date("2026-03-01T10:00:00Z"),
    downloadUrl: `/api/candidate/cvs/${id}/file`,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CandidateProfileForm", () => {
  it("renders live completeness meter with tabular-nums, unlocks >= 60% badge, and has zero emojis", async () => {
    const highView = buildProfileView(
      {
        headline: "Senior Backend Engineer (Go / Node.js)",
        level: "senior",
        yearsOfExperience: 5,
        bio: "Kỹ sư phần mềm chuyên xây dựng hệ thống phân tán và API hiệu năng cao.",
        preferredCitySlug: "ho-chi-minh",
        preferredWorkingForm: "hybrid",
        expectedSalaryVndGross: 45_000_000,
        skills: [{ name: "TypeScript", slug: "typescript", years: 4 }],
      },
      1
    );

    const { container } = render(
      <CandidateProfileForm
        initialView={highView}
        availableSkills={[{ name: "Go", canonicalSlug: "go", category: "language" }]}
      />
    );

    const scoreEl = screen.getByTestId("profile-completeness-score");
    expect(scoreEl).toHaveTextContent("75%");
    expect(scoreEl.className).toContain("tabular-nums");
    expect(screen.getByTestId("high-tier-badge")).toHaveTextContent(/10 đơn\/24 giờ/i);
    expect(container.textContent).not.toMatch(EMOJI_REGEX);

    mockGeneratePdf.mockResolvedValue({
      ok: true,
      cv: buildCvItem(1),
    });

    fireEvent.click(screen.getByRole("button", { name: /Tạo CV PDF từ hồ sơ/i }));
    await waitFor(() => {
      expect(mockGeneratePdf).toHaveBeenCalledTimes(1);
    });
  });

  it("shows low-tier hint below 60% and toggles openToWork switch with PDPL notice", () => {
    const lowView = buildProfileView({}, 0);

    render(<CandidateProfileForm initialView={lowView} availableSkills={[]} />);

    expect(screen.getByTestId("profile-completeness-score")).toHaveTextContent("0%");
    expect(screen.getByTestId("low-tier-badge")).toHaveTextContent(/60%/i);

    const toggle = screen.getByRole("switch", { name: /Sẵn sàng nhận việc/i });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/91\/2025\/QH15/i)).toBeInTheDocument();
  });
});

describe("CvVaultManager", () => {
  it("disables upload at 5/5 quota, displays tabular-nums & SHA-256 prefix, and has zero emojis", () => {
    const fiveCvs = [1, 2, 3, 4, 5].map((i) => buildCvItem(i));

    const { container } = render(<CvVaultManager initialCvs={fiveCvs} />);

    const counter = screen.getByTestId("cv-quota-counter");
    expect(counter).toHaveTextContent("5/5");
    expect(counter.className).toContain("tabular-nums");

    expect(screen.getByTestId("cv-quota-reached-banner")).toBeInTheDocument();
    expect(screen.getByLabelText(/Chọn tệp PDF/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /Tải CV lên/i })).toBeDisabled();

    expect(screen.getByText("Mặc định")).toBeInTheDocument();
    expect(screen.getAllByText(/SHA-256: a1b2c3d4e5f6/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Xem \/ Tải PDF/i })[0]).toHaveAttribute(
      "href",
      fiveCvs[0]!.downloadUrl
    );
    expect(container.textContent).not.toMatch(EMOJI_REGEX);
  });

  it("rejects > 4MB PDF client-side and shows server pdfScanner errors in aria-live region", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<CvVaultManager initialCvs={[buildCvItem(1)]} />);

    const fileInput = screen.getByLabelText(/Chọn tệp PDF/i);
    const oversizedFile = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(oversizedFile, "size", { value: MAX_CV_SIZE_BYTES + 1024 });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    expect(screen.getByRole("alert")).toHaveTextContent(/vượt quá giới hạn 4 MB/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Valid size PDF rejected by server pdfScanner
    const validFile = new File(["%PDF-1.7 /JavaScript"], "evil.pdf", {
      type: "application/pdf",
    });
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: "Tệp PDF chứa mã JavaScript nhúng không được phép.",
          code: "PDF_FORBIDDEN_ACTION",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );

    fireEvent.change(fileInput, { target: { files: [validFile] } });
    fireEvent.click(screen.getByRole("button", { name: /Tải CV lên/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/JavaScript nhúng/i);
    });
  });
});

describe("PrivacyBlockManager", () => {
  it("renders blocked lists, warns on free webmail, submits corporate domain, and has zero emojis", async () => {
    const initialBlocks: CandidatePrivacyBlocks = {
      companies: [
        {
          organizationId: "33333333-3333-4333-8333-333333333333",
          name: "OldCorp VN",
          slug: "oldcorp-vn",
          logoUrl: null,
          verifiedEmailDomains: ["oldcorp.vn"],
          createdAt: new Date("2026-03-01T00:00:00Z"),
        },
      ],
      domains: [{ emailDomain: "legacy.vn", createdAt: new Date("2026-03-01T00:00:00Z") }],
    };

    const { container } = render(
      <PrivacyBlockManager
        initialBlocks={initialBlocks}
        verifiedCompanies={[
          {
            id: "44444444-4444-4444-8444-444444444444",
            name: "TechViet Labs",
            slug: "techviet-labs",
            verifiedEmailDomains: ["techviet.vn"],
          },
        ]}
      />
    );

    expect(screen.getByText(/tự động chuyển sang trạng thái Đã hủy do chặn/i)).toBeInTheDocument();
    expect(screen.getByText("OldCorp VN")).toBeInTheDocument();
    expect(screen.getByText("legacy.vn")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(EMOJI_REGEX);

    const domainInput = screen.getByLabelText(/Tên miền email công ty/i);
    fireEvent.change(domainInput, { target: { value: "gmail.com" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/email cá nhân miễn phí/i);

    mockBlockDomain.mockResolvedValueOnce({
      ok: true,
      result: {
        emailDomain: "techviet.vn",
        matchedOrganizationCount: 1,
        cancelledInvitesCount: 2,
      },
    });

    fireEvent.change(domainInput, { target: { value: "techviet.vn" } });
    fireEvent.click(screen.getByRole("button", { name: /Chặn tên miền/i }));

    await waitFor(() => {
      expect(mockBlockDomain).toHaveBeenCalledWith("techviet.vn");
    });
    expect(screen.getAllByText("techviet.vn").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("status")).toHaveTextContent(/tự động hủy 2 lời mời/i);
  });
});
