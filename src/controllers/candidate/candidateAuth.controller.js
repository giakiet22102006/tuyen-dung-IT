// src/controllers/candidate/candidateAuth.controller.js
const { z } = require("zod");
const { Candidate, Otp } = require("../../models");
const { CANDIDATE_STATUS } = require("../../config/constants");
const { hashPassword, comparePassword, signUserToken } = require("../../services/auth.service");
const { sendRegistrationOtpEmail } = require("../../services/mail.service");
const { verifyOtp } = require("../../services/otp.service");
const {
  issueAndDeliverOtp,
  revokeTokenVersion,
  sendSecurityLoginNotification,
} = require("../../services/authAccount.service");
const {
  candidateSignupSchema,
  loginSchema,
  changePasswordSchema,
} = require("../../validators/auth.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const {
  DUMMY_BCRYPT_HASH,
  UNIFORM_RESEND_OTP_MSG,
  getCookieBaseOptions,
  normalizeEmail,
  isValidSixDigitOtp,
  isGoogleNoPasswordUser,
  getSafeNext,
  buildVerifyRegistrationUrl,
  setAuthCookie,
  clearAuthCookie,
  handleSessionConflictCookie,
  formatOtpVerifyError,
  generateRandomOAuthPassword,
  startGoogleOAuthRedirect,
  verifyAndFetchGoogleProfile,
} = require("../../utils/authFlowHelpers");

const SIGNUP_NEXT_COOKIE = "itj_signup_next";
const CANDIDATE_OAUTH_CONFIG = {
  role: "candidate",
  loginPath: "/candidate/login",
  defaultNext: "/",
};

const setInitialPasswordSchema = z
  .object({
    newPassword: z
      .string({ error: () => "Mật khẩu không được để trống" })
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
      .max(72, "Mật khẩu tối đa 72 ký tự")
      .regex(/[A-Za-z]/, "Mật khẩu phải chứa ít nhất một chữ cái")
      .regex(/[0-9]/, "Mật khẩu phải chứa ít nhất một chữ số"),
    confirmPassword: z
      .string({ error: () => "Xác nhận mật khẩu không được để trống" })
      .min(1, "Vui lòng xác nhận mật khẩu mới"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  });

function setSignupNextCookie(res, nextUrl) {
  if (!nextUrl) return;
  res.cookie(SIGNUP_NEXT_COOKIE, nextUrl, {
    ...getCookieBaseOptions(),
    maxAge: 15 * 60 * 1000,
  });
}

function clearSignupNextCookie(res) {
  res.clearCookie(SIGNUP_NEXT_COOKIE, getCookieBaseOptions());
}

const renderSignup = (req, res) => {
  res.render("pages/candidate-signup", {
    title: "Đăng ký (Ứng viên)",
    next: getSafeNext(req.query.next),
    errors: {},
    old: {},
  });
};

async function handleExistingCandidateSignup(req, res, existing, cleanEmail, nextUrl, renderSignupError) {
  if (existing.deletedAt) {
    return renderSignupError({
      email: "Tài khoản gắn với email này đã bị xóa hoặc vô hiệu hóa. Vui lòng dùng email khác hoặc liên hệ quản trị viên.",
    });
  }

  if (existing.isEmailVerified !== false) {
    return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
  }

  // Tài khoản chưa xác thực email: KHÔNG âm thầm ghi đè mật khẩu/họ tên trước khi xác minh quyền sở hữu OTP
  const verifyUrl = buildVerifyRegistrationUrl("candidate", cleanEmail, nextUrl);
  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: "candidate",
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, "candidate"),
    logContext: "Lỗi gửi email đăng ký",
  });

  if (otpResult.throttled) {
    setSignupNextCookie(res, nextUrl);
    req.flash(
      "error",
      `Mã OTP đã được gửi gần đây. Vui lòng kiểm tra hòm thư hoặc đợi ${otpResult.retryAfterSec} giây để gửi lại.`
    );
    return res.redirect(verifyUrl);
  }

  if (!otpResult.ok) {
    return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
  }

  setSignupNextCookie(res, nextUrl);
  req.flash("success", "Email này đang chờ xác thực. Chúng tôi đã gửi lại mã OTP mới tới hòm thư của bạn!");
  return res.redirect(verifyUrl);
}

