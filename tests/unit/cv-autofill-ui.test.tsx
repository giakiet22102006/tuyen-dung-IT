import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  extractSafeProfileUrlsFromCvText,
  type CvProfileDraft,
} from "@/features/ai/cv-profile-autofill";
import type { CandidateCvItem } from "@/features/candidate/cvs/service";
import { CandidateProfileForm } from "@/features/candidate/profile/components/candidate-profile-form";
import {
  mergeProfileDraftIntoState,
  type ProfileFormMergeState,
  type SelectedAutofillSections,
} from "@/features/candidate/profile/components/cv-autofill-dialog";
import type { CandidateProfileView } from "@/features/candidate/profile/service";

const mockUpsertProfile = vi.fn();
const mockGeneratePdf = vi.fn();
const mockExtractProfileDraft = vi.fn();

vi.mock("@/features/candidate/profile/actions", () => ({
  upsertCandidateProfileAction: (...args: unknown[]) => mockUpsertProfile(...args),
  generateProfileCvAction: (...args: unknown[]) => mockGeneratePdf(...args),
}));

vi.mock("@/features/ai/cv-profile-autofill-actions", () => ({
  extractProfileDraftFromCvAction: (...args: unknown[]) => mockExtractProfileDraft(...args),
}));

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

function buildEmptyMergeState(overrides?: Partial<ProfileFormMergeState>): ProfileFormMergeState {
  return {
    headline: "",
    level: "",
    yearsOfExperience: "",
    bio: "",
    githubUrl: "",
    linkedinUrl: "",
    skills: [],
    workExperience: [],
    projects: [],
    education: [],
    certificates: [],
    languages: [],
    ...overrides,
  };
}

function buildSampleDraft(overrides?: Partial<CvProfileDraft>): CvProfileDraft {
  return {
    headline: "Senior Backend Engineer (Go / TypeScript)",
    level: "senior",
    yearsOfExperience: 5,
    bio: "Kỹ sư hệ thống phân tán và cơ sở dữ liệu PostgreSQL.",
    githubUrl: "https://github.com/dev-minh",
    linkedinUrl: "https://www.linkedin.com/in/dev-minh",
    skills: [
      { slug: "typescript", name: "TypeScript", years: 5 },
      { slug: "postgresql", name: "PostgreSQL", years: 4 },
    ],
    workExperience: [
      {
        company: "TechViet Labs",
        role: "Senior Backend Engineer",
        period: "2022 – Hiện tại",
        summary: "Xây dựng API hiệu năng cao.",
      },
    ],
    projects: [
      {
        name: "Mini-ATS Core",
        role: "Lead Dev",
        techStack: "TypeScript, PostgreSQL",
        summary: "Nền tảng quản lý ứng viên.",
        url: null,
      },
    ],
    education: [
      {
        school: "ĐH Bách Khoa TP.HCM",
        degree: "Kỹ thuật Phần mềm",
        period: "2016 – 2020",
      },
    ],
    certificates: [{ name: "AWS SAA-C03", issuer: "AWS", year: 2024 }],
    languages: [{ language: "Tiếng Anh", proficiency: "IELTS 7.5" }],
    ...overrides,
  };
}

const ALL_SECTIONS: SelectedAutofillSections = {
  basic: true,
  links: true,
  skills: true,
  workExperience: true,
  projects: true,
  educationCertsLangs: true,
};

function buildProfileView(
  overrides?: Partial<CandidateProfileView["profile"]>
): CandidateProfileView {
  return {
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Nguyễn Minh",
      email: "minh@example.com",
      phone: "0901234567",
      avatarUrl: null,
      emailVerified: true,
    },
    profile: {
      userId: "11111111-1111-4111-8111-111111111111",
      headline: "Existing Headline",
      level: "middle",
      yearsOfExperience: 3,
      bio: null,
      githubUrl: null,
      linkedinUrl: null,
      portfolioUrl: null,
      openToWork: false,
      expectedSalaryVndGross: null,
      preferredCitySlug: null,
      preferredWorkingForm: null,
      noticePeriod: null,
      skills: [{ slug: "typescript", name: "TypeScript", years: 3 }],
      workExperience: [],
      projects: [],
      education: [],
      certificates: [],
      languages: [],
      profileCompletenessScore: 30,
      updatedAt: null,
      ...overrides,
    },
    cvCount: 2,
    completeness: {
      score: 30,
      highTierUnlocked: false,
      checklist: [],
    },
  };
}

