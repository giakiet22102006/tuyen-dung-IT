import { z } from "zod";
import {
  SALARY_CURRENCIES,
  SALARY_TYPES,
  type ApplicationLifecycleState,
  type JobStatus,
  type OfferStatus,
  type SalaryCurrency,
  type SalaryType,
} from "@/db/schema";
import { formatSalaryDisplay } from "@/features/salary/calculator-2026";
import {
  DEFAULT_OFFER_EXPIRY_DAYS,
  MAX_OFFER_EXPIRY_DAYS,
} from "@/lib/constants";

export const OFFER_HR_ROLES = ["owner", "company_admin", "recruiter"] as const;
export type OfferHrRole = (typeof OFFER_HR_ROLES)[number];

export const OFFER_DECISIONS = ["accept", "decline"] as const;
export type OfferDecision = (typeof OFFER_DECISIONS)[number];

export const OFFER_TEXT_MAX_LENGTH = 2_000;
export const OFFER_NOTE_MAX_LENGTH = 1_000;

export class OfferServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "OfferServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const optionalPlainText = (maxLen: number, message: string) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(maxLen, message).nullable().optional()
  );

const optionalDateSchema = z.preprocess(
  (value) => {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value === "string" && value.trim() === "") {
      return null;
    }
    return value;
  },
  z.coerce.date({ message: "Ngày không hợp lệ." }).nullable().optional()
);

export const sendOfferSchema = z.object({
  applicationId: z.string().uuid("Mã đơn ứng tuyển không hợp lệ."),
  salaryAmount: z.coerce
    .number()
    .int("Mức lương đề nghị phải là số nguyên dương.")
    .positive("Mức lương đề nghị phải lớn hơn 0."),
  salaryCurrency: z.enum(SALARY_CURRENCIES).optional().default("VND"),
  salaryType: z.enum(SALARY_TYPES).optional().default("gross"),
  startDate: optionalDateSchema,
  benefitsSummaryPlain: optionalPlainText(
    OFFER_TEXT_MAX_LENGTH,
    "Tóm tắt phúc lợi tối đa 2.000 ký tự."
  ),
  notesPlain: optionalPlainText(
    OFFER_TEXT_MAX_LENGTH,
    "Ghi chú Offer tối đa 2.000 ký tự."
  ),
  expiresInDays: z.coerce
    .number()
    .int("Thời hạn Offer phải là số nguyên từ 1 đến 30 ngày.")
    .min(1, "Thời hạn Offer tối thiểu là 1 ngày.")
    .max(MAX_OFFER_EXPIRY_DAYS, `Thời hạn Offer tối đa là ${MAX_OFFER_EXPIRY_DAYS} ngày.`)
    .optional(),
  expiresAt: optionalDateSchema,
});

export type SendOfferInput = z.input<typeof sendOfferSchema>;
export type SendOfferParsed = z.output<typeof sendOfferSchema>;

export const withdrawOfferSchema = z.object({
  offerId: z.string().uuid("Mã Offer không hợp lệ."),
  reasonPlain: optionalPlainText(
    OFFER_NOTE_MAX_LENGTH,
    "Lý do thu hồi tối đa 1.000 ký tự."
  ),
});

export type WithdrawOfferInput = z.input<typeof withdrawOfferSchema>;

export const respondToOfferSchema = z.object({
  offerId: z.string().uuid("Mã Offer không hợp lệ."),
  decision: z.enum(OFFER_DECISIONS, {
    message: "Phản hồi Offer phải là accept hoặc decline.",
  }),
  note: optionalPlainText(
    OFFER_NOTE_MAX_LENGTH,
    "Lời nhắn phản hồi tối đa 1.000 ký tự."
  ),
});

export type RespondToOfferInput = z.input<typeof respondToOfferSchema>;

export interface OfferDto {
  id: string;
  applicationId: string;
  createdByUserId: string | null;
  createdByName: string | null;
  salaryAmount: number;
  salaryCurrency: SalaryCurrency;
  salaryType: SalaryType;
  salarySummary: string;
  startDate: Date | null;
  benefitsSummaryPlain: string | null;
  notesPlain: string | null;
  status: OfferStatus;
  expiresAt: Date;
  respondedAt: Date | null;
  candidateResponseNote: string | null;
  createdAt: Date;
}

export interface ListOffersResult {
  applicationId: string;
  offers: OfferDto[];
  expiredCount: number;
}

export interface ExpireOverdueOffersResult {
  expiredCount: number;
  expiredOfferIds: string[];
}

export interface SendOfferResult {
  offer: OfferDto;
}

export interface WithdrawOfferResult {
  offerId: string;
  applicationId: string;
  status: "withdrawn";
  respondedAt: Date;
}

export interface RespondToOfferResult {
  offerId: string;
  applicationId: string;
  status: "accepted" | "declined";
  lifecycleState: Extract<ApplicationLifecycleState, "hired" | "offer_declined">;
  jobStatus: JobStatus;
  hiredCount: number;
  headcount: number;
  respondedAt: Date;
}

export function formatOfferSalarySummary(params: {
  salaryAmount: number;
  salaryCurrency: SalaryCurrency;
  salaryType: SalaryType;
}): string {
  const formatted = formatSalaryDisplay({
    salaryCurrency: params.salaryCurrency,
    salaryType: params.salaryType,
    salaryMin: params.salaryAmount,
    salaryMax: params.salaryAmount,
    isNegotiable: false,
  });
  return formatted.typeLabel
    ? `${formatted.primaryText} (${formatted.typeLabel})`
    : formatted.primaryText;
}

export function formatVietnamDateTimeLabel(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function formatVietnamDateLabel(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
  }).format(date);
}

export function resolveOfferExpiresAt(
  parsed: Pick<SendOfferParsed, "expiresInDays" | "expiresAt">,
  now: Date
): Date {
  const dayMs = 86_400_000;
  if (parsed.expiresInDays !== undefined) {
    return new Date(now.getTime() + parsed.expiresInDays * dayMs);
  }
  if (parsed.expiresAt) {
    const diffMs = parsed.expiresAt.getTime() - now.getTime();
    if (diffMs < dayMs || diffMs > MAX_OFFER_EXPIRY_DAYS * dayMs) {
      throw new OfferServiceError(
        `Hạn phản hồi Offer phải nằm trong khoảng từ 1 đến ${MAX_OFFER_EXPIRY_DAYS} ngày kể từ hiện tại.`,
        400,
        "INVALID_OFFER_EXPIRY"
      );
    }
    return parsed.expiresAt;
  }
  return new Date(now.getTime() + DEFAULT_OFFER_EXPIRY_DAYS * dayMs);
}