const postSignup = async (req, res) => {
  const nextUrl = getSafeNext(req.body.next, req.query.next);
  const renderSignupError = (errors, status = 400) =>
    res.status(status).render("pages/candidate-signup", {
      title: "Đăng ký (Ứng viên)",
      next: nextUrl,
      errors,
      old: req.body,
    });

  const result = parseWithSchema(candidateSignupSchema, req.body);
  if (!result.success) {
    return renderSignupError(result.errors);
  }

  const { fullName, email, password } = result.data;
  const cleanEmail = normalizeEmail(email);
  // Tra cứu bao gồm cả tài khoản đã xóa mềm để xử lý rõ ràng thay vì để văng lỗi E11000
  const existing = await Candidate.findOne({ email: cleanEmail });
  if (existing) {
    return handleExistingCandidateSignup(req, res, existing, cleanEmail, nextUrl, renderSignupError);
  }

  const hashedPassword = await hashPassword(password);
  const createdCandidate = await Candidate.create({
    fullName,
    email: cleanEmail,
    password: hashedPassword,
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: false, // Bắt buộc phải xác thực email
  });

  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: "candidate",
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, "candidate"),
    rollbackModel: Candidate,
    rollbackDocId: createdCandidate._id,
    logContext: "Lỗi gửi email đăng ký",
  });

  if (!otpResult.ok) {
    return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
  }

  setSignupNextCookie(res, nextUrl);
  req.flash("success", "Đăng ký thành công! Vui lòng nhập mã xác thực OTP gửi về Gmail để kích hoạt tài khoản.");
  res.redirect(buildVerifyRegistrationUrl("candidate", cleanEmail, nextUrl));
};

const renderVerifyRegistration = (req, res) => {
  const email = normalizeEmail(req.query.email);
  const nextUrl = getSafeNext(req.query.next, req.cookies?.[SIGNUP_NEXT_COOKIE]);
  if (!email) {
    return res.redirect(nextUrl ? `/candidate/signup?next=${encodeURIComponent(nextUrl)}` : "/candidate/signup");
  }
  if (req.query.next && nextUrl) {
    setSignupNextCookie(res, nextUrl);
  }
  res.render("pages/verify-registration", {
    title: "Xác thực Email đăng ký (Ứng viên)",
    userRole: "candidate",
    email,
    next: nextUrl,
    errors: {},
  });
};

const postVerifyRegistration = async (req, res) => {
  const cleanEmail = normalizeEmail(req.body.email);
  const cleanOtp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";
  const nextUrl = getSafeNext(req.body.next, req.query.next, req.cookies?.[SIGNUP_NEXT_COOKIE]);

  const renderVerifyError = (otpError) =>
    res.status(400).render("pages/verify-registration", {
      title: "Xác thực Email đăng ký (Ứng viên)",
      userRole: "candidate",
      email: cleanEmail,
      next: nextUrl,
      errors: { otp: otpError },
    });

  if (!isValidSixDigitOtp(cleanOtp)) {
    return renderVerifyError("Mã OTP phải gồm đúng 6 chữ số.");
  }

  const verifyResult = await verifyOtp({
    email: cleanEmail,
    otp: cleanOtp,
    userType: "candidate",
    type: "register",
  });
  if (!verifyResult.ok) {
    return renderVerifyError(formatOtpVerifyError(verifyResult));
  }

  const candidate = await Candidate.findOne({ email: cleanEmail, deletedAt: null });
  if (!candidate) {
    req.flash("error", "Không tìm thấy thông tin tài khoản.");
    return res.redirect("/candidate/signup");
  }

  if (candidate.status === CANDIDATE_STATUS.BANNED) {
    const reasonMsg = candidate.banReason ? ` Lí do: ${candidate.banReason}` : "";
    req.flash("error", `Tài khoản của bạn đã bị khóa.${reasonMsg}`);
    return res.redirect("/candidate/login");
  }

  candidate.isEmailVerified = true;
  candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;
  await candidate.save();

  clearSignupNextCookie(res);
  setAuthCookie(res, signUserToken(candidate, "candidate"));

  req.flash("success", "Xác thực email thành công! Chào mừng bạn gia nhập VN.ITJobs.");
  res.redirect(nextUrl || "/");
};

const postResendRegistrationOtp = async (req, res) => {
  const cleanEmail = normalizeEmail(req.body.email);
  const nextUrl = getSafeNext(req.body.next, req.query.next, req.cookies?.[SIGNUP_NEXT_COOKIE]);
  const verifyUrl = buildVerifyRegistrationUrl("candidate", cleanEmail, nextUrl);

  const candidate = await Candidate.findOne({ email: cleanEmail, deletedAt: null });
  if (!candidate || candidate.isEmailVerified || candidate.status === CANDIDATE_STATUS.BANNED) {
    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  }

  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: "candidate",
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, "candidate"),
    logContext: "Lỗi gửi lại mã OTP",
  });

  if (!otpResult.ok) {
    req.flash("error", "Không thể gửi lại email xác thực OTP lúc này. Vui lòng thử lại sau.");
    return res.redirect(verifyUrl);
  }

  req.flash("success", UNIFORM_RESEND_OTP_MSG);
  res.redirect(verifyUrl);
};

