// src/controllers/candidate/candidateAuth.controller.js
const { z } = require("zod");
const { Candidate, Otp } = require("../../models");
const { CANDIDATE_STATUS } = require("../../config/constants");
const {
  hashPassword,
  comparePassword,
  signUserToken,
} = require("../../services/auth.service");
const { sendRegistrationOtpEmail, sendSecurityAlertEmail } = require("../../services/mail.service");
const { issueOtp, verifyOtp } = require("../../services/otp.service");
const {
  candidateSignupSchema,
  loginSchema,
  changePasswordSchema,
} = require("../../validators/auth.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const {
  getCookieBaseOptions,
  getSafeNext,
  setAuthCookie,
  clearAuthCookie,
  handleSessionConflictCookie,
  formatOtpVerifyError,
  buildClientRequestMeta,
  generateRandomOAuthPassword,
  startGoogleOAuthRedirect,
  verifyAndFetchGoogleProfile,
} = require("../../utils/authFlowHelpers");

const SIGNUP_NEXT_COOKIE = "itj_signup_next";
// Hash bcrypt cost-12 giả dùng khi tài khoản không tồn tại để đồng nhất thời gian phản hồi (chống timing enumeration)
const DUMMY_BCRYPT_HASH = "$2b$12$pWPdQdb5ft4tUYLONWPzi.NUgF9ovEvU2PvfC82OP0cVcYyks5DMi";
const CANDIDATE_OAUTH_CONFIG = {
  role: "candidate",
  loginPath: "/candidate/login",
  defaultNext: "/",
};

