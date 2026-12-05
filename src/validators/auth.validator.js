// src/validators/auth.validator.js
const { z } = require("zod");

const requiredString = (requiredMessage) =>
  z.string({
    error: (iss) => (iss.input === undefined ? requiredMessage : requiredMessage),
  });

// Password rule: tối thiểu 8 ký tự, tối đa 72 ký tự (giới hạn bcrypt), phải chứa ít nhất 1 chữ cái và 1 chữ số
const passwordSchema = requiredString("Mật khẩu không được để trống")
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
  .max(72, "Mật khẩu tối đa 72 ký tự")
  .regex(/[A-Za-z]/, "Mật khẩu phải chứa ít nhất một chữ cái")
  .regex(/[0-9]/, "Mật khẩu phải chứa ít nhất một chữ số");

const candidateSignupSchema = z
  .object({
    fullName: requiredString("Họ tên không được để trống")
      .trim()
      .min(2, "Họ tên phải từ 2 ký tự trở lên")
      .max(120, "Họ tên tối đa 120 ký tự"),
    email: requiredString("Email không được để trống")
      .trim()
      .max(254, "Email tối đa 254 ký tự")
      .email("Email không đúng định dạng")
      .toLowerCase(),
    password: passwordSchema,
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.confirmPassword === undefined) return true;
      return data.password === data.confirmPassword;
    },
    {
      message: "Mật khẩu nhập lại không khớp",
      path: ["confirmPassword"],
    }
  );

const employerSignupSchema = z
  .object({
    companyName: requiredString("Tên công ty không được để trống")
      .trim()
      .min(2, "Tên công ty phải từ 2 ký tự trở lên")
      .max(120, "Tên công ty tối đa 120 ký tự"),
    email: requiredString("Email không được để trống")
      .trim()
      .max(254, "Email tối đa 254 ký tự")
      .email("Email không đúng định dạng")
      .toLowerCase(),
    password: passwordSchema,
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.confirmPassword === undefined) return true;
      return data.password === data.confirmPassword;
    },
    {
      message: "Mật khẩu nhập lại không khớp",
      path: ["confirmPassword"],
    }
  );

const loginSchema = z.object({
  email: requiredString("Email không được để trống")
    .trim()
    .max(254, "Email tối đa 254 ký tự")
    .email("Email không đúng định dạng")
    .toLowerCase(),
  password: requiredString("Mật khẩu không được để trống")
    .min(1, "Mật khẩu không được để trống")
    .max(72, "Mật khẩu tối đa 72 ký tự"),
});

const changePasswordSchema = z
  .object({
    currentPassword: requiredString("Mật khẩu hiện tại không được để trống")
      .min(1, "Mật khẩu hiện tại không được để trống")
      .max(72, "Mật khẩu tối đa 72 ký tự"),
    newPassword: passwordSchema,
    confirmPassword: requiredString("Xác nhận mật khẩu không được để trống")
      .min(1, "Vui lòng xác nhận mật khẩu mới")
      .max(72, "Mật khẩu tối đa 72 ký tự"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "Mật khẩu mới không được trùng với mật khẩu hiện tại",
    path: ["newPassword"],
  });

module.exports = {
  candidateSignupSchema,
  employerSignupSchema,
  loginSchema,
  changePasswordSchema,
};
