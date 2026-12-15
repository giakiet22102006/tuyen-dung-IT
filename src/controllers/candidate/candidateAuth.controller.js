// src/controllers/candidate/candidateAuth.controller.js
const { Candidate, Otp } = require("../../models");
const { CANDIDATE_STATUS } = require("../../config/constants");
const { hashPassword, comparePassword, signUserToken } = require("../../services/auth.service");
const { sendRegistrationOtpEmail } = require("../../services/mail.service");
const { issueAndDeliverOtp, revokeTokenVersion } = require("../../services/authAccount.service");
const { candidateSignupSchema, loginSchema } = require("../../validators/auth.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const {
  DUMMY_BCRYPT_HASH,
  getCookieBaseOptions,
  normalizeEmail,
  getSafeNext,
  buildVerifyRegistrationUrl,
  clearAuthCookie,
  handleSessionConflictCookie,
  generateRandomOAuthPassword,
  startGoogleOAuthRedirect,
  verifyAndFetchGoogleProfile,
} = require("../../utils/authFlowHelpers");
const {
  completeAuthSession,
  handleExistingUnverifiedSignup,
  createVerifyRegistrationHandlers,
  createResendRegistrationOtpHandler,
  createChangePasswordHandlers,
  handleGoogleOAuthError,
} = require("../shared/authFlow.helper");

const SIGNUP_NEXT_COOKIE = "itj_signup_next";
const CANDIDATE_OAUTH_CONFIG = {
  role: "candidate",
  loginPath: "/candidate/login",
  defaultNext: "/",
};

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
    return handleExistingUnverifiedSignup(req, res, existing, {
      role: "candidate",
      cleanEmail,
      verifyUrl: buildVerifyRegistrationUrl("candidate", cleanEmail, nextUrl),
      deletedErrorMsg:
        "Tài khoản gắn với email này đã bị xóa hoặc vô hiệu hóa. Vui lòng dùng email khác hoặc liên hệ quản trị viên.",
      logContext: "Lỗi gửi email đăng ký",
      onBeforeRedirect: () => setSignupNextCookie(res, nextUrl),
      renderSignupError,
    });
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
  return res.redirect(buildVerifyRegistrationUrl("candidate", cleanEmail, nextUrl));
};

const { renderVerifyRegistration, postVerifyRegistration } = createVerifyRegistrationHandlers({
  role: "candidate",
  Model: Candidate,
  bannedStatus: CANDIDATE_STATUS.BANNED,
  title: "Xác thực Email đăng ký (Ứng viên)",
  signupPath: "/candidate/signup",
  loginPath: "/candidate/login",
  defaultRedirect: "/",
  notFoundMsg: "Không tìm thấy thông tin tài khoản.",
  bannedMsgPrefix: "Tài khoản của bạn đã bị khóa.",
  successMsg: "Xác thực email thành công! Chào mừng bạn gia nhập VN.ITJobs.",
  getExtraNext: (req) => req.cookies?.[SIGNUP_NEXT_COOKIE],
  onRenderWithNext: setSignupNextCookie,
  onVerified: clearSignupNextCookie,
});

const postResendRegistrationOtp = createResendRegistrationOtpHandler({
  role: "candidate",
  Model: Candidate,
  bannedStatus: CANDIDATE_STATUS.BANNED,
  logContext: "Lỗi gửi lại mã OTP",
  getExtraNext: (req) => req.cookies?.[SIGNUP_NEXT_COOKIE],
});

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

  return completeAuthSession(req, res, {
    token: signUserToken(candidate, "candidate"),
    toEmail: candidate.email,
    fullName: candidate.fullName,
    userType: "candidate",
    loginTime: candidate.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật ứng viên",
    successMsg: "Đăng nhập thành công!",
    redirectUrl: nextUrl || "/",
  });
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

const { renderChangePassword, postChangePassword } = createChangePasswordHandlers({
  role: "candidate",
  Model: Candidate,
  getTitle: (isGoogleNoPassword) =>
    isGoogleNoPassword ? "Thiết lập mật khẩu (Ứng viên)" : "Đổi mật khẩu (Ứng viên)",
  profileRedirect: "/candidate/profile",
  loginRedirect: "/candidate/login",
  setPasswordSuccessMsg:
    "Thiết lập mật khẩu thành công! Từ giờ bạn có thể đăng nhập bằng cả Email và Google.",
});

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

    return completeAuthSession(req, res, {
      token: signUserToken(candidate, "candidate"),
      toEmail: candidate.email,
      fullName: candidate.fullName,
      userType: "candidate",
      loginTime: candidate.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Google candidate",
      successMsg: "Đăng nhập tài khoản Google thành công!",
      redirectUrl: nextUrl,
    });
  } catch (err) {
    return handleGoogleOAuthError(req, res, err, {
      loginPath: "/candidate/login",
      logLabel: "Lỗi Google Auth Candidate Callback",
    });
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
