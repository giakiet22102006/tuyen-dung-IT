// src/controllers/auth/passwordReset.controller.js
const crypto = require("crypto");
const { Candidate, Employer, Otp } = require("../../models");
const { hashPassword } = require("../../services/auth.service");
const { sendOtpEmail } = require("../../services/mail.service");
const { verifyOtp } = require("../../services/otp.service");
const { issueAndDeliverOtp } = require("../../services/authAccount.service");
const { isSecureCookie } = require("../../utils/cookieOptions");
const {
  normalizeEmail,
  isValidSixDigitOtp,
  formatOtpVerifyError,
} = require("../../utils/authFlowHelpers");

const getRoleLabel = (userType) => (userType === "employer" ? "Nhà tuyển dụng" : "Ứng viên");

const HEX_TOKEN_REGEX = /^[a-f0-9]{64}$/i;
const RESET_COOKIE_NAME = "itj_pwd_reset";
const GENERIC_OTP_SENT_MSG =
  "Nếu địa chỉ email tồn tại và đủ điều kiện, mã xác thực OTP đã được gửi tới hộp thư của bạn.";
const hashResetToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

function getResetCookieBaseOptions() {
  return {
    httpOnly: true,
    secure: isSecureCookie(),
    signed: true,
    sameSite: "strict",
    path: "/",
  };
}

function readResetCookie(req, expectedUserType) {
  const raw = req.signedCookies && req.signedCookies[RESET_COOKIE_NAME];
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.email !== "string" ||
      typeof parsed.token !== "string" ||
      parsed.userType !== expectedUserType ||
      !HEX_TOKEN_REGEX.test(parsed.token)
    ) {
      return null;
    }
    const cleanEmail = parsed.email.toLowerCase().trim();
    if (!cleanEmail) return null;
    return { email: cleanEmail, userType: parsed.userType, token: parsed.token };
  } catch {
    return null;
  }
}

async function findResetTargetAccount(userType, cleanEmail) {
  if (userType !== "employer") {
    const user = await Candidate.findOne({ email: cleanEmail, deletedAt: null });
    return { user, isTeamMember: false };
  }

  let user = await Employer.findOne({ email: cleanEmail, deletedAt: null }).select("+teamMembers.password");
  if (user) {
    return { user, isTeamMember: false };
  }

  user = await Employer.findOne({ "teamMembers.email": cleanEmail, deletedAt: null }).select(
    "+teamMembers.password"
  );
  return { user, isTeamMember: Boolean(user) };
}

function validateResetPasswordInput(newPassword, confirmPassword) {
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return "Mật khẩu mới phải có ít nhất 8 ký tự.";
  }
  if (newPassword.length > 72) {
    return "Mật khẩu mới tối đa 72 ký tự.";
  }
  if (!/(?=.*[a-zA-Z])(?=.*[0-9])/.test(newPassword)) {
    return "Mật khẩu phải chứa ít nhất một chữ cái và một chữ số.";
  }
  if (newPassword !== confirmPassword) {
    return "Mật khẩu xác nhận không khớp.";
  }
  return null;
}

const renderForgotPassword = (userType) => (req, res) => {
  res.render("pages/forgot-password", {
    title: `Quên mật khẩu (${getRoleLabel(userType)})`,
    userRole: userType,
    errors: {},
    old: {},
  });
};

const postForgotPassword = (userType) => async (req, res) => {
  const { email } = req.body;
  if (typeof email !== "string" || !email.includes("@")) {
    return res.status(400).render("pages/forgot-password", {
      title: `Quên mật khẩu (${getRoleLabel(userType)})`,
      userRole: userType,
      errors: { email: "Vui lòng nhập địa chỉ email hợp lệ" },
      old: req.body,
    });
  }

  const cleanEmail = email.toLowerCase().trim();
  const { user } = await findResetTargetAccount(userType, cleanEmail);

  if (!user || user.status === "banned") {
    req.flash("success", GENERIC_OTP_SENT_MSG);
    return res.redirect(`/${userType}/verify-otp?email=${encodeURIComponent(cleanEmail)}`);
  }

  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType,
    type: "forgot_password",
    sendEmail: (otpCode) => sendOtpEmail(cleanEmail, otpCode, userType),
    logContext: "Lỗi gửi email OTP quên mật khẩu",
  });

  if (!otpResult.ok) {
    return res.status(500).render("pages/forgot-password", {
      title: `Quên mật khẩu (${getRoleLabel(userType)})`,
      userRole: userType,
      errors: { email: "Không thể gửi email OTP lúc này. Vui lòng thử lại sau." },
      old: req.body,
    });
  }

  req.flash("success", GENERIC_OTP_SENT_MSG);
  res.redirect(`/${userType}/verify-otp?email=${encodeURIComponent(cleanEmail)}`);
};

const renderVerifyOtp = (userType) => (req, res) => {
  const email = typeof req.query.email === "string" ? req.query.email.trim() : "";
  if (!email) {
    return res.redirect(`/${userType}/forgot-password`);
  }

  res.render("pages/verify-otp", {
    title: `Xác thực mã OTP (${getRoleLabel(userType)})`,
    userRole: userType,
    email,
    errors: {},
  });
};

