// src/controllers/shared/authFlow.helper.js
// Shared Express handler factories for Candidate & Employer auth flows
const { hashPassword, comparePassword, signUserToken } = require("../../services/auth.service");
const { sendRegistrationOtpEmail } = require("../../services/mail.service");
const { verifyOtp } = require("../../services/otp.service");
const {
  issueAndDeliverOtp,
  parsePasswordChangePayload,
  sendSecurityLoginNotification,
} = require("../../services/authAccount.service");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const {
  UNIFORM_RESEND_OTP_MSG,
  normalizeEmail,
  isValidSixDigitOtp,
  isGoogleNoPasswordUser,
  getSafeNext,
  buildVerifyRegistrationUrl,
  setAuthCookie,
  formatOtpVerifyError,
} = require("../../utils/authFlowHelpers");

/**
 * Hoàn tất phiên đăng nhập: gắn JWT cookie, gửi cảnh báo bảo mật (awaited cho Vercel Serverless), flash & redirect.
 */
async function completeAuthSession(
  req,
  res,
  { token, toEmail, fullName, userType, loginTime, logContext, successMsg, redirectUrl }
) {
  setAuthCookie(res, token);
  await sendSecurityLoginNotification(req, {
    toEmail,
    fullName,
    userType,
    loginTime,
    logContext,
  });
  req.flash("success", successMsg);
  return res.redirect(redirectUrl);
}

/**
 * Xử lý tài khoản đã tồn tại khi đăng ký (đã xóa mềm / đã xác thực / chờ xác thực gửi lại OTP).
 */
async function handleExistingUnverifiedSignup(
  req,
  res,
  existing,
  { role, cleanEmail, verifyUrl, deletedErrorMsg, logContext, onBeforeRedirect, renderSignupError }
) {
  if (existing.deletedAt) {
    return renderSignupError({ email: deletedErrorMsg });
  }
  if (existing.isEmailVerified !== false) {
    return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
  }

  // Tài khoản chưa xác thực email: KHÔNG âm thầm ghi đè thông tin trước khi xác minh quyền sở hữu OTP
  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: role,
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, role),
    logContext,
  });

  if (otpResult.throttled) {
    if (onBeforeRedirect) onBeforeRedirect();
    req.flash(
      "error",
      `Mã OTP đã được gửi gần đây. Vui lòng kiểm tra hòm thư hoặc đợi ${otpResult.retryAfterSec} giây để gửi lại.`
    );
    return res.redirect(verifyUrl);
  }

  if (!otpResult.ok) {
    return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
  }

  if (onBeforeRedirect) onBeforeRedirect();
  req.flash("success", "Email này đang chờ xác thực. Chúng tôi đã gửi lại mã OTP mới tới hòm thư của bạn!");
  return res.redirect(verifyUrl);
}

/**
 * Tạo cặp handler renderVerifyRegistration & postVerifyRegistration dùng chung cho Candidate/Employer.
 * Đảm bảo luôn truyền `next` khi re-render form báo lỗi OTP.
 */
function createVerifyRegistrationHandlers({
  role,
  Model,
  bannedStatus,
  title,
  signupPath,
  loginPath,
  defaultRedirect,
  notFoundMsg,
  bannedMsgPrefix,
  successMsg,
  getExtraNext,
  onRenderWithNext,
  onVerified,
}) {
  const renderVerifyRegistration = (req, res) => {
    const email = normalizeEmail(req.query.email);
    const extraNext = getExtraNext ? getExtraNext(req) : "";
    const nextUrl = getSafeNext(req.query.next, extraNext);
    if (!email) {
      return res.redirect(nextUrl ? `${signupPath}?next=${encodeURIComponent(nextUrl)}` : signupPath);
    }
    if (onRenderWithNext && req.query.next && nextUrl) {
      onRenderWithNext(res, nextUrl);
    }
    res.render("pages/verify-registration", {
      title,
      userRole: role,
      email,
      next: nextUrl,
      errors: {},
    });
  };

  const postVerifyRegistration = async (req, res) => {
    const cleanEmail = normalizeEmail(req.body.email);
    const cleanOtp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";
    const extraNext = getExtraNext ? getExtraNext(req) : "";
    const nextUrl = getSafeNext(req.body.next, req.query.next, extraNext);

    const renderVerifyError = (otpError) =>
      res.status(400).render("pages/verify-registration", {
        title,
        userRole: role,
        email: cleanEmail,
        next: nextUrl,
        errors: { otp: otpError },
      });

    if (!isValidSixDigitOtp(cleanOtp)) {
      return renderVerifyError("Mã OTP phải gồm đúng 6 chữ số.");
    }

    const verifyResult = await verifyOtp({ email: cleanEmail, otp: cleanOtp, userType: role, type: "register" });
    if (!verifyResult.ok) {
      return renderVerifyError(formatOtpVerifyError(verifyResult));
    }

    const account = await Model.findOne({ email: cleanEmail, deletedAt: null });
    if (!account) {
      req.flash("error", notFoundMsg);
      return res.redirect(signupPath);
    }
    if (account.status === bannedStatus) {
      const reasonMsg = account.banReason ? ` Lí do: ${account.banReason}` : "";
      req.flash("error", `${bannedMsgPrefix}${reasonMsg}`);
      return res.redirect(loginPath);
    }

    account.isEmailVerified = true;
    account.tokenVersion = (account.tokenVersion || 0) + 1;
    await account.save();

    if (onVerified) onVerified(res);
    setAuthCookie(res, signUserToken(account, role));
    req.flash("success", successMsg);
    return res.redirect(nextUrl || defaultRedirect);
  };

  return { renderVerifyRegistration, postVerifyRegistration };
}

