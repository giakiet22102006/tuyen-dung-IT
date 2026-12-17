import { z } from "zod";
import {
  JOB_LEVELS,
  SALARY_CURRENCIES,
  SALARY_TYPES,
  SCREENING_ANSWER_TYPES,
  WORKING_FORMS,
  type PipelineStageType,
} from "@/db/schema/jobs";
import { isValidCitySlug } from "@/lib/locations";

export interface DefaultPipelineStageSpec {
  name: string;
  stageType: PipelineStageType;
  sortOrder: number;
  isSystemLocked: boolean;
}

export const DEFAULT_JOB_PIPELINE_STAGES: readonly DefaultPipelineStageSpec[] = [
  { name: "Ứng tuyển", stageType: "applied", sortOrder: 0, isSystemLocked: true },
  { name: "Sàng lọc CV", stageType: "screening", sortOrder: 1, isSystemLocked: false },
  { name: "Phỏng vấn kỹ thuật", stageType: "interview", sortOrder: 2, isSystemLocked: false },
  { name: "Đề nghị (Offer)", stageType: "offer", sortOrder: 3, isSystemLocked: false },
  { name: "Đã tuyển", stageType: "hired", sortOrder: 4, isSystemLocked: true },
  { name: "Từ chối", stageType: "rejected", sortOrder: 5, isSystemLocked: true },
  { name: "Ứng viên rút đơn", stageType: "withdrawn", sortOrder: 6, isSystemLocked: true },
] as const;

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

const optionalPositiveInt = z
  .number()
  .int("Mức lương phải là số nguyên.")
  .positive("Mức lương phải lớn hơn 0.")
  .nullable()
  .optional();

const optionalDeadline = z
  .preprocess((val) => {
    if (val === "" || val === null) {
      return null;
    }
    if (val === undefined) {
      return undefined;
    }
    return val instanceof Date ? val : new Date(String(val));
  }, z.date("Hạn nộp hồ sơ không hợp lệ.").nullable().optional());

export const screeningQuestionInputSchema = z
  .object({
    questionText: z
      .string()
      .trim()
      .min(3, "Nội dung câu hỏi sàng lọc cần tối thiểu 3 ký tự.")
      .max(500, "Nội dung câu hỏi sàng lọc tối đa 500 ký tự."),
    answerType: z.enum(SCREENING_ANSWER_TYPES, {
      error: "Loại câu trả lời sàng lọc không hợp lệ.",
    }),
    options: z
      .array(z.string().trim().min(1, "Lựa chọn không được để trống.").max(120))
      .max(10, "Tối đa 10 lựa chọn cho mỗi câu hỏi.")
      .nullable()
      .optional(),
    isRequired: z.boolean().default(true),
    isKnockout: z.boolean().default(false),
    knockoutExpectedAnswer: optionalTrimmedString(200),
  })
  .superRefine((data, ctx) => {
    if (data.answerType === "single_choice") {
      if (!data.options || data.options.length < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "Câu hỏi chọn một đáp án cần ít nhất 2 lựa chọn.",
        });
      }
    }

    if (!data.isKnockout) {
      return;
    }

    const expected = data.knockoutExpectedAnswer?.trim();
    if (!expected) {
      ctx.addIssue({
        code: "custom",
        path: ["knockoutExpectedAnswer"],
        message: "Câu hỏi loại trực tiếp (Knockout) cần có đáp án kỳ vọng.",
      });
      return;
    }

    if (data.answerType === "yes_no" && expected !== "yes" && expected !== "no") {
      ctx.addIssue({
        code: "custom",
        path: ["knockoutExpectedAnswer"],
        message: 'Đáp án kỳ vọng cho câu hỏi Có/Không phải là "yes" hoặc "no".',
      });
    }
  });

const workspaceJobBaseObjectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Tiêu đề công việc cần tối thiểu 5 ký tự.")
    .max(160, "Tiêu đề công việc tối đa 160 ký tự."),
  level: z.enum(JOB_LEVELS, { error: "Cấp bậc công việc không hợp lệ." }),
  workingForm: z.enum(WORKING_FORMS, { error: "Hình thức làm việc không hợp lệ." }),
  citySlug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidCitySlug, "Địa điểm thành phố không hợp lệ."),
  address: optionalTrimmedString(240),
  salaryCurrency: z.enum(SALARY_CURRENCIES).default("VND"),
  salaryType: z.enum(SALARY_TYPES).default("gross"),
  salaryMin: optionalPositiveInt,
  salaryMax: optionalPositiveInt,
  isNegotiable: z.boolean().default(false),
  benefits: z
    .array(z.string().trim().min(1).max(160))
    .max(20, "Tối đa 20 mục phúc lợi.")
    .default([]),
  descriptionHtml: z
    .string()
    .trim()
    .min(10, "Mô tả công việc cần tối thiểu 10 ký tự.")
    .max(50_000, "Mô tả công việc tối đa 50.000 ký tự."),
  headcount: z
    .number()
    .int("Số lượng tuyển phải là số nguyên.")
    .min(1, "Số lượng tuyển tối thiểu là 1.")
    .max(500, "Số lượng tuyển tối đa là 500.")
    .default(1),
  deadlineAt: optionalDeadline,
  mustHaveSkillIds: z
    .array(z.uuid("Mã kỹ năng không hợp lệ."))
    .max(15, "Tối đa 15 kỹ năng bắt buộc.")
    .default([]),
  niceToHaveSkillIds: z
    .array(z.uuid("Mã kỹ năng không hợp lệ."))
    .max(15, "Tối đa 15 kỹ năng ưu tiên.")
    .default([]),
  screeningQuestions: z
    .array(screeningQuestionInputSchema)
    .max(15, "Tối đa 15 câu hỏi sàng lọc.")
    .default([]),
});

function validateSalaryRange(
  data: {
    isNegotiable?: boolean;
    salaryMin?: number | null;
    salaryMax?: number | null;
  },
  ctx: z.RefinementCtx,
  requireWhenNotNegotiable: boolean
): void {
  const minVal = data.salaryMin ?? null;
  const maxVal = data.salaryMax ?? null;

  if (minVal !== null && maxVal !== null && maxVal < minVal) {
    ctx.addIssue({
      code: "custom",
      path: ["salaryMax"],
      message: "Mức lương tối đa phải lớn hơn hoặc bằng mức lương tối thiểu.",
    });
  }

  if (requireWhenNotNegotiable && !data.isNegotiable && minVal === null && maxVal === null) {
    ctx.addIssue({
      code: "custom",
      path: ["salaryMin"],
      message: "Vui lòng nhập khoảng lương hoặc chọn Thỏa thuận.",
    });
  }
}

function validateDisjointSkills(
  mustHaveSkillIds: readonly string[] | undefined,
  niceToHaveSkillIds: readonly string[] | undefined,
  ctx: z.RefinementCtx
): void {
  if (!mustHaveSkillIds || !niceToHaveSkillIds) {
    return;
  }
  const mustSet = new Set(mustHaveSkillIds);
  const overlap = niceToHaveSkillIds.filter((id) => mustSet.has(id));
  if (overlap.length > 0) {
    ctx.addIssue({
      code: "custom",
      path: ["niceToHaveSkillIds"],
      message: "Một kỹ năng không thể xuất hiện đồng thời ở cả Bắt buộc và Ưu tiên.",
    });
  }
}

export const createWorkspaceJobSchema = workspaceJobBaseObjectSchema.superRefine((data, ctx) => {
  validateSalaryRange(data, ctx, true);
  validateDisjointSkills(data.mustHaveSkillIds, data.niceToHaveSkillIds, ctx);
});

export const updateWorkspaceJobSchema = workspaceJobBaseObjectSchema
  .partial()
  .superRefine((data, ctx) => {
    validateSalaryRange(data, ctx, false);
    validateDisjointSkills(data.mustHaveSkillIds, data.niceToHaveSkillIds, ctx);
  });

export type ScreeningQuestionInput = z.input<typeof screeningQuestionInputSchema>;
export type ParsedScreeningQuestionInput = z.output<typeof screeningQuestionInputSchema>;
export type CreateWorkspaceJobInput = z.input<typeof createWorkspaceJobSchema>;
export type ParsedCreateWorkspaceJobInput = z.output<typeof createWorkspaceJobSchema>;
export type UpdateWorkspaceJobInput = z.input<typeof updateWorkspaceJobSchema>;
export type ParsedUpdateWorkspaceJobInput = z.output<typeof updateWorkspaceJobSchema>;
