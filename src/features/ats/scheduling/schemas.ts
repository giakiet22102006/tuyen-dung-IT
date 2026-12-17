import { z } from "zod";
import {
  AVAILABILITY_SLOT_STATUSES,
  INTERVIEW_LOCATION_TYPES,
  type AvailabilitySlotStatus,
  type InterviewLocationType,
  type InterviewRoundStatus,
  type InterviewSlotOptionStatus,
} from "@/db/schema";
import { DEFAULT_INTERVIEW_MIN_NOTICE_HOURS } from "@/lib/constants";

export const ATS_HR_ROLES = ["owner", "company_admin", "recruiter"] as const;
export type AtsHrRole = (typeof ATS_HR_ROLES)[number];

export const ORG_ADMIN_ROLES = ["owner", "company_admin"] as const;
export type OrgAdminRole = (typeof ORG_ADMIN_ROLES)[number];

export const MIN_SLOT_DURATION_MINUTES = 15;
export const MAX_SLOT_DURATION_MINUTES = 480;
export const MAX_BATCH_SLOTS = 50;
export const MAX_INTERVIEWERS_PER_ROUND = 10;
export const MAX_SLOT_OPTIONS_PER_ROUND = 20;

export class SchedulingServiceError extends Error {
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
    this.name = "SchedulingServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const optionalTrimmedString = (maxLen: number, message: string) =>
  z
    .string()
    .trim()
    .max(maxLen, message)
    .nullable()
    .optional()
    .transform((value) => (value === "" || value === undefined ? null : value));

const optionalUuidSchema = (message: string) =>
  z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((value) => (value === "" || value === undefined ? null : value))
    .pipe(z.string().uuid(message).nullable());

const optionalMeetingLinkSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value) => (value === "" || value === undefined ? null : value))
  .pipe(
    z
      .string()
      .max(500, "Liên kết cuộc họp không được vượt quá 500 ký tự.")
      .refine(
        (value) => value.startsWith("https://") || value.startsWith("http://"),
        "Liên kết cuộc họp phải bắt đầu bằng https:// hoặc http://."
      )
      .nullable()
  );

