/**
 * Pure client-safe constants and types for AI CV Profile Autofill.
 * Keep ZERO server-only imports (`@/db`, `next/headers`, etc.) in this module.
 */

import type { JobLevel } from "@/db/schema/jobs";
import type {
  CandidateCertificateItem,
  CandidateEducationItem,
  CandidateLanguageItem,
  CandidateProjectItem,
  CandidateSkillItem,
  CandidateWorkExperienceItem,
} from "@/features/candidate/profile/schemas";

export const MAX_AUTOFILL_SKILLS = 40;
export const MAX_AUTOFILL_WORK_EXPERIENCE = 20;
export const MAX_AUTOFILL_PROJECTS = 20;
export const MAX_AUTOFILL_EDUCATION = 10;
export const MAX_AUTOFILL_CERTIFICATES = 20;
export const MAX_AUTOFILL_LANGUAGES = 10;

export type CvAutofillSource = "gemini" | "cache" | "deterministic_fallback";

export interface ExtractedProfileUrls {
  githubUrl: string | null;
  linkedinUrl: string | null;
}

export interface CvProfileDraft {
  headline: string | null;
  level: JobLevel | null;
  yearsOfExperience: number | null;
  bio: string | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  skills: CandidateSkillItem[];
  workExperience: CandidateWorkExperienceItem[];
  projects: CandidateProjectItem[];
  education: CandidateEducationItem[];
  certificates: CandidateCertificateItem[];
  languages: CandidateLanguageItem[];
}

export interface CvProfileAutofillResult {
  draft: CvProfileDraft;
  source: CvAutofillSource;
  modelName: string;
  cvId: string;
  cvLabel: string;
  redactedPiiApplied: true;
  consentGrantedNow: boolean;
}
