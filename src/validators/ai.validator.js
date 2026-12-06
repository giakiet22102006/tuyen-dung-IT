// src/validators/ai.validator.js
const { z } = require("zod");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const objectIdSchema = (message) =>
  z
    .string({
      error: () => message,
    })
    .trim()
    .regex(OBJECT_ID_REGEX, message);

const aiChatHistoryItemSchema = z.object({
  role: z.enum(["user", "assistant", "model"], {
    error: () => "Vai trò tin nhắn không hợp lệ.",
  }),
  text: z
    .string({
      error: () => "Nội dung lịch sử chat không hợp lệ.",
    })
    .max(10000, "Tin nhắn lịch sử quá dài.")
    .transform((s) => s.slice(0, 1000)),
});

const ALLOWED_PAGE_CONTEXT_QUERY_KEYS = new Set([
  "keyword",
  "q",
  "city",
  "position",
  "workingForm",
  "skill",
  "salary",
  "salaryRange",
  "page",
  "sort",
  "company",
]);

const aiChatSchema = z.object({
  message: z
    .string({
      error: () => "Vui lòng nhập nội dung câu hỏi.",
    })
    .trim()
    .min(1, "Vui lòng nhập nội dung câu hỏi.")
    .max(1000, "Nội dung câu hỏi tối đa 1.000 ký tự."),
  history: z
    .array(aiChatHistoryItemSchema, {
      error: () => "Lịch sử hội thoại không hợp lệ.",
    })
    .max(20, "Lịch sử hội thoại tối đa 20 tin nhắn.")
    .optional()
    .default([]),
  pageContext: z
    .object({
      pathname: z.string().max(200).optional(),
      activeJobSlug: z.string().max(160).optional(),
      activeCompanySlug: z.string().max(160).optional(),
      query: z
        .record(
          z.string().max(40, "Tên tham số truy vấn tối đa 40 ký tự."),
          z.string().max(100, "Giá trị tham số truy vấn tối đa 100 ký tự.")
        )
        .refine((obj) => Object.keys(obj).length <= 10, {
          message: "Tham số truy vấn trang tối đa 10 mục.",
        })
        .transform((obj) => {
          const filtered = {};
          for (const [k, v] of Object.entries(obj)) {
            if (ALLOWED_PAGE_CONTEXT_QUERY_KEYS.has(k)) {
              filtered[k] = v;
            }
          }
          return filtered;
        })
        .optional(),
    })
    .optional()
    .nullable(),
});

const aiMatchCvSchema = z.object({
  jobId: objectIdSchema("Mã việc làm (jobId) không hợp lệ."),
  cvSource: z
    .enum(["upload", "default_cv", "it_profile"], {
      error: () => "Nguồn CV không hợp lệ.",
    })
    .optional()
    .default("upload"),
  cvText: z.any().optional().transform((raw, ctx) => {
    if (raw === undefined || raw === null) return "";
    if (typeof raw !== "string") {
      ctx.addIssue({
        code: "custom",
        message: "Dữ liệu văn bản CV không hợp lệ.",
      });
      return z.NEVER;
    }
    if (raw.trim().length > 20000) {
      ctx.addIssue({
        code: "custom",
        message: "Nội dung CV vượt quá giới hạn cho phép (tối đa 20.000 ký tự).",
      });
      return z.NEVER;
    }
    return raw;
  }),
});

const aiInterviewPrepSchema = z.object({
  jobId: objectIdSchema("Mã việc làm (jobId) không hợp lệ."),
});