const renderLogin = (req, res) => {
  handleSessionConflictCookie(req, res);

  res.render("pages/candidate-login", {
    title: "Đăng nhập (Ứng viên)",
    next: getSafeNext(req.query.next),
    errors: {},
    old: {},
  });
};

const postLogin = async (req, res) => {
  const nextUrl = getSafeNext(req.body.next);
  const renderLoginError = (errors, status = 400, extra = {}) =>
    res.status(status).render("pages/candidate-login", {
      title: "Đăng nhập (Ứng viên)",
      errors,
      old: req.body,
      next: nextUrl,
      ...extra,
    });

  const result = parseWithSchema(loginSchema, req.body);
  if (!result.success) {
    return renderLoginError({ general: "Email hoặc mật khẩu không đúng" });
  }

  const { email, password } = result.data;
  const cleanEmail = normalizeEmail(email);
  const candidate = await Candidate.findOne({ email: cleanEmail, deletedAt: null }).select("+password");
  const isMatch = await comparePassword(password, candidate?.password || DUMMY_BCRYPT_HASH);

  if (!candidate || !isMatch) {
    return renderLoginError({ general: "Email hoặc mật khẩu không đúng" });
  }

  if (candidate.status === CANDIDATE_STATUS.BANNED) {
    const reasonMsg = candidate.banReason ? ` Lí do: ${candidate.banReason}` : "";
    return renderLoginError({ general: `Tài khoản của bạn đã bị khóa.${reasonMsg}` }, 403);
  }

  if (candidate.isEmailVerified === false) {
    return renderLoginError(
      { general: "Tài khoản của bạn chưa xác thực email. Vui lòng xác thực trước khi đăng nhập." },
      403,
      { unverifiedEmail: cleanEmail }
    );
  }

  // Tăng tokenVersion để hủy phiên trên các thiết bị cũ (Single Active Session)
  candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;
  candidate.lastLoginAt = new Date();
  await candidate.save();

  setAuthCookie(res, signUserToken(candidate, "candidate"));
  sendSecurityLoginNotification(req, {
    toEmail: candidate.email,
    fullName: candidate.fullName,
    userType: "candidate",
    loginTime: candidate.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật ứng viên",
  });

  req.flash("success", "Đăng nhập thành công!");
  res.redirect(nextUrl || "/");
};

const postLogout = async (req, res) => {
  if (req.user && req.user._id && req.role === "candidate") {
    // Hủy hiệu lực JWT phía server ngay lập tức
    await revokeTokenVersion(
      Candidate,
      { _id: req.user._id },
      { $inc: { tokenVersion: 1 } },
      { role: "candidate", candidateId: req.user._id }
    );
  }
  clearAuthCookie(res);
  req.flash("success", "Đăng xuất thành công!");
  res.redirect("/");
};

const renderChangePassword = (req, res) => {
  const isGoogleNoPassword = isGoogleNoPasswordUser(req.user);
  res.render("pages/change-password", {
    title: isGoogleNoPassword ? "Thiết lập mật khẩu (Ứng viên)" : "Đổi mật khẩu (Ứng viên)",
    userRole: "candidate",
    isGoogleNoPassword,
    errors: {},
    old: {},
  });
};

const postChangePassword = async (req, res) => {
  const candidate = await Candidate.findById(req.user._id).select("+password");
  if (!candidate) {
    return res.redirect("/candidate/login");
  }

  const isGoogleNoPassword = Boolean(candidate.authProvider === "google" && !req.user.currentMember);
  const pageTitle = isGoogleNoPassword ? "Thiết lập mật khẩu (Ứng viên)" : "Đổi mật khẩu (Ứng viên)";
  const renderChangeError = (errors) =>
    res.status(400).render("pages/change-password", {
      title: pageTitle,
      userRole: "candidate",
      isGoogleNoPassword,
      errors,
      old: req.body,
    });

  if (isGoogleNoPassword) {
    const result = parseWithSchema(setInitialPasswordSchema, req.body);
    if (!result.success) return renderChangeError(result.errors);

    candidate.password = await hashPassword(result.data.newPassword);
    candidate.authProvider = "local"; // Giữ nguyên googleId để tiếp tục đăng nhập được cả 2 cách
    candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;
    await candidate.save();

    setAuthCookie(res, signUserToken(candidate, "candidate"));
    req.flash("success", "Thiết lập mật khẩu thành công! Từ giờ bạn có thể đăng nhập bằng cả Email và Google.");
    return res.redirect("/candidate/profile");
  }

  const result = parseWithSchema(changePasswordSchema, req.body);
  if (!result.success) return renderChangeError(result.errors);

  const isMatch = await comparePassword(result.data.currentPassword, candidate.password);
  if (!isMatch) {
    return renderChangeError({ currentPassword: "Mật khẩu hiện tại không chính xác" });
  }

  candidate.password = await hashPassword(result.data.newPassword);
  candidate.tokenVersion = (candidate.tokenVersion || 0) + 1; // Hủy mọi phiên cũ
  await candidate.save();

  setAuthCookie(res, signUserToken(candidate, "candidate"));
  req.flash("success", "Đổi mật khẩu thành công!");
  res.redirect("/candidate/profile");
};