/**
 * Tạo handler gửi lại mã OTP xác thực đăng ký (chống email enumeration bằng thông báo đồng nhất).
 */
function createResendRegistrationOtpHandler({ role, Model, bannedStatus, logContext, getExtraNext }) {
  return async (req, res) => {
    const cleanEmail = normalizeEmail(req.body.email);
    const extraNext = getExtraNext ? getExtraNext(req) : "";
    const nextUrl = getSafeNext(req.body.next, req.query.next, extraNext);
    const verifyUrl = buildVerifyRegistrationUrl(role, cleanEmail, nextUrl);

    const account = await Model.findOne({ email: cleanEmail, deletedAt: null });
    if (!account || account.isEmailVerified || account.status === bannedStatus) {
      req.flash("success", UNIFORM_RESEND_OTP_MSG);
      return res.redirect(verifyUrl);
    }

    const otpResult = await issueAndDeliverOtp({
      email: cleanEmail,
      userType: role,
      type: "register",
      sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, role),
      logContext,
    });

    if (!otpResult.ok) {
      req.flash("error", "Không thể gửi lại email xác thực OTP lúc này. Vui lòng thử lại sau.");
      return res.redirect(verifyUrl);
    }

    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  };
}

/**
 * Tạo cặp handler renderChangePassword & postChangePassword dùng chung cho Candidate/Employer.
 * Dùng thống nhất `isGoogleNoPasswordUser` cho guard tài khoản Google chưa đặt mật khẩu.
 */
function createChangePasswordHandlers({
  role,
  Model,
  getTitle,
  profileRedirect,
  loginRedirect,
  setPasswordSuccessMsg,
  handleTeamMember,
}) {
  const renderChangePassword = (req, res) => {
    const isGoogleNoPassword = isGoogleNoPasswordUser(req.user);
    res.render("pages/change-password", {
      title: getTitle(isGoogleNoPassword),
      userRole: role,
      isGoogleNoPassword,
      errors: {},
      old: {},
    });
  };

  const postChangePassword = async (req, res) => {
    if (handleTeamMember && req.user.currentMember && req.user.currentMember._id) {
      const renderMemberError = (errors) =>
        res.status(400).render("pages/change-password", {
          title: getTitle(false),
          userRole: role,
          isGoogleNoPassword: false,
          errors,
          old: req.body,
        });
      const parsed = parsePasswordChangePayload(req.body, { isGoogleNoPassword: false });
      if (!parsed.success) return renderMemberError(parsed.errors);
      return handleTeamMember(req, res, parsed.data.currentPassword, parsed.data.newPassword, renderMemberError);
    }

    const account = await Model.findById(req.user._id).select("+password");
    if (!account) {
      return res.redirect(loginRedirect);
    }

    const isGoogleNoPassword = isGoogleNoPasswordUser(account);
    const renderError = (errors) =>
      res.status(400).render("pages/change-password", {
        title: getTitle(isGoogleNoPassword),
        userRole: role,
        isGoogleNoPassword,
        errors,
        old: req.body,
      });

    const result = parsePasswordChangePayload(req.body, { isGoogleNoPassword });
    if (!result.success) return renderError(result.errors);

    if (!isGoogleNoPassword) {
      const isMatch = await comparePassword(result.data.currentPassword, account.password);
      if (!isMatch) {
        return renderError({ currentPassword: "Mật khẩu hiện tại không chính xác" });
      }
    } else {
      account.authProvider = "local"; // Giữ nguyên googleId để đăng nhập Google song song
    }

    account.password = await hashPassword(result.data.newPassword);
    account.tokenVersion = (account.tokenVersion || 0) + 1;
    await account.save();

    setAuthCookie(res, signUserToken(account, role));
    req.flash("success", isGoogleNoPassword ? setPasswordSuccessMsg : "Đổi mật khẩu thành công!");
    return res.redirect(profileRedirect);
  };

  return { renderChangePassword, postChangePassword };
}

/**
 * Chuẩn hóa xử lý lỗi Google OAuth callback (ẩn err.message trên production).
 */
function handleGoogleOAuthError(req, res, err, { loginPath, logLabel }) {
  logger.error({ err }, logLabel);
  const errMsg =
    env.NODE_ENV === "production"
      ? "Đăng nhập Google thất bại. Vui lòng thử lại."
      : "Đăng nhập Google thất bại: " + err.message;
  req.flash("error", errMsg);
  return res.redirect(loginPath);
}

module.exports = {
  completeAuthSession,
  handleExistingUnverifiedSignup,
  createVerifyRegistrationHandlers,
  createResendRegistrationOtpHandler,
  createChangePasswordHandlers,
  handleGoogleOAuthError,
};
