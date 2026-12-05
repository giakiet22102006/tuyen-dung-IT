// src/validators/application.validator.js
const { z } = require("zod");
const { APPLICATION_STATUS } = require("../config/constants");

const ALLOWED_APPLICATION_STATUSES = new Set(Object.values(APPLICATION_STATUS));
const PHONE_REGEX = /^[0-9+\-\s().]{8,20}$/;

const requiredString = (message) =>
  z.string({
    error: () => message,
  });

const applyJobSchema = z.object({
  fullName: requiredString("Họ tên không được để trống")
    .trim()
    .min(2, "Họ tên phải từ 2 ký tự trở lên")
    .max(120, "Họ tên tối đa 120 ký tự"),
  email: requiredString("Email không được để trống")
    .trim()
    .email("Email không đúng định dạng")
    .toLowerCase(),
  phone: requiredString("Số điện thoại không được để trống")
    .trim()
    .min(1, "Số điện thoại không được để trống")
    .regex(PHONE_REGEX, "Số điện thoại không hợp lệ"),
  applyType: z
    .enum(["file", "upload", "it_profile", "saved_cv"], {
      error: () => "Phương thức ứng tuyển không hợp lệ",
    })
    .optional()
    .default("file"),
  coverLetter: z
    .string({
      error: () => "Thư giới thiệu không hợp lệ",
    })
    .trim()
    .max(5000, "Thư giới thiệu tối đa 5.000 ký tự")
    .optional()
    .default(""),
});

const updateApplicationStatusSchema = z.object({
  status: z
    .string({
      error: () => "Trạng thái hồ sơ không hợp lệ",
    })
    .trim()
    .refine((val) => ALLOWED_APPLICATION_STATUSES.has(val), {
      message: "Trạng thái hồ sơ không hợp lệ",
    }),
  note: z
    .string({
      error: () => "Ghi chú không hợp lệ",
    })
    .trim()
    .max(2000, "Ghi chú tối đa 2.000 ký tự")
    .optional(),
  rejectionReason: z
    .string({
      error: () => "Lý do từ chối không hợp lệ",
    })
    .trim()
    .max(500, "Lý do từ chối tối đa 500 ký tự")
    .optional(),
  rejectionNote: z
    .string({
      error: () => "Ghi chú từ chối không hợp lệ",
    })
    .trim()
    .max(2000, "Ghi chú từ chối tối đa 2.000 ký tự")
    .optional(),
});

module.exports = {
  applyJobSchema,
  updateApplicationStatusSchema,
};
