import { z } from "zod";

const emailField = z
  .string()
  .trim()
  .min(1, "Vui lòng nhập địa chỉ email.")
  .pipe(z.email("Địa chỉ email không đúng định dạng."));

const passwordStrengthField = z
  .string()
  .min(8, "Mật khẩu cần tối thiểu 8 ký tự.")
  .max(128, "Mật khẩu tối đa 128 ký tự.")
  .regex(/[A-Za-z]/, "Mật khẩu cần có ít nhất 1 chữ cái.")
  .regex(/\d/, "Mật khẩu cần có ít nhất 1 chữ số.");

export const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Họ và tên cần tối thiểu 2 ký tự.")
    .max(100, "Họ và tên tối đa 100 ký tự."),
  email: emailField,
  password: passwordStrengthField,
});

export const verifyEmailSchema = z.object({
  email: emailField,
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Mã OTP gồm đúng 6 chữ số."),
});

export const forgotPasswordResetSchema = z.object({
  email: emailField,
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Mã OTP gồm đúng 6 chữ số."),
  password: passwordStrengthField,
});

export const twoFactorTotpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Mã xác thực TOTP gồm đúng 6 chữ số."),
});

export const twoFactorBackupSchema = z.object({
  code: z
    .string()
    .trim()
    .min(6, "Mã dự phòng không hợp lệ.")
    .max(32, "Mã dự phòng không hợp lệ."),
});

export const twoFactorPasswordSchema = z.object({
  password: z.string().min(1, "Vui lòng nhập mật khẩu tài khoản để xác nhận."),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordResetInput = z.infer<typeof forgotPasswordResetSchema>;