const aiGenerateJdSchema = z.object({
  title: z
    .string({
      error: () => "Tiêu đề công việc phải từ 3 đến 200 ký tự.",
    })
    .trim()
    .min(3, "Tiêu đề công việc phải từ 3 đến 200 ký tự.")
    .max(200, "Tiêu đề công việc phải từ 3 đến 200 ký tự."),
  position: z.any().optional().transform((raw, ctx) => {
    if (raw === undefined || raw === null || raw === "") return "middle";
    if (typeof raw !== "string") {
      ctx.addIssue({
        code: "custom",
        message: "Cấp bậc không hợp lệ.",
      });
      return z.NEVER;
    }
    return raw.trim().slice(0, 40) || "middle";
  }),
  workingForm: z.any().optional().transform((raw, ctx) => {
    if (raw === undefined || raw === null || raw === "") return "office";
    if (typeof raw !== "string") {
      ctx.addIssue({
        code: "custom",
        message: "Hình thức làm việc không hợp lệ.",
      });
      return z.NEVER;
    }
    return raw.trim().slice(0, 40) || "office";
  }),
  city: z.any().optional().transform((raw, ctx) => {
    if (raw === undefined || raw === null || raw === "") return "hanoi";
    if (typeof raw !== "string") {
      ctx.addIssue({
        code: "custom",
        message: "Địa điểm không hợp lệ.",
      });
      return z.NEVER;
    }
    return raw.trim().slice(0, 40) || "hanoi";
  }),
  skills: z.any().optional().transform((raw, ctx) => {
    if (raw === undefined || raw === null || raw === "") return [];
    let items;
    if (typeof raw === "string") {
      if (raw.length > 1000) {
        ctx.addIssue({
          code: "custom",
          message: "Danh sách kỹ năng vượt quá giới hạn cho phép.",
        });
        return z.NEVER;
      }
      items = raw.split(",");
    } else if (Array.isArray(raw)) {
      if (!raw.every((s) => typeof s === "string")) {
        ctx.addIssue({
          code: "custom",
          message: "Danh sách kỹ năng không hợp lệ.",
        });
        return z.NEVER;
      }
      items = raw;
    } else {
      ctx.addIssue({
        code: "custom",
        message: "Danh sách kỹ năng không hợp lệ.",
      });
      return z.NEVER;
    }

    return items
      .slice(0, 20)
      .map((s) => ({ name: s.trim().slice(0, 50) }))
      .filter((s) => s.name);
  }),
});

const aiScreenCvSchema = z.object({
  applicationId: objectIdSchema("Mã hồ sơ (applicationId) không hợp lệ."),
});

const aiModerateJobSchema = z.object({
  jobId: z
    .string({
      error: () => "Mã việc làm không hợp lệ.",
    })
    .trim()
    .refine((v) => v === "" || v === "custom" || OBJECT_ID_REGEX.test(v), {
      message: "Mã việc làm không hợp lệ.",
    })
    .optional(),
  title: z
    .string({
      error: () => "Tiêu đề việc làm không hợp lệ.",
    })
    .max(300, "Tiêu đề việc làm tối đa 300 ký tự.")
    .optional(),
  description: z
    .string({
      error: () => "Mô tả việc làm không hợp lệ.",
    })
    .max(10000, "Mô tả việc làm tối đa 10.000 ký tự.")
    .optional(),
  salaryMin: z.union([z.number(), z.string().max(30), z.null()]).optional(),
  salaryMax: z.union([z.number(), z.string().max(30), z.null()]).optional(),
});

const aiDraftEmailSchema = z.object({
  type: z
    .enum(["interview", "rejection"], {
      error: () => "Loại email không hợp lệ.",
    })
    .optional()
    .default("interview"),
  applicationId: objectIdSchema("Mã hồ sơ (applicationId) không hợp lệ.").optional(),
  candidateName: z
    .string({
      error: () => "Tên ứng viên không hợp lệ.",
    })
    .trim()
    .max(120, "Tên ứng viên tối đa 120 ký tự.")
    .optional(),
  jobTitle: z
    .string({
      error: () => "Tên vị trí tuyển dụng không hợp lệ.",
    })
    .trim()
    .max(200, "Tên vị trí tuyển dụng tối đa 200 ký tự.")
    .optional(),
  companyName: z
    .string({
      error: () => "Tên công ty không hợp lệ.",
    })
    .trim()
    .max(200, "Tên công ty tối đa 200 ký tự.")
    .optional(),
  interviewDate: z
    .string({
      error: () => "Ngày phỏng vấn không hợp lệ.",
    })
    .trim()
    .max(40, "Ngày phỏng vấn tối đa 40 ký tự.")
    .optional(),
  interviewTime: z
    .string({
      error: () => "Giờ phỏng vấn không hợp lệ.",
    })
    .trim()
    .max(20, "Giờ phỏng vấn tối đa 20 ký tự.")
    .optional(),
  location: z
    .string({
      error: () => "Địa điểm phỏng vấn không hợp lệ.",
    })
    .trim()
    .max(300, "Địa điểm phỏng vấn tối đa 300 ký tự.")
    .optional(),
  reason: z
    .string({
      error: () => "Lý do không hợp lệ.",
    })
    .trim()
    .max(2000, "Lý do tối đa 2.000 ký tự.")
    .optional(),
  notes: z
    .string({
      error: () => "Ghi chú không hợp lệ.",
    })
    .trim()
    .max(2000, "Ghi chú tối đa 2.000 ký tự.")
    .optional(),
});

module.exports = {
  aiChatSchema,
  aiMatchCvSchema,
  aiInterviewPrepSchema,
  aiGenerateJdSchema,
  aiScreenCvSchema,
  aiModerateJobSchema,
  aiDraftEmailSchema,
};