const setInitialPasswordSchema = z
  .object({
    newPassword: z
      .string({
        error: (iss) =>
          iss.input === undefined
            ? "Mật khẩu không được để trống"
            : "Mật khẩu không được để trống",
      })
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
      .max(72, "Mật khẩu tối đa 72 ký tự")
      .regex(/[A-Za-z]/, "Mật khẩu phải chứa ít nhất một chữ cái")
      .regex(/[0-9]/, "Mật khẩu phải chứa ít nhất một chữ số"),
    confirmPassword: z
      .string({
        error: (iss) =>
          iss.input === undefined
            ? "Xác nhận mật khẩu không được để trống"
            : "Xác nhận mật khẩu không được để trống",
      })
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

function buildVerifyRegistrationUrl(email, nextUrl) {
  const qs = [`email=${encodeURIComponent(email)}`];
  if (nextUrl) {
    qs.push(`next=${encodeURIComponent(nextUrl)}`);
  }
  return `/candidate/verify-registration?${qs.join("&")}`;
}

function notifyCandidateSecurityLogin(req, candidate, logContext) {
  const { ip, userAgent } = buildClientRequestMeta(req);
  sendSecurityAlertEmail({
    toEmail: candidate.email,
    fullName: candidate.fullName,
    userType: "candidate",
    ip,
    userAgent,
    loginTime: candidate.lastLoginAt,
  }).catch((err) => logger.error({ err }, logContext));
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
  const cleanEmail = email.toLowerCase().trim();
  // Tra cứu bao gồm cả tài khoản đã xóa mềm để xử lý rõ ràng thay vì để văng lỗi E11000
  const existing = await Candidate.findOne({ email: cleanEmail });

  if (existing) {
    if (existing.deletedAt) {
      return renderSignupError({
        email: "Tài khoản gắn với email này đã bị xóa hoặc vô hiệu hóa. Vui lòng dùng email khác hoặc liên hệ quản trị viên.",
      });
    }

    if (existing.isEmailVerified !== false) {
      return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
    }

    // Tài khoản chưa xác thực email: KHÔNG âm thầm ghi đè mật khẩu/họ tên trước khi xác minh quyền sở hữu OTP
    const { otpCode, record: createdOtp, throttled, retryAfterSec } = await issueOtp({
      email: cleanEmail,
      userType: "candidate",
      type: "register",
    });

    if (throttled) {
      setSignupNextCookie(res, nextUrl);
      req.flash(
        "error",
        `Mã OTP đã được gửi gần đây. Vui lòng kiểm tra hòm thư hoặc đợi ${retryAfterSec} giây để gửi lại.`
      );
      return res.redirect(buildVerifyRegistrationUrl(cleanEmail, nextUrl));
    }

    try {
      await sendRegistrationOtpEmail(cleanEmail, otpCode, "candidate");
    } catch (err) {
      logger.error({ err }, "Lỗi gửi email đăng ký");
      await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
      return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
    }

    setSignupNextCookie(res, nextUrl);
    req.flash("success", "Email này đang chờ xác thực. Chúng tôi đã gửi lại mã OTP mới tới hòm thư của bạn!");
    return res.redirect(buildVerifyRegistrationUrl(cleanEmail, nextUrl));
  }

  const hashedPassword = await hashPassword(password);
  const createdCandidate = await Candidate.create({
    fullName,
    email: cleanEmail,
    password: hashedPassword,
    status: CANDIDATE_STATUS.ACTIVE,
    isEmailVerified: false, // Bắt buộc phải xác thực email
  });

  const { otpCode, record: createdOtp, throttled } = await issueOtp({
    email: cleanEmail,
    userType: "candidate",
    type: "register",
  });

  if (!throttled) {
    try {
      await sendRegistrationOtpEmail(cleanEmail, otpCode, "candidate");
    } catch (err) {
      logger.error({ err }, "Lỗi gửi email đăng ký");
      await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
      await Candidate.deleteOne({ _id: createdCandidate._id }).catch(() => {});
      return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
    }
  }

  setSignupNextCookie(res, nextUrl);
  req.flash("success", "Đăng ký thành công! Vui lòng nhập mã xác thực OTP gửi về Gmail để kích hoạt tài khoản.");
  res.redirect(buildVerifyRegistrationUrl(cleanEmail, nextUrl));
};

// Giao diện nhập mã OTP kích hoạt tài khoản
const renderVerifyRegistration = (req, res) => {
  const email = (typeof req.query.email === "string" ? req.query.email : "").toLowerCase().trim();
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

// Xử lý xác thực mã OTP kích hoạt
const postVerifyRegistration = async (req, res) => {
  const { email, otp } = req.body;
  const cleanEmail = (typeof email === "string" ? email : "").toLowerCase().trim();
  const cleanOtp = (typeof otp === "string" ? otp : "").trim();
  const nextUrl = getSafeNext(req.body.next, req.query.next, req.cookies?.[SIGNUP_NEXT_COOKIE]);

  if (!cleanOtp || cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).render("pages/verify-registration", {
      title: "Xác thực Email đăng ký (Ứng viên)",
      userRole: "candidate",
      email: cleanEmail,
      next: nextUrl,
      errors: { otp: "Mã OTP phải gồm đúng 6 chữ số." },
    });
  }

  const verifyResult = await verifyOtp({
    email: cleanEmail,
    otp: cleanOtp,
    userType: "candidate",
    type: "register",
  });

  if (!verifyResult.ok) {
    return res.status(400).render("pages/verify-registration", {
      title: "Xác thực Email đăng ký (Ứng viên)",
      userRole: "candidate",
      email: cleanEmail,
      next: nextUrl,
      errors: { otp: formatOtpVerifyError(verifyResult) },
    });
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

// Gửi lại mã OTP đăng ký
const UNIFORM_RESEND_OTP_MSG =
  "Nếu email này đang chờ xác thực, mã OTP mới đã được gửi tới hòm thư của bạn.";

const postResendRegistrationOtp = async (req, res) => {
  const { email } = req.body;
  const cleanEmail = (typeof email === "string" ? email : "").toLowerCase().trim();
  const nextUrl = getSafeNext(req.body.next, req.query.next, req.cookies?.[SIGNUP_NEXT_COOKIE]);
  const verifyUrl = buildVerifyRegistrationUrl(cleanEmail, nextUrl);

  const candidate = await Candidate.findOne({ email: cleanEmail, deletedAt: null });
  if (!candidate || candidate.isEmailVerified || candidate.status === CANDIDATE_STATUS.BANNED) {
    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  }

  const { otpCode, record: createdOtp, throttled } = await issueOtp({
    email: cleanEmail,
    userType: "candidate",
    type: "register",
  });

  if (throttled) {
    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  }

  try {
    await sendRegistrationOtpEmail(cleanEmail, otpCode, "candidate");
  } catch (err) {
    logger.error({ err }, "Lỗi gửi lại mã OTP");
    await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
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
  const cleanEmail = email.toLowerCase().trim();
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
  notifyCandidateSecurityLogin(req, candidate, "Lỗi gửi email cảnh báo bảo mật ứng viên");

  req.flash("success", "Đăng nhập thành công!");
  res.redirect(nextUrl || "/");
};

const postLogout = async (req, res) => {
  if (req.user && req.user._id && req.role === "candidate") {
    // Hủy hiệu lực JWT phía server ngay lập tức
    await Candidate.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } }).catch(() => {});
  }
  clearAuthCookie(res);
  req.flash("success", "Đăng xuất thành công!");
  res.redirect("/");
};

const renderChangePassword = (req, res) => {
  const isGoogleNoPassword = Boolean(req.user && req.user.authProvider === "google" && !req.user.currentMember);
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
    if (!result.success) {
      return renderChangeError(result.errors);
    }

    candidate.password = await hashPassword(result.data.newPassword);
    candidate.authProvider = "local"; // Giữ nguyên googleId để tiếp tục đăng nhập được cả 2 cách
    candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;
    await candidate.save();

    setAuthCookie(res, signUserToken(candidate, "candidate"));
    req.flash("success", "Thiết lập mật khẩu thành công! Từ giờ bạn có thể đăng nhập bằng cả Email và Google.");
    return res.redirect("/candidate/profile");
  }

  const result = parseWithSchema(changePasswordSchema, req.body);
  if (!result.success) {
    return renderChangeError(result.errors);
  }

  const { currentPassword, newPassword } = result.data;
  const isMatch = await comparePassword(currentPassword, candidate.password);
  if (!isMatch) {
    return renderChangeError({ currentPassword: "Mật khẩu hiện tại không chính xác" });
  }

  candidate.password = await hashPassword(newPassword);
  candidate.tokenVersion = (candidate.tokenVersion || 0) + 1; // Hủy mọi phiên cũ
  await candidate.save();

  setAuthCookie(res, signUserToken(candidate, "candidate"));
  req.flash("success", "Đổi mật khẩu thành công!");
  res.redirect("/candidate/profile");
};

// Chuyển hướng sang Google OAuth Consent Screen
const redirectToGoogle = (req, res) => {
  startGoogleOAuthRedirect(req, res, CANDIDATE_OAUTH_CONFIG);
};

// Xử lý callback sau khi người dùng đồng ý đăng nhập Google
const handleGoogleCallback = async (req, res) => {
  try {
    const oauthResult = await verifyAndFetchGoogleProfile(req, res, CANDIDATE_OAUTH_CONFIG);
    if (!oauthResult.ok) return;

    const { profile, cleanEmail, nextUrl } = oauthResult;

    // Tìm ứng viên theo googleId trước, sau đó theo email (BAO GỒM cả bản ghi xóa mềm để chặn E11000)
    let candidate = await Candidate.findOne({ googleId: profile.sub });
    if (!candidate) {
      candidate = await Candidate.findOne({ email: cleanEmail });
    }

    if (candidate && candidate.deletedAt) {
      req.flash(
        "error",
        "Tài khoản gắn với email này đã bị xóa hoặc vô hiệu hóa. Vui lòng liên hệ quản trị viên để được hỗ trợ."
      );
      return res.redirect("/candidate/login");
    }

    if (candidate) {
      // Không cho phép ghi đè googleId nếu tài khoản này đã gắn với một tài khoản Google khác
      if (candidate.googleId && candidate.googleId !== profile.sub) {
        req.flash("error", "Email này đã được liên kết với một tài khoản Google khác.");
        return res.redirect("/candidate/login");
      }

      if (candidate.status === CANDIDATE_STATUS.BANNED) {
        const reasonMsg = candidate.banReason ? ` Lí do: ${candidate.banReason}` : "";
        req.flash("error", `Tài khoản của bạn đã bị khóa.${reasonMsg}`);
        return res.redirect("/candidate/login");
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
    } else {
      // Đăng ký mới tự động cho Ứng viên đăng nhập lần đầu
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
    notifyCandidateSecurityLogin(req, candidate, "Lỗi gửi email cảnh báo bảo mật Google candidate");

    req.flash("success", "Đăng nhập tài khoản Google thành công!");
    res.redirect(nextUrl);
  } catch (err) {
    logger.error({ err }, "Lỗi Google Auth Candidate Callback");
    const errMsg = env.NODE_ENV === "production" ? "Đăng nhập Google thất bại. Vui lòng thử lại." : "Đăng nhập Google thất bại: " + err.message;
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
