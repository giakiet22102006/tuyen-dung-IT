import { z } from "zod";
import { JOB_LEVELS, WORKING_FORMS, type JobLevel, type WorkingForm } from "@/db/schema/jobs";
import { PROFILE_COMPLETENESS_HIGH_TIER } from "@/lib/constants";
import { isValidCitySlug } from "@/lib/locations";

const optionalTrimmedString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) {
        return undefined;
      }
      return val === null || val.length === 0 ? null : val;
    });

const optionalHttpUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(500, `${label} tối đa 500 ký tự.`)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) {
        return undefined;
      }
      return val === null || val.length === 0 ? null : val;
    })
    .refine(
      (val) => {
        if (val === undefined || val === null) {
          return true;
        }
        try {
          const parsed = new URL(val);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: `${label} phải là đường dẫn HTTP/HTTPS hợp lệ.` }
    );

export const candidateSkillItemSchema = z
  .object({
    slug: z.string().trim().max(80).optional(),
    name: z.string().trim().max(80).optional(),
    level: z.string().trim().max(40).optional(),
    years: z.number().min(0).max(50).nullable().optional(),
  })
  .refine((item) => Boolean(item.slug?.trim() || item.name?.trim()), {
    message: "Kỹ năng phải có tên hoặc mã kỹ năng.",
  });

export const candidateWorkExperienceItemSchema = z.object({
  company: z.string().trim().min(1, "Tên công ty không được để trống.").max(140),
  title: z.string().trim().max(140).optional(),
  role: z.string().trim().max(140).optional(),
  from: z.string().trim().max(40).nullable().optional(),
  to: z.string().trim().max(40).nullable().optional(),
  period: z.string().trim().max(80).nullable().optional(),
  summary: z.string().trim().max(1000).nullable().optional(),
  highlights: z.array(z.string().trim().min(1).max(300)).max(10).optional(),
});

export const candidateProjectItemSchema = z.object({
  name: z.string().trim().min(1, "Tên dự án không được để trống.").max(140),
  role: z.string().trim().max(100).nullable().optional(),
  techStack: z.string().trim().max(300).nullable().optional(),
  summary: z.string().trim().max(1000).nullable().optional(),
  url: optionalHttpUrl("Liên kết dự án"),
});

export const candidateEducationItemSchema = z.object({
  school: z.string().trim().min(1, "Tên trường không được để trống.").max(160),
  degree: z.string().trim().max(160).nullable().optional(),
  graduationYear: z.number().int().min(1970).max(2040).nullable().optional(),
  period: z.string().trim().max(80).nullable().optional(),
});

export const candidateCertificateItemSchema = z.object({
  name: z.string().trim().min(1, "Tên chứng chỉ không được để trống.").max(180),
  issuer: z.string().trim().max(140).nullable().optional(),
  year: z.number().int().min(1970).max(2040).nullable().optional(),
});

export const candidateLanguageItemSchema = z.object({
  language: z.string().trim().min(1, "Tên ngoại ngữ không được để trống.").max(80),
  proficiency: z.string().trim().max(80).nullable().optional(),
});

export const upsertCandidateProfileSchema = z.object({
  headline: optionalTrimmedString(180),
  level: z
    .enum(JOB_LEVELS, { error: "Cấp bậc kinh nghiệm không hợp lệ." })
    .nullable()
    .optional(),
  yearsOfExperience: z
    .number()
    .int("Số năm kinh nghiệm phải là số nguyên.")
    .min(0, "Số năm kinh nghiệm không được âm.")
    .max(50, "Số năm kinh nghiệm tối đa 50 năm.")
    .nullable()
    .optional(),
  bio: optionalTrimmedString(2000),
  phone: optionalTrimmedString(30),
  githubUrl: optionalHttpUrl("Liên kết GitHub"),
  linkedinUrl: optionalHttpUrl("Liên kết LinkedIn"),
  portfolioUrl: optionalHttpUrl("Liên kết Portfolio"),
  openToWork: z.boolean().optional(),
  expectedSalaryVndGross: z
    .number()
    .int("Mức lương kỳ vọng phải là số nguyên.")
    .min(1_000_000, "Mức lương kỳ vọng tối thiểu 1.000.000 VND.")
    .max(1_000_000_000, "Mức lương kỳ vọng vượt giới hạn hợp lệ.")
    .nullable()
    .optional(),
  preferredCitySlug: optionalTrimmedString(60).refine(
    (val) => val === undefined || val === null || isValidCitySlug(val),
    { message: "Thành phố ưu tiên không hợp lệ." }
  ),
  preferredWorkingForm: z
    .enum(WORKING_FORMS, { error: "Hình thức làm việc mong muốn không hợp lệ." })
    .nullable()
    .optional(),
  noticePeriod: optionalTrimmedString(80),
  skills: z.array(candidateSkillItemSchema).max(40).nullable().optional(),
  workExperience: z.array(candidateWorkExperienceItemSchema).max(20).nullable().optional(),
  projects: z.array(candidateProjectItemSchema).max(20).nullable().optional(),
  education: z.array(candidateEducationItemSchema).max(10).nullable().optional(),
  certificates: z.array(candidateCertificateItemSchema).max(20).nullable().optional(),
  languages: z.array(candidateLanguageItemSchema).max(10).nullable().optional(),
});

export const generateProfileCvSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Tên CV không được để trống.")
    .max(120, "Tên CV tối đa 120 ký tự.")
    .optional(),
  setAsDefault: z.boolean().optional().default(false),
});

