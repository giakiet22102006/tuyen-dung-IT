import { z } from "zod";
import {
  JOB_LEVELS,
  WORKING_FORMS,
  type JobLevel,
  type JobStatus,
  type OrgVerificationStatus,
  type SalaryCurrency,
  type SalaryType,
  type TalentInviteStatus,
  type WorkingForm,
} from "@/db/schema";

export const TALENT_POOL_ROLES = ["owner", "company_admin", "recruiter"] as const;
export type TalentPoolRole = (typeof TALENT_POOL_ROLES)[number];

export class TalentPoolServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "TalentPoolServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const emptyStringToUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema.optional()
  );

export const talentPoolSearchSchema = z.object({
  q: emptyStringToUndefined(z.string().trim().max(120)),
  skill: emptyStringToUndefined(
    z
      .string()
      .trim()
      .toLowerCase()
      .max(64)
  ),
  level: emptyStringToUndefined(z.enum(JOB_LEVELS)),
  citySlug: emptyStringToUndefined(z.string().trim().toLowerCase().max(64)),
  workingForm: emptyStringToUndefined(z.enum(WORKING_FORMS)),
  maxSalaryVndGross: emptyStringToUndefined(z.coerce.number().int().positive()),
  minYearsOfExperience: emptyStringToUndefined(z.coerce.number().int().min(0).max(50)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export type TalentPoolSearchInput = z.input<typeof talentPoolSearchSchema>;
export type ParsedTalentPoolSearchFilters = z.output<typeof talentPoolSearchSchema>;

export const sendTalentInviteSchema = z.object({
  candidateUserId: z.string().uuid("Mã ứng viên không hợp lệ."),
  jobId: z.string().uuid("Mã tin tuyển dụng không hợp lệ."),
  messagePlain: z
    .string()
    .trim()
    .min(5, "Lời nhắn cần ít nhất 5 ký tự.")
    .max(1000, "Lời nhắn tối đa 1.000 ký tự."),
});

export type SendTalentInviteInput = z.input<typeof sendTalentInviteSchema>;

export const cancelTalentInviteSchema = z.object({
  inviteId: z.string().uuid("Mã lời mời không hợp lệ."),
});

export type CancelTalentInviteInput = z.input<typeof cancelTalentInviteSchema>;

export const acceptTalentInviteSchema = z.object({
  inviteId: z.string().uuid("Mã lời mời không hợp lệ."),
  cvId: z.string().uuid("Vui lòng chọn CV hợp lệ từ Kho CV."),
  pdplConsent: z.literal(true, {
    message:
      "Bạn cần đồng ý chia sẻ thông tin liên hệ và CV theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15.",
  }),
  cvRetentionConsent: z.boolean().optional().default(false),
  coverLetter: emptyStringToUndefined(z.string().trim().max(2000)),
});

export type AcceptTalentInviteInput = z.input<typeof acceptTalentInviteSchema>;

export const declineTalentInviteSchema = z.object({
  inviteId: z.string().uuid("Mã lời mời không hợp lệ."),
});

export type DeclineTalentInviteInput = z.input<typeof declineTalentInviteSchema>;

export interface DailyTalentInviteQuota {
  used: number;
  cap: number;
  remaining: number;
}

export interface AnonymizedTalentSkill {
  slug: string;
  name: string;
  level: string | null;
  years: number | null;
}

export interface AnonymizedTalentOrgInviteState {
  status: "pending" | "accepted" | "cooldown" | null;
  inviteId: string | null;
  cooldownUntil: Date | null;
}

/**
 * Strictly anonymized Talent Pool card DTO.
 * NEVER includes email, phone, real name, avatarUrl, githubUrl, linkedinUrl, or portfolioUrl.
 */
export interface AnonymizedTalentCard {
  candidateId: string;
  anonymizedLabel: string;
  headline: string | null;
  level: JobLevel | null;
  yearsOfExperience: number | null;
  bioSummary: string | null;
  expectedSalaryVndGross: number | null;
  preferredCitySlug: string | null;
  preferredWorkingForm: WorkingForm | null;
  noticePeriod: string | null;
  skills: AnonymizedTalentSkill[];
  profileCompletenessScore: number;
  updatedAt: Date;
  orgInviteState: AnonymizedTalentOrgInviteState;
}

export interface TalentPoolSearchResult {
  items: AnonymizedTalentCard[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  dailyQuota: DailyTalentInviteQuota;
}

export interface OrgSentTalentInviteContact {
  name: string;
  email: string;
  phone: string | null;
}

export interface OrgSentTalentInviteItem {
  id: string;
  jobId: string;
  jobTitle: string;
  jobSlug: string;
  candidateUserId: string;
  anonymizedLabel: string;
  candidateHeadline: string | null;
  candidateLevel: JobLevel | null;
  status: TalentInviteStatus;
  messagePlain: string;
  resultingApplicationId: string | null;
  invitedByName: string | null;
  expiresAt: Date;
  respondedAt: Date | null;
  createdAt: Date;
  /** Strictly non-null ONLY when `status === "accepted"`. */
  contact: OrgSentTalentInviteContact | null;
}

export interface CandidateTalentInviteItem {
  id: string;
  status: TalentInviteStatus;
  messagePlain: string;
  resultingApplicationId: string | null;
  invitedByName: string | null;
  expiresAt: Date;
  respondedAt: Date | null;
  createdAt: Date;
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    citySlug: string | null;
    verificationStatus: OrgVerificationStatus;
    hasVerifiedDomain: boolean;
    verifiedEmailDomains: string[];
  };
  job: {
    id: string;
    title: string;
    slug: string;
    level: JobLevel;
    workingForm: WorkingForm;
    citySlug: string;
    salaryCurrency: SalaryCurrency;
    salaryType: SalaryType;
    salaryMin: number | null;
    salaryMax: number | null;
    isNegotiable: boolean;
    status: JobStatus;
    deadlineAt: Date | null;
    isAcceptingApplications: boolean;
  };
}

export interface SendTalentInviteResult {
  inviteId: string;
  status: "pending";
  expiresAt: Date;
  dailyQuota: DailyTalentInviteQuota;
}

export interface CancelTalentInviteResult {
  inviteId: string;
  status: "cancelled_by_employer";
  respondedAt: Date;
}

export interface AcceptTalentInviteResult {
  inviteId: string;
  applicationId: string;
  orgSlug: string;
  status: "accepted";
  respondedAt: Date;
}

export interface DeclineTalentInviteResult {
  inviteId: string;
  status: "declined";
  respondedAt: Date;
}