const postVerifyOtp = (userType) => async (req, res) => {
  const cleanEmail = normalizeEmail(req.body.email);
  const cleanOtp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";

  const renderOtpError = (otpError) =>
    res.status(400).render("pages/verify-otp", {
      title: `Xác thực mã OTP (${getRoleLabel(userType)})`,
      userRole: userType,
      email: cleanEmail,
      errors: { otp: otpError },
    });

  if (!cleanEmail || !isValidSixDigitOtp(cleanOtp)) {
    return renderOtpError("Mã OTP phải gồm chính xác 6 chữ số.");
  }

  const verifyResult = await verifyOtp({
    email: cleanEmail,
    otp: cleanOtp,
    userType,
    type: "forgot_password",
    consumeOnSuccess: false,
    extraFilter: { isVerified: { $ne: true } },
  });

  if (!verifyResult.ok) {
    const errorMsg = formatOtpVerifyError(verifyResult, {
      expired: "Mã OTP đã hết hạn, không tồn tại hoặc đã vượt quá 5 lần thử. Vui lòng yêu cầu mã mới.",
      maxAttempts: "Bạn đã nhập sai mã quá 5 lần. Vui lòng yêu cầu gửi mã mới.",
    });
    return renderOtpError(errorMsg);
  }

  // Khớp OTP thành công -> Tạo resetToken ngẫu nhiên 256-bit, lưu SHA-256 hash vào DB và cấp signed HttpOnly cookie
  const resetToken = crypto.randomBytes(32).toString("hex");
  const { otpRecord } = verifyResult;
  otpRecord.isVerified = true;
  otpRecord.resetToken = hashResetToken(resetToken);
  await otpRecord.save();

  res.cookie(
    RESET_COOKIE_NAME,
    JSON.stringify({ email: cleanEmail, userType, token: resetToken }),
    { ...getResetCookieBaseOptions(), maxAge: 10 * 60 * 1000 }
  );

  res.redirect(`/${userType}/reset-password`);
};

const renderResetPassword = (userType) => async (req, res) => {
  res.set("Referrer-Policy", "no-referrer");
  res.set("Cache-Control", "no-store");

  const resetSession = readResetCookie(req, userType);
  if (!resetSession) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Đường dẫn không hợp lệ hoặc đã hết hạn.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  const { email: cleanEmail, token } = resetSession;
  const otpRecord = await Otp.findOne({
    email: cleanEmail,
    userType,
    type: "forgot_password",
    resetToken: hashResetToken(token),
    isVerified: true,
    expiresAt: { $gt: new Date() },
  });

  if (!otpRecord) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Phiên xác thực đã hết hạn. Vui lòng thực hiện lại từ đầu.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  res.render("pages/reset-password", {
    title: `Đặt lại mật khẩu mới (${getRoleLabel(userType)})`,
    userRole: userType,
    email: cleanEmail,
    errors: {},
  });
};

async function applyAccountPasswordReset(user, isTeamMember, cleanEmail, newPassword) {
  if (isTeamMember) {
    const member = (user.teamMembers || []).find(
      (m) => m.email && m.email.toLowerCase().trim() === cleanEmail
    );
    if (!member) return false;
    member.password = await hashPassword(newPassword);
    member.tokenVersion = (member.tokenVersion || 0) + 1;
    await user.save();
    return true;
  }

  user.password = await hashPassword(newPassword);
  user.authProvider = "local"; // Đã có mật khẩu thật -> buộc xác thực currentPassword khi đổi mật khẩu sau này
  user.tokenVersion = (user.tokenVersion || 0) + 1; // Hủy mọi session cũ
  user.isEmailVerified = true; // Đã chứng minh quyền sở hữu hòm thư qua mã OTP
  await user.save();
  return true;
}

const postResetPassword = (userType) => async (req, res) => {
  const { newPassword, confirmPassword } = req.body;
  const resetSession = readResetCookie(req, userType);

  if (!resetSession) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Yêu cầu đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  const { email: cleanEmail, token: safeToken } = resetSession;
  const passwordErr = validateResetPasswordInput(newPassword, confirmPassword);
  if (passwordErr) {
    return res.status(400).render("pages/reset-password", {
      title: `Đặt lại mật khẩu mới (${getRoleLabel(userType)})`,
      userRole: userType,
      email: cleanEmail,
      errors: { newPassword: passwordErr },
    });
  }

  // Tiêu thụ nguyên tử (one-time use) resetToken để chặn replay hoặc double-submit đồng thời
  const otpRecord = await Otp.findOneAndDelete({
    email: cleanEmail,
    userType,
    type: "forgot_password",
    resetToken: hashResetToken(safeToken),
    isVerified: true,
    expiresAt: { $gt: new Date() },
  });

  if (!otpRecord) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Yêu cầu đặt lại mật khẩu đã hết hạn. Vui lòng thử lại.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  const { user, isTeamMember } = await findResetTargetAccount(userType, cleanEmail);
  if (!user || user.status === "banned") {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    await Otp.deleteMany({ email: cleanEmail, userType, type: "forgot_password" });
    req.flash("error", "Tài khoản không tồn tại hoặc đã bị khóa.");
    return res.redirect(`/${userType}/login`);
  }

  const updated = await applyAccountPasswordReset(user, isTeamMember, cleanEmail, newPassword);
  if (!updated) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    await Otp.deleteMany({ email: cleanEmail, userType, type: "forgot_password" });
    req.flash("error", "Không tìm thấy tài khoản thành viên tương ứng.");
    return res.redirect(`/${userType}/login`);
  }

  await Otp.deleteMany({ email: cleanEmail, userType, type: "forgot_password" });
  res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());

  req.flash("success", "Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.");
  res.redirect(`/${userType}/login`);
};

module.exports = {
  renderForgotPassword,
  postForgotPassword,
  renderVerifyOtp,
  postVerifyOtp,
  renderResetPassword,
  postResetPassword,
};
