import { z } from "zod";
import {
  JOB_COLLABORATOR_ROLES,
  PIPELINE_STAGE_TYPES,
  type PipelineStageType,
} from "@/db/schema/jobs";

export const CUSTOM_PIPELINE_STAGE_TYPES = ["screening", "interview", "offer"] as const;
export type CustomPipelineStageType = (typeof CUSTOM_PIPELINE_STAGE_TYPES)[number];

export const TERMINAL_PIPELINE_STAGE_TYPES: readonly PipelineStageType[] = [
  "hired",
  "rejected",
  "withdrawn",
] as const;

export const MAX_PIPELINE_STAGES_PER_JOB = 20;

export const createCustomPipelineStageSchema = z.object({
  jobId: z.uuid("Mã tin tuyển dụng không hợp lệ."),
  name: z
    .string()
    .trim()
    .min(2, "Tên vòng tuyển dụng cần tối thiểu 2 ký tự.")
    .max(80, "Tên vòng tuyển dụng tối đa 80 ký tự."),
  stageType: z.enum(CUSTOM_PIPELINE_STAGE_TYPES, {
    error: "Loại vòng tùy chỉnh chỉ chấp nhận screening, interview hoặc offer.",
  }),
  insertBeforeStageId: z.uuid("Mã vòng chèn trước không hợp lệ.").optional(),
});

export const renamePipelineStageSchema = z.object({
  jobId: z.uuid("Mã tin tuyển dụng không hợp lệ."),
  stageId: z.uuid("Mã vòng tuyển dụng không hợp lệ."),
  name: z
    .string()
    .trim()
    .min(2, "Tên vòng tuyển dụng cần tối thiểu 2 ký tự.")
    .max(80, "Tên vòng tuyển dụng tối đa 80 ký tự."),
  stageType: z
    .enum(PIPELINE_STAGE_TYPES, {
      error: "Loại vòng tuyển dụng không hợp lệ.",
    })
    .optional(),
});

export const reorderPipelineStagesSchema = z.object({
  jobId: z.uuid("Mã tin tuyển dụng không hợp lệ."),
  orderedStageIds: z
    .array(z.uuid("Mã vòng tuyển dụng không hợp lệ."))
    .min(1, "Danh sách vòng tuyển dụng không được để trống.")
    .max(MAX_PIPELINE_STAGES_PER_JOB, "Số lượng vòng tuyển dụng vượt quá giới hạn."),
});

export const deleteCustomPipelineStageSchema = z.object({
  jobId: z.uuid("Mã tin tuyển dụng không hợp lệ."),
  stageId: z.uuid("Mã vòng tuyển dụng không hợp lệ."),
});

export const upsertJobCollaboratorSchema = z.object({
  jobId: z.uuid("Mã tin tuyển dụng không hợp lệ."),
  userId: z.uuid("Mã thành viên không hợp lệ."),
  role: z.enum(JOB_COLLABORATOR_ROLES, {
    error: "Vai trò cộng tác viên tin tuyển dụng không hợp lệ.",
  }),
});

export const removeJobCollaboratorSchema = z.object({
  jobId: z.uuid("Mã tin tuyển dụng không hợp lệ."),
  userId: z.uuid("Mã thành viên không hợp lệ."),
});

export type CreateCustomPipelineStageInput = z.input<typeof createCustomPipelineStageSchema>;
export type RenamePipelineStageInput = z.input<typeof renamePipelineStageSchema>;
export type ReorderPipelineStagesInput = z.input<typeof reorderPipelineStagesSchema>;
export type DeleteCustomPipelineStageInput = z.input<typeof deleteCustomPipelineStageSchema>;
export type UpsertJobCollaboratorInput = z.input<typeof upsertJobCollaboratorSchema>;
export type RemoveJobCollaboratorInput = z.input<typeof removeJobCollaboratorSchema>;
