import { z } from "zod";
import { JOB_ALERT_FREQUENCIES } from "@/db/schema/candidate";
import { JOB_LEVELS, WORKING_FORMS } from "@/db/schema/jobs";

export const jobAlertFiltersSchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  skills: z.array(z.string().trim().min(1).max(64)).max(10).optional().default([]),
  level: z.array(z.enum(JOB_LEVELS)).max(7).optional().default([]),
  workingForm: z.array(z.enum(WORKING_FORMS)).max(3).optional().default([]),
  city: z.string().trim().max(64).nullable().optional().default(null),
  salaryMinVnd: z.number().finite().min(0).nullable().optional().default(null),
  salaryMaxVnd: z.number().finite().min(0).nullable().optional().default(null),
  verifiedDomainOnly: z.boolean().optional().default(false),
  companySlug: z.string().trim().max(120).nullable().optional().default(null),
});

export type JobAlertFiltersInput = z.input<typeof jobAlertFiltersSchema>;
export type JobAlertFiltersParsed = z.infer<typeof jobAlertFiltersSchema>;

const optionalEmailInput = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .string()
    .trim()
    .email("Vui lòng nhập địa chỉ email hợp lệ.")
    .max(255)
    .transform((email) => email.toLowerCase())
    .optional()
);

export const createJobAlertSchema = z.object({
  email: optionalEmailInput,
  frequency: z.enum(JOB_ALERT_FREQUENCIES).default("daily"),
  filters: jobAlertFiltersSchema.optional().default({
    q: "",
    skills: [],
    level: [],
    workingForm: [],
    city: null,
    salaryMinVnd: null,
    salaryMaxVnd: null,
    verifiedDomainOnly: false,
    companySlug: null,
  }),
});

export type CreateJobAlertInput = z.input<typeof createJobAlertSchema>;
export type CreateJobAlertParsed = z.infer<typeof createJobAlertSchema>;

export const savedJobIdSchema = z.string().uuid("Mã tin tuyển dụng không hợp lệ.");
export const followOrgIdSchema = z.string().uuid("Mã doanh nghiệp không hợp lệ.");
export const jobAlertIdSchema = z.string().uuid("Mã Job Alert không hợp lệ.");