export type CandidateSkillItem = z.infer<typeof candidateSkillItemSchema>;
export type CandidateWorkExperienceItem = z.infer<typeof candidateWorkExperienceItemSchema>;
export type CandidateProjectItem = z.infer<typeof candidateProjectItemSchema>;
export type CandidateEducationItem = z.infer<typeof candidateEducationItemSchema>;
export type CandidateCertificateItem = z.infer<typeof candidateCertificateItemSchema>;
export type CandidateLanguageItem = z.infer<typeof candidateLanguageItemSchema>;
export type UpsertCandidateProfileInput = z.input<typeof upsertCandidateProfileSchema>;
export type ParsedUpsertCandidateProfileInput = z.output<typeof upsertCandidateProfileSchema>;
export type GenerateProfileCvInput = z.input<typeof generateProfileCvSchema>;

export interface ProfileCompletenessItem {
  key:
    | "headline"
    | "level_and_experience"
    | "bio"
    | "skills"
    | "work_experience_or_projects"
    | "education"
    | "preferences"
    | "cv_uploaded";
  label: string;
  weight: number;
  completed: boolean;
}

export interface ProfileCompletenessResult {
  score: number;
  highTierUnlocked: boolean;
  checklist: ProfileCompletenessItem[];
}

export interface ProfileCompletenessInput {
  headline?: string | null;
  level?: JobLevel | null;
  yearsOfExperience?: number | null;
  bio?: string | null;
  expectedSalaryVndGross?: number | null;
  preferredCitySlug?: string | null;
  preferredWorkingForm?: WorkingForm | null;
  skillsJson?: readonly unknown[] | null;
  workExperienceJson?: readonly unknown[] | null;
  projectsJson?: readonly unknown[] | null;
  educationJson?: readonly unknown[] | null;
}

function hasItems(arr: readonly unknown[] | null | undefined, min = 1): boolean {
  return Array.isArray(arr) && arr.length >= min;
}

/**
 * Deterministically computes candidate profile completeness (0..100) and checklist.
 * Reaching >= 60 unlocks the high apply rate-limit tier (10 applications / 24h).
 */
export function computeProfileCompleteness(
  profile: ProfileCompletenessInput | null | undefined,
  cvCount: number
): ProfileCompletenessResult {
  const safeCvCount = Math.max(0, Math.floor(cvCount));
  const headlineOk = Boolean(profile?.headline && profile.headline.trim().length >= 5);
  const levelAndExpOk =
    Boolean(profile?.level) &&
    typeof profile?.yearsOfExperience === "number" &&
    profile.yearsOfExperience >= 0;
  const bioOk = Boolean(profile?.bio && profile.bio.trim().length >= 20);
  const skillsOk = hasItems(profile?.skillsJson, 1);
  const expOrProjectsOk =
    hasItems(profile?.workExperienceJson, 1) || hasItems(profile?.projectsJson, 1);
  const educationOk = hasItems(profile?.educationJson, 1);
  const preferencesOk =
    Boolean(profile?.preferredCitySlug) &&
    Boolean(profile?.preferredWorkingForm) &&
    typeof profile?.expectedSalaryVndGross === "number" &&
    profile.expectedSalaryVndGross > 0;
  const cvOk = safeCvCount >= 1;

  const checklist: ProfileCompletenessItem[] = [
    {
      key: "headline",
      label: "Chức danh / Headline chuyên môn",
      weight: 10,
      completed: headlineOk,
    },
    {
      key: "level_and_experience",
      label: "Cấp bậc và số năm kinh nghiệm",
      weight: 10,
      completed: levelAndExpOk,
    },
    {
      key: "bio",
      label: "Giới thiệu bản thân tối thiểu 20 ký tự",
      weight: 10,
      completed: bioOk,
    },
    {
      key: "skills",
      label: "Danh sách kỹ năng IT",
      weight: 20,
      completed: skillsOk,
    },
    {
      key: "work_experience_or_projects",
      label: "Kinh nghiệm làm việc hoặc dự án nổi bật",
      weight: 15,
      completed: expOrProjectsOk,
    },
    {
      key: "education",
      label: "Thông tin học vấn",
      weight: 10,
      completed: educationOk,
    },
    {
      key: "preferences",
      label: "Thành phố, hình thức làm việc và mức lương kỳ vọng",
      weight: 10,
      completed: preferencesOk,
    },
    {
      key: "cv_uploaded",
      label: "Có ít nhất 1 CV PDF trong Kho CV",
      weight: 15,
      completed: cvOk,
    },
  ];

  const score = checklist.reduce((sum, item) => sum + (item.completed ? item.weight : 0), 0);

  return {
    score,
    highTierUnlocked: score >= PROFILE_COMPLETENESS_HIGH_TIER,
    checklist,
  };
}