const redirectToGoogle = (req, res) => {
  startGoogleOAuthRedirect(req, res, CANDIDATE_OAUTH_CONFIG);
};

async function syncExistingGoogleCandidate(candidate, profile, cleanEmail) {
  if (candidate.deletedAt) {
    return {
      error: "Tài khoản gắn với email này đã bị xóa hoặc vô hiệu hóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.",
    };
  }
  if (candidate.googleId && candidate.googleId !== profile.sub) {
    return { error: "Email này đã được liên kết với một tài khoản Google khác." };
  }
  if (candidate.status === CANDIDATE_STATUS.BANNED) {
    const reasonMsg = candidate.banReason ? ` Lí do: ${candidate.banReason}` : "";
    return { error: `Tài khoản của bạn đã bị khóa.${reasonMsg}` };
  }

  if (!candidate.googleId) {
    candidate.googleId = profile.sub;
  }
  const wasUnverified = candidate.isEmailVerified === false;
  candidate.isEmailVerified = true;
  if (wasUnverified) {
    // Chống Pre-Account Takeover: vô hiệu hóa mật khẩu/họ tên do kẻ tấn công tạo trước khi chủ email xác thực qua Google
    candidate.password = await hashPassword(generateRandomOAuthPassword());
    candidate.authProvider = "google";
    candidate.fullName = profile.name || cleanEmail.split("@")[0];
    await Otp.deleteMany({ email: cleanEmail, userType: "candidate", type: "register" });
  }
  if (!candidate.avatar || !candidate.avatar.url) {
    candidate.avatar = { url: profile.picture || "", key: "" };
  }
  candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;
  candidate.lastLoginAt = new Date();
  await candidate.save();
  return { candidate };
}

const handleGoogleCallback = async (req, res) => {
  try {
    const oauthResult = await verifyAndFetchGoogleProfile(req, res, CANDIDATE_OAUTH_CONFIG);
    if (!oauthResult.ok) return;

    const { profile, cleanEmail, nextUrl } = oauthResult;
    // Tìm ứng viên theo googleId trước, sau đó theo email (BAO GỒM cả bản ghi xóa mềm để chặn E11000)
    let candidate = (await Candidate.findOne({ googleId: profile.sub })) || (await Candidate.findOne({ email: cleanEmail }));

    if (candidate) {
      const synced = await syncExistingGoogleCandidate(candidate, profile, cleanEmail);
      if (synced.error) {
        req.flash("error", synced.error);
        return res.redirect("/candidate/login");
      }
      candidate = synced.candidate;
    } else {
      const hashedPassword = await hashPassword(generateRandomOAuthPassword());
      candidate = await Candidate.create({
        fullName: profile.name || cleanEmail.split("@")[0],
        email: cleanEmail,
        password: hashedPassword,
        googleId: profile.sub,
        authProvider: "google",
        avatar: { url: profile.picture || "", key: "" },
        isEmailVerified: true,
        status: CANDIDATE_STATUS.ACTIVE,
        lastLoginAt: new Date(),
      });
    }

    setAuthCookie(res, signUserToken(candidate, "candidate"));
    sendSecurityLoginNotification(req, {
      toEmail: candidate.email,
      fullName: candidate.fullName,
      userType: "candidate",
      loginTime: candidate.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Google candidate",
    });

    req.flash("success", "Đăng nhập tài khoản Google thành công!");
    res.redirect(nextUrl);
  } catch (err) {
    logger.error({ err }, "Lỗi Google Auth Candidate Callback");
    const errMsg =
      env.NODE_ENV === "production"
        ? "Đăng nhập Google thất bại. Vui lòng thử lại."
        : "Đăng nhập Google thất bại: " + err.message;
    req.flash("error", errMsg);
    res.redirect("/candidate/login");
  }
};

module.exports = {
  renderSignup,
  postSignup,
  renderVerifyRegistration,
  postVerifyRegistration,
  postResendRegistrationOtp,
  renderLogin,
  postLogin,
  postLogout,
  renderChangePassword,
  postChangePassword,
  redirectToGoogle,
  handleGoogleCallback,
};
