import { z } from "zod";

export const screeningAnswerValueSchema = z.union([
  z.string().trim().max(1000, "Câu trả lời không được vượt quá 1.000 ký tự."),
  z.number().finite("Giá trị số không hợp lệ."),
  z.boolean(),
]);

export type ScreeningAnswerValue = z.infer<typeof screeningAnswerValueSchema>;

export const submitDirectApplicationSchema = z.object({
  jobId: z.string().uuid("Mã tin tuyển dụng không hợp lệ."),
  cvId: z.string().uuid("Vui lòng chọn một CV hợp lệ từ Kho CV."),
  coverLetter: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z
      .string()
      .trim()
      .max(2000, "Lời nhắn bổ sung không được vượt quá 2.000 ký tự.")
      .nullable()
      .optional()
  ),
  screeningAnswers: z
    .record(z.string().uuid("Mã câu hỏi sàng lọc không hợp lệ."), screeningAnswerValueSchema)
    .optional()
    .default({}),
  pdplConsent: z.boolean(),
  cvRetentionConsent: z.boolean().optional().default(false),
  aiCvProcessingConsent: z.boolean().optional().default(false),
  confirmApplyToBlockedCompany: z.boolean().optional().default(false),
});

export type SubmitDirectApplicationInput = z.input<typeof submitDirectApplicationSchema>;
export type SubmitDirectApplicationParsed = z.infer<typeof submitDirectApplicationSchema>;

export const swapApplicationCvSchema = z.object({
  applicationId: z.string().uuid("Mã đơn ứng tuyển không hợp lệ."),
  cvId: z.string().uuid("Mã CV không hợp lệ."),
});

export type SwapApplicationCvInput = z.input<typeof swapApplicationCvSchema>;
export type SwapApplicationCvParsed = z.infer<typeof swapApplicationCvSchema>;

export const withdrawApplicationSchema = z.object({
  applicationId: z.string().uuid("Mã đơn ứng tuyển không hợp lệ."),
  reason: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z
      .string()
      .trim()
      .max(500, "Lý do rút hồ sơ không được vượt quá 500 ký tự.")
      .nullable()
      .optional()
  ),
});

export type WithdrawApplicationInput = z.input<typeof withdrawApplicationSchema>;
export type WithdrawApplicationParsed = z.infer<typeof withdrawApplicationSchema>;