const validDateSchema = z
  .union([z.date(), z.string(), z.number()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((value) => !Number.isNaN(value.getTime()), "Thời gian không hợp lệ.");

function validateSlotRange(
  startAt: Date,
  endAt: Date,
  ctx: z.RefinementCtx,
  pathPrefix: (string | number)[] = []
): void {
  const diffMs = endAt.getTime() - startAt.getTime();
  if (diffMs <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Thời gian kết thúc phải sau thời gian bắt đầu.",
      path: [...pathPrefix, "endAt"],
    });
    return;
  }

  const durationMinutes = diffMs / 60_000;
  if (
    durationMinutes < MIN_SLOT_DURATION_MINUTES ||
    durationMinutes > MAX_SLOT_DURATION_MINUTES
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Thời lượng khung giờ phải từ ${MIN_SLOT_DURATION_MINUTES} đến ${MAX_SLOT_DURATION_MINUTES} phút.`,
      path: [...pathPrefix, "endAt"],
    });
  }
}

export const uuidSchema = z.string().uuid("Mã định danh không hợp lệ.");

export const listAvailabilitySlotsFilterSchema = z.object({
  interviewerUserId: z.string().uuid("Mã người phỏng vấn không hợp lệ.").optional(),
  status: z
    .union([
      z.enum(AVAILABILITY_SLOT_STATUSES),
      z.array(z.enum(AVAILABILITY_SLOT_STATUSES)).min(1),
    ])
    .optional(),
  from: validDateSchema.optional(),
  to: validDateSchema.optional(),
});

export type ListAvailabilitySlotsFilter = z.input<typeof listAvailabilitySlotsFilterSchema>;

export const createAvailabilitySlotSchema = z
  .object({
    interviewerUserId: z.string().uuid("Mã người phỏng vấn không hợp lệ.").optional(),
    startAt: validDateSchema,
    endAt: validDateSchema,
  })
  .superRefine((data, ctx) => {
    validateSlotRange(data.startAt, data.endAt, ctx);
  });

export type CreateAvailabilitySlotInput = z.input<typeof createAvailabilitySlotSchema>;
export type CreateAvailabilitySlotParsed = z.output<typeof createAvailabilitySlotSchema>;

export const createAvailabilitySlotsBatchSchema = z
  .array(createAvailabilitySlotSchema)
  .min(1, "Cần ít nhất 1 khung giờ trống.")
  .max(MAX_BATCH_SLOTS, `Tối đa ${MAX_BATCH_SLOTS} khung giờ mỗi lần tạo.`);

export type CreateAvailabilitySlotsBatchInput = z.input<
  typeof createAvailabilitySlotsBatchSchema
>;

export const cancelAvailabilitySlotSchema = z.object({
  slotId: z.string().uuid("Mã khung giờ không hợp lệ."),
});

const interviewSlotOptionInputSchema = z
  .object({
    startAt: validDateSchema.optional(),
    endAt: validDateSchema.optional(),
    availabilitySlotIds: z
      .array(z.string().uuid("Mã khung giờ trống không hợp lệ."))
      .min(1, "Mỗi lựa chọn lịch cần ít nhất 1 khung giờ trống.")
      .max(MAX_INTERVIEWERS_PER_ROUND),
  })
  .superRefine((data, ctx) => {
    const hasStart = data.startAt !== undefined;
    const hasEnd = data.endAt !== undefined;
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cần truyền đồng thời cả thời gian bắt đầu và kết thúc cho khung giờ.",
        path: [hasStart ? "endAt" : "startAt"],
      });
      return;
    }
    if (data.startAt && data.endAt) {
      validateSlotRange(data.startAt, data.endAt, ctx);
    }
  });

export const createInterviewRoundSchema = z
  .object({
    applicationId: z.string().uuid("Mã đơn ứng tuyển không hợp lệ."),
    stageId: optionalUuidSchema("Mã vòng tuyển dụng không hợp lệ."),
    title: z
      .string()
      .trim()
      .min(2, "Tiêu đề vòng phỏng vấn cần ít nhất 2 ký tự.")
      .max(200, "Tiêu đề vòng phỏng vấn không được vượt quá 200 ký tự."),
    locationType: z.enum(INTERVIEW_LOCATION_TYPES).default("online"),
    meetingLink: optionalMeetingLinkSchema,
    locationAddress: optionalTrimmedString(
      500,
      "Địa điểm phỏng vấn không được vượt quá 500 ký tự."
    ),
    notesPlain: optionalTrimmedString(2000, "Ghi chú không được vượt quá 2.000 ký tự."),
    minNoticeHours: z
      .number()
      .int("Số giờ báo trước tối thiểu phải là số nguyên.")
      .min(0, "Số giờ báo trước tối thiểu không hợp lệ.")
      .max(168, "Số giờ báo trước tối đa là 168 giờ (7 ngày).")
      .optional()
      .default(DEFAULT_INTERVIEW_MIN_NOTICE_HOURS),
    invitationExpiresAt: validDateSchema.nullable().optional(),
    interviewerUserIds: z
      .array(z.string().uuid("Mã người phỏng vấn không hợp lệ."))
      .min(1, "Cần chọn ít nhất 1 người phỏng vấn.")
      .max(MAX_INTERVIEWERS_PER_ROUND, `Tối đa ${MAX_INTERVIEWERS_PER_ROUND} người phỏng vấn.`),
    slotOptions: z
      .array(interviewSlotOptionInputSchema)
      .min(1, "Cần cung cấp ít nhất 1 khung giờ cho ứng viên chọn.")
      .max(MAX_SLOT_OPTIONS_PER_ROUND, `Tối đa ${MAX_SLOT_OPTIONS_PER_ROUND} khung giờ lựa chọn.`),
  })
  .superRefine((data, ctx) => {
    if (data.locationType === "offline" && !data.locationAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Vui lòng nhập địa chỉ cho buổi phỏng vấn trực tiếp.",
        path: ["locationAddress"],
      });
    }
  });

export type CreateInterviewRoundInput = z.input<typeof createInterviewRoundSchema>;
export type CreateInterviewRoundParsed = z.output<typeof createInterviewRoundSchema>;

export const cancelInterviewRoundSchema = z.object({
  roundId: z.string().uuid("Mã vòng phỏng vấn không hợp lệ."),
  reason: optionalTrimmedString(500, "Lý do hủy không được vượt quá 500 ký tự."),
});

export type CancelInterviewRoundInput = z.input<typeof cancelInterviewRoundSchema>;

export const completeInterviewRoundSchema = z.object({
  roundId: z.string().uuid("Mã vòng phỏng vấn không hợp lệ."),
});

export const selectInterviewSlotOptionSchema = z.object({
  roundId: z.string().uuid("Mã vòng phỏng vấn không hợp lệ."),
  optionId: z.string().uuid("Mã khung giờ lựa chọn không hợp lệ."),
});

export type SelectInterviewSlotOptionInput = z.input<typeof selectInterviewSlotOptionSchema>;

export const requestRescheduleInterviewRoundSchema = z.object({
  roundId: z.string().uuid("Mã vòng phỏng vấn không hợp lệ."),
  reason: optionalTrimmedString(500, "Lý do đề nghị đổi lịch không được vượt quá 500 ký tự."),
});

export type RequestRescheduleInterviewRoundInput = z.input<
  typeof requestRescheduleInterviewRoundSchema
>;

export interface AvailabilitySlotBookedRoundSummary {
  roundId: string;
  applicationId: string;
  roundNumber: number;
  title: string;
  status: InterviewRoundStatus;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
  candidateName: string;
  jobTitle: string;
}

export interface AvailabilitySlotItem {
  id: string;
  organizationId: string;
  interviewerUserId: string;
  interviewerName: string;
  interviewerEmail: string;
  startAt: Date;
  endAt: Date;
  status: AvailabilitySlotStatus;
  bookedByRoundId: string | null;
  bookedRound: AvailabilitySlotBookedRoundSummary | null;
  createdAt: Date;
}

export interface InterviewRoundInterviewerItem {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

export interface CandidateInterviewRoundInterviewerItem {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export interface InterviewSlotOptionItem {
  id: string;
  startAt: Date;
  endAt: Date;
  status: InterviewSlotOptionStatus;
  availabilitySlotIds: string[];
}

export interface CandidateInterviewSlotOptionItem {
  id: string;
  startAt: Date;
  endAt: Date;
  status: InterviewSlotOptionStatus;
}

export interface InterviewRoundItem {
  id: string;
  applicationId: string;
  stageId: string | null;
  roundNumber: number;
  title: string;
  locationType: InterviewLocationType;
  meetingLink: string | null;
  locationAddress: string | null;
  notesPlain: string | null;
  status: InterviewRoundStatus;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
  icsUid: string;
  icsSequence: number;
  minNoticeHours: number;
  invitationExpiresAt: Date | null;
  reminder24hSentAt: Date | null;
  reminder2hSentAt: Date | null;
  createdByUserId: string | null;
  createdAt: Date;
  interviewers: InterviewRoundInterviewerItem[];
  slotOptions: InterviewSlotOptionItem[];
}

export interface CandidateInterviewRoundItem {
  id: string;
  applicationId: string;
  roundNumber: number;
  title: string;
  locationType: InterviewLocationType;
  meetingLink: string | null;
  locationAddress: string | null;
  notesPlain: string | null;
  status: InterviewRoundStatus;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
  icsUid: string;
  icsSequence: number;
  minNoticeHours: number;
  invitationExpiresAt: Date | null;
  createdAt: Date;
  interviewers: CandidateInterviewRoundInterviewerItem[];
  slotOptions: CandidateInterviewSlotOptionItem[];
}

export interface CreatedAvailabilitySlotResult {
  id: string;
  organizationId: string;
  interviewerUserId: string;
  startAt: Date;
  endAt: Date;
  status: AvailabilitySlotStatus;
  createdAt: Date;
}

export interface CancelAvailabilitySlotResult {
  slotId: string;
  status: "cancelled";
}

export interface CreateInterviewRoundResult {
  roundId: string;
  applicationId: string;
  roundNumber: number;
  title: string;
  status: "awaiting_slot_pick";
  icsUid: string;
  icsSequence: number;
  invitationExpiresAt: Date;
  interviewerUserIds: string[];
  slotOptions: Array<{
    id: string;
    startAt: Date;
    endAt: Date;
    availabilitySlotIds: string[];
  }>;
}

export interface SelectInterviewSlotOptionResult {
  roundId: string;
  applicationId: string;
  optionId: string;
  status: "scheduled";
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  icsUid: string;
  icsSequence: number;
  bookedSlotIds: string[];
  affectedOtherRoundIds: string[];
}

export interface CancelInterviewRoundResult {
  roundId: string;
  applicationId: string;
  status: "cancelled";
  icsSequence: number;
  releasedSlotIds: string[];
}

export interface CompleteInterviewRoundResult {
  roundId: string;
  applicationId: string;
  status: "completed";
}

export interface RequestRescheduleInterviewRoundResult {
  roundId: string;
  applicationId: string;
  status: "reschedule_requested";
}

export interface ProcessInterviewRemindersResult {
  expiredRoundsCount: number;
  expiredOffersCount: number;
  reminders24hClaimed: number;
  reminders24hSent: number;
  reminders24hFailed: number;
  reminders2hClaimed: number;
  reminders2hSent: number;
  reminders2hFailed: number;
}
