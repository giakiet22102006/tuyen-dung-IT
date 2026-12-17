import { z } from "zod";
import { JOB_STATUSES, ORG_VERIFICATION_STATUSES } from "@/db/schema";

const optionalNoteSchema = z
  .string()
  .trim()
  .max(1000, "Ghi chú tối đa 1.000 ký tự.")
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

const requiredReasonSchema = z
  .string()
  .trim()
  .min(3, "Vui lòng nhập lý do tối thiểu 3 ký tự.")
  .max(1000, "Lý do tối đa 1.000 ký tự.");

export const orgStatusFilterSchema = z.enum([...ORG_VERIFICATION_STATUSES, "all"]).optional();
export const jobStatusFilterSchema = z.enum([...JOB_STATUSES, "all"]).optional();

export const approveOrganizationSchema = z.object({
  organizationId: z.uuid("ID doanh nghiệp không hợp lệ."),
  note: optionalNoteSchema,
});

export const rejectOrganizationSchema = z.object({
  organizationId: z.uuid("ID doanh nghiệp không hợp lệ."),
  reason: requiredReasonSchema,
});

export const suspendOrganizationSchema = z.object({
  organizationId: z.uuid("ID doanh nghiệp không hợp lệ."),
  reason: requiredReasonSchema,
});

export const unbanOrganizationSchema = z.object({
  organizationId: z.uuid("ID doanh nghiệp không hợp lệ."),
  note: optionalNoteSchema,
});

export const approveJobModerationSchema = z.object({
  jobId: z.uuid("ID tin tuyển dụng không hợp lệ."),
  note: optionalNoteSchema,
});

export const rejectJobModerationSchema = z.object({
  jobId: z.uuid("ID tin tuyển dụng không hợp lệ."),
  reason: requiredReasonSchema,
});

export const adminHideJobSchema = z.object({
  jobId: z.uuid("ID tin tuyển dụng không hợp lệ."),
  reason: requiredReasonSchema,
});

export const adminRestoreJobSchema = z.object({
  jobId: z.uuid("ID tin tuyển dụng không hợp lệ."),
  note: optionalNoteSchema,
});

export type OrgStatusFilter = z.input<typeof orgStatusFilterSchema>;
export type JobStatusFilter = z.input<typeof jobStatusFilterSchema>;
export type ApproveOrganizationInput = z.input<typeof approveOrganizationSchema>;
export type RejectOrganizationInput = z.input<typeof rejectOrganizationSchema>;
export type SuspendOrganizationInput = z.input<typeof suspendOrganizationSchema>;
export type UnbanOrganizationInput = z.input<typeof unbanOrganizationSchema>;
export type ApproveJobModerationInput = z.input<typeof approveJobModerationSchema>;
export type RejectJobModerationInput = z.input<typeof rejectJobModerationSchema>;
export type AdminHideJobInput = z.input<typeof adminHideJobSchema>;
export type AdminRestoreJobInput = z.input<typeof adminRestoreJobSchema>;
