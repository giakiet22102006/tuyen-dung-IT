import { z } from "zod";

export const cvIdSchema = z.string().uuid("Mã CV không hợp lệ.");

export const cvLabelSchema = z
  .string()
  .trim()
  .min(1, "Tên CV không được để trống.")
  .max(120, "Tên CV tối đa 120 ký tự.");

export const renameCvSchema = z.object({
  cvId: cvIdSchema,
  label: cvLabelSchema,
});

export const uploadCvMetaSchema = z.object({
  originalFilename: z
    .string()
    .trim()
    .min(1, "Tên tệp CV không được để trống.")
    .max(255, "Tên tệp CV quá dài."),
  label: z
    .string()
    .trim()
    .max(120, "Tên gợi nhớ CV tối đa 120 ký tự.")
    .optional(),
  setAsDefault: z.boolean().optional().default(false),
});

export type RenameCvInput = z.infer<typeof renameCvSchema>;
export type UploadCvMetaInput = z.input<typeof uploadCvMetaSchema>;
