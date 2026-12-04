// src/validators/admin.validator.js
const { z } = require("zod");
const { JOB_MODERATION } = require("../config/constants");
const { ARTICLE_CATEGORIES, TARGET_AUDIENCES } = require("../models/article.model");

const ALLOWED_ARTICLE_CATEGORIES = new Set(Object.values(ARTICLE_CATEGORIES));
const ALLOWED_TARGET_AUDIENCES = new Set(Object.values(TARGET_AUDIENCES));
const ALLOWED_JOB_MODERATION = new Set(Object.values(JOB_MODERATION));

const booleanLikeSchema = z.any().optional().transform((raw, ctx) => {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw === "boolean") return raw;
  if (raw === "true" || raw === "on" || raw === "1") return true;
  if (raw === "false" || raw === "off" || raw === "0") return false;
  ctx.addIssue({
    code: "custom",
    message: "Giá trị boolean không hợp lệ.",
  });
  return z.NEVER;
});

const createAdminSchema = z.object({
  fullName: z
    .string({
      error: () => "Họ tên quản trị viên phải từ 2 đến 100 ký tự.",
    })
    .trim()
    .min(2, "Họ tên quản trị viên phải từ 2 đến 100 ký tự.")
    .max(100, "Họ tên quản trị viên phải từ 2 đến 100 ký tự."),
  email: z
    .string({
      error: () => "Địa chỉ email không hợp lệ.",
    })
    .trim()
    .email("Địa chỉ email không hợp lệ.")
    .toLowerCase(),
  password: z
    .string({
      error: () => "Mật khẩu phải từ 8 đến 72 ký tự.",
    })
    .min(8, "Mật khẩu phải từ 8 đến 72 ký tự.")
    .max(72, "Mật khẩu phải từ 8 đến 72 ký tự."),
});

const articleInputSchema = z.object({
  title: z
    .string({
      error: () => "Tiêu đề bài viết phải từ 3 đến 250 ký tự.",
    })
    .trim()
    .min(3, "Tiêu đề bài viết phải từ 3 đến 250 ký tự.")
    .max(250, "Tiêu đề bài viết phải từ 3 đến 250 ký tự."),
  slug: z
    .string({
      error: () => "Slug bài viết không hợp lệ.",
    })
    .trim()
    .max(250, "Slug bài viết tối đa 250 ký tự.")
    .optional(),
  category: z
    .string({
      error: () => "Danh mục bài viết không hợp lệ.",
    })
    .trim()
    .refine((v) => ALLOWED_ARTICLE_CATEGORIES.has(v), {
      message: "Danh mục bài viết không hợp lệ.",
    })
    .optional(),
  targetAudience: z
    .string({
      error: () => "Đối tượng độc giả không hợp lệ.",
    })
    .trim()
    .refine((v) => ALLOWED_TARGET_AUDIENCES.has(v), {
      message: "Đối tượng độc giả không hợp lệ.",
    })
    .optional(),
  summary: z
    .string({
      error: () => "Đoạn tóm tắt không được để trống.",
    })
    .trim()
    .min(1, "Đoạn tóm tắt không được để trống.")
    .max(1000, "Đoạn tóm tắt tối đa 1.000 ký tự."),
  content: z
    .string({
      error: () => "Nội dung bài viết không được để trống.",
    })
    .trim()
    .min(1, "Nội dung bài viết không được để trống.")
    .max(100000, "Nội dung bài viết tối đa 100.000 ký tự."),
  thumbnail: z
    .string({
      error: () => "Đường dẫn ảnh đại diện không hợp lệ.",
    })
    .trim()
    .max(500, "Đường dẫn ảnh đại diện tối đa 500 ký tự.")
    .optional(),
  tags: z
    .union([
      z.string().max(500, "Danh sách thẻ tối đa 500 ký tự."),
      z.array(z.string().max(50)).max(20, "Tối đa 20 thẻ."),
    ])
    .optional(),
  readingTime: z.any().optional().transform((raw, ctx) => {
    if (raw === undefined || raw === null || raw === "") return undefined;
    if (typeof raw === "boolean" || typeof raw === "object") {
      ctx.addIssue({
        code: "custom",
        message: "Thời gian đọc không hợp lệ.",
      });
      return z.NEVER;
    }
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 1 || num > 120) {
      ctx.addIssue({
        code: "custom",
        message: "Thời gian đọc phải là số nguyên từ 1 đến 120 phút.",
      });
      return z.NEVER;
    }
    return num;
  }),
  isGated: booleanLikeSchema,
  isOriginal: booleanLikeSchema,
  isPublished: booleanLikeSchema,
  sourceName: z.string().trim().max(200).optional(),
  sourceUrl: z.string().trim().max(500).optional(),
  originalAuthor: z.string().trim().max(200).optional(),
});

const moderationActionSchema = z.object({
  action: z
    .enum(
      ["approve", "reject", "ban", "unban", "hide", "show", "visible", "hidden", "delete"],
      {
        error: () => "Hành động kiểm duyệt không hợp lệ.",
      }
    )
    .optional(),
  moderation: z
    .string({
      error: () => "Trạng thái kiểm duyệt không hợp lệ.",
    })
    .trim()
    .refine((v) => ALLOWED_JOB_MODERATION.has(v), {
      message: "Trạng thái kiểm duyệt không hợp lệ.",
    })
    .optional(),
  reason: z
    .string({
      error: () => "Lý do kiểm duyệt không hợp lệ.",
    })
    .trim()
    .max(500, "Lý do kiểm duyệt tối đa 500 ký tự.")
    .optional(),
  note: z
    .string({
      error: () => "Ghi chú kiểm duyệt không hợp lệ.",
    })
    .trim()
    .max(1000, "Ghi chú kiểm duyệt tối đa 1.000 ký tự.")
    .optional(),
});

module.exports = {
  createAdminSchema,
  articleInputSchema,
  moderationActionSchema,
};