function buildCv(id: string, overrides?: Partial<CandidateCvItem>): CandidateCvItem {
  return {
    id,
    candidateUserId: "11111111-1111-4111-8111-111111111111",
    label: "Backend Senior CV.pdf",
    source: "uploaded_pdf",
    storageKey: `candidates/u1/cvs/${id}.pdf`,
    originalFilename: "backend-senior.pdf",
    fileSizeBytes: 220_000,
    sha256Hash: "a".repeat(64),
    extractedTextPreview: "Senior Backend Engineer TypeScript PostgreSQL",
    hasExtractedText: true,
    isDefault: true,
    createdAt: new Date("2026-04-01T10:00:00Z"),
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

describe("extractSafeProfileUrlsFromCvText", () => {
  it("extracts GitHub/LinkedIn URLs, strips query strings, and rejects unsafe or spoofed URLs", () => {
    const res = extractSafeProfileUrlsFromCvText(
      [
        "javascript:alert('github.com/evil')",
        "https://evil.com/?redirect=https://github.com/spoofed",
        "GitHub: https://github.com/alice-vn?tab=repositories&token=secret#top",
        "LinkedIn: linkedin.com/in/alice-nguyen-dev/?trk=public",
      ].join("\n")
    );

    expect(res.githubUrl).toBe("https://github.com/alice-vn");
    expect(res.linkedinUrl).toBe("https://www.linkedin.com/in/alice-nguyen-dev");
  });
});

describe("mergeProfileDraftIntoState", () => {
  it("preserves existing manual fields in merge_empty mode and deduplicates skills by slug and name", () => {
    const current = buildEmptyMergeState({
      headline: "Manual Headline",
      level: "middle",
      yearsOfExperience: "3",
      bio: "",
      githubUrl: "https://github.com/manual-user",
      skills: [{ slug: "typescript" }, { name: "Go", slug: "go" }],
    });
    const draft = buildSampleDraft();

    const merged = mergeProfileDraftIntoState(current, draft, ALL_SECTIONS, "merge_empty");

    // Existing manual values preserved
    expect(merged.headline).toBe("Manual Headline");
    expect(merged.level).toBe("middle");
    expect(merged.yearsOfExperience).toBe("3");
    expect(merged.githubUrl).toBe("https://github.com/manual-user");
    // Empty values filled from draft
    expect(merged.bio).toBe(draft.bio);
    expect(merged.linkedinUrl).toBe(draft.linkedinUrl);
    // Skills deduped (typescript already exists -> only postgresql appended)
    expect(merged.skills).toEqual([
      { slug: "typescript" },
      { name: "Go", slug: "go" },
      { slug: "postgresql", name: "PostgreSQL", years: 4 },
    ]);
    expect(merged.workExperience).toHaveLength(1);
    expect(merged.projects).toHaveLength(1);
    expect(merged.education).toHaveLength(1);
    expect(merged.certificates).toHaveLength(1);
    expect(merged.languages).toHaveLength(1);
  });

  it("overwrites only checked sections in replace_selected mode and leaves unchecked sections intact", () => {
    const current = buildEmptyMergeState({
      headline: "Manual Headline",
      level: "junior",
      yearsOfExperience: "1",
      bio: "Manual Bio",
      githubUrl: "https://github.com/keep-me",
      skills: [{ slug: "php", name: "PHP" }],
    });
    const draft = buildSampleDraft();

    const merged = mergeProfileDraftIntoState(
      current,
      draft,
      {
        basic: true,
        links: false,
        skills: true,
        workExperience: false,
        projects: false,
        educationCertsLangs: false,
      },
      "replace_selected"
    );

    expect(merged.headline).toBe(draft.headline);
    expect(merged.level).toBe("senior");
    expect(merged.yearsOfExperience).toBe("5");
    expect(merged.bio).toBe(draft.bio);
    expect(merged.skills).toEqual(draft.skills);
    // Unchecked sections untouched
    expect(merged.githubUrl).toBe("https://github.com/keep-me");
    expect(merged.linkedinUrl).toBe("");
    expect(merged.workExperience).toHaveLength(0);
    expect(merged.projects).toHaveLength(0);
    expect(merged.education).toHaveLength(0);
  });

  it("enforces hard schema caps across all list sections", () => {
    const current = buildEmptyMergeState();
    const draft = buildSampleDraft({
      skills: Array.from({ length: 55 }, (_, i) => ({
        slug: `skill-${i}`,
        name: `Skill ${i}`,
      })),
      workExperience: Array.from({ length: 28 }, (_, i) => ({
        company: `Company ${i}`,
        role: "Engineer",
      })),
      projects: Array.from({ length: 25 }, (_, i) => ({
        name: `Project ${i}`,
        url: null,
      })),
      education: Array.from({ length: 15 }, (_, i) => ({
        school: `University ${i}`,
      })),
      certificates: Array.from({ length: 26 }, (_, i) => ({
        name: `Cert ${i}`,
      })),
      languages: Array.from({ length: 14 }, (_, i) => ({
        language: `Lang ${i}`,
      })),
    });

    const merged = mergeProfileDraftIntoState(current, draft, ALL_SECTIONS, "merge_empty");

    expect(merged.skills).toHaveLength(40);
    expect(merged.workExperience).toHaveLength(20);
    expect(merged.projects).toHaveLength(20);
    expect(merged.education).toHaveLength(10);
    expect(merged.certificates).toHaveLength(20);
    expect(merged.languages).toHaveLength(10);
  });
});

describe("CvAutofillDialog & CandidateProfileForm integration", () => {
  it("gates analysis on unchecked PDPL consent, previews 6 sections, sets isDirty on Apply, and NEVER auto-saves", async () => {
    const defaultCvId = "22222222-2222-4222-8222-222222222201";
    const scanCvId = "22222222-2222-4222-8222-222222222202";
    const cvs = [
      buildCv(defaultCvId, { label: "Main Tech CV", isDefault: true, hasExtractedText: true }),
      buildCv(scanCvId, { label: "Scan Image CV", isDefault: false, hasExtractedText: false }),
    ];

    const draft = buildSampleDraft();
    mockExtractProfileDraft.mockResolvedValueOnce({
      ok: true,
      data: {
        draft,
        source: "deterministic_fallback",
        modelName: "deterministic_fallback",
        cvId: defaultCvId,
        cvLabel: "Main Tech CV",
        redactedPiiApplied: true,
        consentGrantedNow: true,
      },
    });

    const { container } = render(
      <CandidateProfileForm
        initialView={buildProfileView()}
        availableSkills={[
          { name: "TypeScript", canonicalSlug: "typescript", category: "language" },
          { name: "PostgreSQL", canonicalSlug: "postgresql", category: "database" },
        ]}
        availableCvs={cvs}
        initialHasAiConsent={false}
      />
    );

    // Initially clean (no unsaved badge)
    expect(screen.queryByTestId("profile-unsaved-badge")).toBeNull();

    // Open autofill dialog
    fireEvent.click(screen.getByTestId("open-cv-autofill-btn"));
    expect(screen.getByTestId("cv-autofill-dialog")).toBeInTheDocument();

    // Switching to scanned CV shows warning & disables analyze
    const cvSelect = screen.getByLabelText(/Chọn CV PDF để phân tích/i);
    fireEvent.change(cvSelect, { target: { value: scanCvId } });
    expect(screen.getByRole("alert")).toHaveTextContent(/chưa trích xuất được văn bản/i);
    expect(screen.getByTestId("cv-autofill-analyze-btn")).toBeDisabled();

    // Switch back to text-layer CV
    fireEvent.change(cvSelect, { target: { value: defaultCvId } });

    // PDPL consent checkbox starts unchecked -> Analyze disabled until checked
    const consentCheckbox = screen.getByLabelText(/Luật 91\/2025\/QH15/i) as HTMLInputElement;
    expect(consentCheckbox.checked).toBe(false);
    expect(screen.getByTestId("cv-autofill-analyze-btn")).toBeDisabled();

    fireEvent.click(consentCheckbox);
    expect(consentCheckbox.checked).toBe(true);
    expect(screen.getByTestId("cv-autofill-analyze-btn")).toBeEnabled();

    // Run extraction
    fireEvent.click(screen.getByTestId("cv-autofill-analyze-btn"));

    await waitFor(() => {
      expect(mockExtractProfileDraft).toHaveBeenCalledWith({
        cvId: defaultCvId,
        grantAiConsentNow: true,
      });
    });

    // Source badge & retry button shown for deterministic_fallback
    expect(await screen.findByTestId("cv-autofill-source-badge")).toHaveTextContent(
      "Phân tích tất định"
    );
    expect(screen.getByRole("button", { name: /Thử lại bằng AI/i })).toBeInTheDocument();

    // Preview sections rendered with 6 checkboxes; uncheck links section
    const linksCheckbox = screen.getByLabelText(/Liên kết GitHub \/ LinkedIn/i) as HTMLInputElement;
    expect(linksCheckbox.checked).toBe(true);
    fireEvent.click(linksCheckbox);
    expect(linksCheckbox.checked).toBe(false);

    // Default merge mode is merge_empty
    const mergeEmptyRadio = screen.getByRole("radio", {
      name: /Chỉ điền mục trống/i,
    }) as HTMLInputElement;
    expect(mergeEmptyRadio.checked).toBe(true);

    // Apply draft to form
    fireEvent.click(screen.getByTestId("cv-autofill-apply-btn"));

    // Dialog closed, form updated in-memory, isDirty = true, applied banner visible, NEVER auto-saved
    await waitFor(() => {
      expect(screen.queryByTestId("cv-autofill-dialog")).toBeNull();
    });
    expect(screen.getByTestId("profile-unsaved-badge")).toBeInTheDocument();
    expect(screen.getByTestId("cv-autofill-applied-banner")).toBeInTheDocument();
    expect(mockUpsertProfile).not.toHaveBeenCalled();

    // Existing headline preserved (merge_empty), empty bio filled, PostgreSQL skill added, unchecked GitHub link NOT filled
    expect((screen.getByLabelText(/Chức danh/i) as HTMLInputElement).value).toBe(
      "Existing Headline"
    );
    expect((screen.getByLabelText(/Giới thiệu ngắn/i) as HTMLTextAreaElement).value).toBe(
      draft.bio
    );
    expect((screen.getByLabelText(/GitHub URL/i) as HTMLInputElement).value).toBe("");
    expect(screen.getByText("PostgreSQL")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(EMOJI_REGEX);
  });
});
