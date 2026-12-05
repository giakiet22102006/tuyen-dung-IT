// src/controllers/employer/employerAuth.controller.js
const { Employer, Otp } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const {
  hashPassword,
  comparePassword,
  signUserToken,
} = require("../../services/auth.service");
const { sendRegistrationOtpEmail, sendSecurityAlertEmail } = require("../../services/mail.service");
const { issueOtp, verifyOtp } = require("../../services/otp.service");
const {
  employerSignupSchema,
  loginSchema,
  changePasswordSchema,
} = require("../../validators/auth.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const slugify = require("../../utils/slugify");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const isSafeRedirect = require("../../utils/sanitizeRedirect");
const {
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

const EMPLOYER_OAUTH_CONFIG = {
  role: "employer",
  loginPath: "/employer/login",
  defaultNext: "/employer/company-profile",
};

// Hash bcrypt cost-12 giả dùng khi tài khoản không tồn tại để đồng nhất thời gian phản hồi (chống timing enumeration)
const DUMMY_BCRYPT_HASH = "$2b$12$pWPdQdb5ft4tUYLONWPzi.NUgF9ovEvU2PvfC82OP0cVcYyks5DMi";

/**
 * Tài khoản Chủ công ty tạo qua Google chưa từng tự đặt mật khẩu (mật khẩu ngẫu nhiên 64 ký tự)
 */
function isGoogleNoPasswordUser(user) {
  return Boolean(user && user.authProvider === "google" && !user.currentMember);
}

function buildEmployerVerifyUrl(cleanEmail, nextUrl) {
  return `/employer/verify-registration?email=${encodeURIComponent(cleanEmail)}${nextUrl ? `&next=${encodeURIComponent(nextUrl)}` : ""}`;
}

function signTeamMemberToken(employer, member) {
  return signUserToken(employer, "employer", {
    memberId: member._id.toString(),
    memberName: member.fullName,
    memberEmail: member.email,
    memberRole: member.role,
    tv: member.tokenVersion || 0,
  });
}

function notifyEmployerSecurityLogin(req, { toEmail, fullName, loginTime, logContext }) {
  const { ip, userAgent } = buildClientRequestMeta(req);
  sendSecurityAlertEmail({
    toEmail,
    fullName,
    userType: "employer",
    ip,
    userAgent,
    loginTime,
  }).catch((err) => logger.error({ err }, logContext));
}

const renderSignup = (req, res) => {
  res.render("pages/employer-signup", {
    title: "Đăng ký (Nhà tuyển dụng)",
    errors: {},
    old: {},
    next: getSafeNext(req.query.next),
  });
};

const postSignup = async (req, res) => {
  const nextUrl = getSafeNext(req.body.next, req.query.next);
  const renderSignupError = (errors, status = 400) =>
    res.status(status).render("pages/employer-signup", {
      title: "Đăng ký (Nhà tuyển dụng)",
      errors,
      old: req.body,
      next: nextUrl,
    });

  const result = parseWithSchema(employerSignupSchema, req.body);
  if (!result.success) {
    return renderSignupError(result.errors);
  }

  const { companyName, email, password } = result.data;
  const cleanEmail = email.toLowerCase().trim();
  const verifyUrl = buildEmployerVerifyUrl(cleanEmail, nextUrl);

  const existingTeamConflict = await Employer.exists({ "teamMembers.email": cleanEmail });
  if (existingTeamConflict) {
    return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
  }
  const existing = await Employer.findOne({ email: cleanEmail });

  if (existing) {
    if (existing.deletedAt) {
      return renderSignupError({
        email: "Email này thuộc một tài khoản công ty đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ khôi phục.",
      });
    }
    if (existing.isEmailVerified !== false) {
      return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
    }

    // Tài khoản chưa xác thực email: KHÔNG âm thầm ghi đè companyName/password trước khi xác minh quyền sở hữu OTP
    const { otpCode, record: createdOtp, throttled, retryAfterSec } = await issueOtp({
      email: cleanEmail,
      userType: "employer",
      type: "register",
    });

    if (throttled) {
      req.flash(
        "error",
        `Mã OTP đã được gửi gần đây. Vui lòng kiểm tra hòm thư hoặc đợi ${retryAfterSec} giây để gửi lại.`
      );
      return res.redirect(verifyUrl);
    }

    try {
      await sendRegistrationOtpEmail(cleanEmail, otpCode, "employer");
    } catch (err) {
      logger.error({ err }, "Lỗi gửi email đăng ký NTD");
      await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
      return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
    }

    req.flash("success", "Email này đang chờ xác thực. Chúng tôi đã gửi lại mã OTP mới tới hòm thư của bạn!");
    return res.redirect(verifyUrl);
  }

  const hashedPassword = await hashPassword(password);
  const status = env.EMPLOYER_REQUIRE_APPROVAL ? EMPLOYER_STATUS.PENDING : EMPLOYER_STATUS.ACTIVE;
  const slug = slugify(companyName, true);

  const createdEmployer = await Employer.create({
    companyName,
    slug,
    email: cleanEmail,
    password: hashedPassword,
    status,
    isEmailVerified: false, // Bắt buộc phải xác thực email
    approvedAt: status === EMPLOYER_STATUS.ACTIVE ? new Date() : null,
  });

  const { otpCode, record: createdOtp, throttled } = await issueOtp({
    email: cleanEmail,
    userType: "employer",
    type: "register",
  });

  if (!throttled) {
    try {
      await sendRegistrationOtpEmail(cleanEmail, otpCode, "employer");
    } catch (err) {
      logger.error({ err }, "Lỗi gửi email đăng ký NTD");
      await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
      await Employer.deleteOne({ _id: createdEmployer._id }).catch(() => {});
      return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
    }
  }

  req.flash("success", "Đăng ký thành công! Vui lòng nhập mã xác thực OTP gửi về Gmail để kích hoạt tài khoản công ty.");
  res.redirect(verifyUrl);
};

// Giao diện nhập mã OTP kích hoạt tài khoản nhà tuyển dụng
const renderVerifyRegistration = (req, res) => {
  const email = (typeof req.query.email === "string" ? req.query.email : "").toLowerCase().trim();
  if (!email) {
    return res.redirect("/employer/signup");
  }
  res.render("pages/verify-registration", {
    title: "Xác thực Email đăng ký (Nhà tuyển dụng)",
    userRole: "employer",
    email,
    next: getSafeNext(req.query.next),
    errors: {},
  });
};

// Xử lý xác thực mã OTP kích hoạt nhà tuyển dụng
const postVerifyRegistration = async (req, res) => {
  const { email, otp } = req.body;
  const cleanEmail = (typeof email === "string" ? email : "").toLowerCase().trim();
  const cleanOtp = (typeof otp === "string" ? otp : "").trim();

  if (!cleanOtp || cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).render("pages/verify-registration", {
      title: "Xác thực Email đăng ký (Nhà tuyển dụng)",
      userRole: "employer",
      email: cleanEmail,
      errors: { otp: "Mã OTP phải gồm đúng 6 chữ số." },
    });
  }

  const verifyResult = await verifyOtp({
    email: cleanEmail,
    otp: cleanOtp,
    userType: "employer",
    type: "register",
  });

  if (!verifyResult.ok) {
    return res.status(400).render("pages/verify-registration", {
      title: "Xác thực Email đăng ký (Nhà tuyển dụng)",
      userRole: "employer",
      email: cleanEmail,
      errors: { otp: formatOtpVerifyError(verifyResult) },
    });
  }

  // Khớp OTP -> Kích hoạt email công ty
  const employer = await Employer.findOne({ email: cleanEmail, deletedAt: null });
  if (!employer) {
    req.flash("error", "Không tìm thấy thông tin tài khoản công ty.");
    return res.redirect("/employer/signup");
  }

  if (employer.status === EMPLOYER_STATUS.BANNED) {
    const reasonMsg = employer.banReason ? ` Lí do: ${employer.banReason}` : "";
    req.flash("error", `Tài khoản công ty của bạn đã bị khóa.${reasonMsg}`);
    return res.redirect("/employer/login");
  }

  employer.isEmailVerified = true;
  employer.tokenVersion = (employer.tokenVersion || 0) + 1;
  await employer.save();

  setAuthCookie(res, signUserToken(employer, "employer"));

  req.flash("success", "Xác thực email thành công! Tài khoản công ty đã được kích hoạt.");
  res.redirect(getSafeNext(req.body.next, req.query.next) || "/employer/company-profile");
};

// Gửi lại mã OTP đăng ký nhà tuyển dụng
const UNIFORM_RESEND_OTP_MSG =
  "Nếu email này đang chờ xác thực, mã OTP mới đã được gửi tới hòm thư của bạn.";

const postResendRegistrationOtp = async (req, res) => {
  const { email } = req.body;
  const cleanEmail = (typeof email === "string" ? email : "").toLowerCase().trim();
  const resendNext = getSafeNext(req.body.next, req.query.next);
  const verifyUrl = buildEmployerVerifyUrl(cleanEmail, resendNext);

  const employer = await Employer.findOne({ email: cleanEmail, deletedAt: null });
  if (!employer || employer.isEmailVerified || employer.status === EMPLOYER_STATUS.BANNED) {
    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  }

  const { otpCode, record: createdOtp, throttled } = await issueOtp({
    email: cleanEmail,
    userType: "employer",
    type: "register",
  });

  if (throttled) {
    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  }

  try {
    await sendRegistrationOtpEmail(cleanEmail, otpCode, "employer");
  } catch (err) {
    logger.error({ err }, "Lỗi gửi lại mã OTP NTD");
    await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
    req.flash("error", "Không thể gửi lại email xác thực OTP lúc này. Vui lòng thử lại sau.");
    return res.redirect(verifyUrl);
  }

  req.flash("success", UNIFORM_RESEND_OTP_MSG);
  res.redirect(verifyUrl);
};

const renderLogin = (req, res) => {
  handleSessionConflictCookie(req, res);

  res.render("pages/employer-login", {
    title: "Đăng nhập (Nhà tuyển dụng)",
    next: getSafeNext(req.query.next),
    errors: {},
    old: {},
  });
};

const postLogin = async (req, res) => {
  const safeNext = getSafeNext(req.body.next);
  const renderLoginError = (errors, status = 400, extra = {}) =>
    res.status(status).render("pages/employer-login", {
      title: "Đăng nhập (Nhà tuyển dụng)",
      errors,
      old: req.body,
      next: safeNext,
      ...extra,
    });

  const result = parseWithSchema(loginSchema, req.body);
  if (!result.success) {
    return renderLoginError({ general: "Email hoặc mật khẩu không đúng" });
  }

  const { email, password } = result.data;
  const cleanEmail = email.toLowerCase().trim();
  let employer = await Employer.findOne({ email: cleanEmail, deletedAt: null }).select("+password");
  let loggedInMember = null;

  if (!employer) {
    // Tìm kiếm trong danh sách Chuyên viên tuyển dụng (Team members) — cần select rõ +teamMembers.password
    employer = await Employer.findOne({
      "teamMembers.email": cleanEmail,
      deletedAt: null,
    }).select("+teamMembers.password");

    if (employer) {
      loggedInMember = (employer.teamMembers || []).find((m) => m.email === cleanEmail);
    }
  }

  const targetHash = loggedInMember ? loggedInMember.password : employer?.password;
  const isMatch = await comparePassword(password, targetHash || DUMMY_BCRYPT_HASH);

  if (!employer || !isMatch) {
    return renderLoginError({ general: "Email hoặc mật khẩu không đúng" });
  }

  if (employer.status === EMPLOYER_STATUS.BANNED) {
    const reasonMsg = employer.banReason ? ` Lí do: ${employer.banReason}` : "";
    return renderLoginError({ general: `Tài khoản của bạn đã bị khóa.${reasonMsg}` }, 403);
  }

  if (employer.isEmailVerified === false) {
    return renderLoginError(
      { general: "Tài khoản công ty chưa xác thực email. Vui lòng xác thực trước khi đăng nhập." },
      403,
      { unverifiedEmail: employer.email }
    );
  }

  const redirectUrl = isSafeRedirect(req.body.next) ? req.body.next : "/employer/company-profile";

  if (loggedInMember) {
    loggedInMember.tokenVersion = (loggedInMember.tokenVersion || 0) + 1;
    loggedInMember.lastLoginAt = new Date();
    await employer.save();

    setAuthCookie(res, signTeamMemberToken(employer, loggedInMember));
    notifyEmployerSecurityLogin(req, {
      toEmail: loggedInMember.email,
      fullName: loggedInMember.fullName,
      loginTime: loggedInMember.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Chuyên viên",
    });

    req.flash("success", `Chào mừng chuyên viên ${loggedInMember.fullName} đăng nhập thành công!`);
    return res.redirect(redirectUrl);
  }

  // Tăng tokenVersion để hủy phiên trên các thiết bị cũ (Single Active Session)
  employer.tokenVersion = (employer.tokenVersion || 0) + 1;
  employer.lastLoginAt = new Date();
  await employer.save();

  setAuthCookie(res, signUserToken(employer, "employer"));
  notifyEmployerSecurityLogin(req, {
    toEmail: employer.email,
    fullName: employer.companyName,
    loginTime: employer.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật NTD",
  });

  req.flash("success", "Đăng nhập thành công!");
  res.redirect(redirectUrl);
};

const postLogout = async (req, res) => {
  if (req.user && req.user._id && req.role === "employer") {
    if (req.user.currentMember && req.user.currentMember._id) {
      await Employer.updateOne(
        { _id: req.user._id, "teamMembers._id": req.user.currentMember._id },
        { $inc: { "teamMembers.$.tokenVersion": 1 } }
      ).catch(() => {});
    } else {
      await Employer.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } }).catch(() => {});
    }
  }
  clearAuthCookie(res);
  req.flash("success", "Đăng xuất thành công!");
  res.redirect("/");
};

const renderChangePassword = (req, res) => {
  res.render("pages/change-password", {
    title: "Đổi mật khẩu (Nhà tuyển dụng)",
    userRole: "employer",
    isGoogleNoPassword: isGoogleNoPasswordUser(req.user),
    errors: {},
    old: {},
  });
};

const postChangePassword = async (req, res) => {
  // Chủ công ty đăng ký bằng Google chưa từng có mật khẩu thật → cho đặt mật khẩu lần đầu không cần mật khẩu hiện tại
  const isGoogleNoPassword = isGoogleNoPasswordUser(req.user);
  const payload = isGoogleNoPassword
    ? { ...req.body, currentPassword: "__google_initial_password__" }
    : req.body;
  const renderError = (errors) =>
    res.status(400).render("pages/change-password", {
      title: "Đổi mật khẩu (Nhà tuyển dụng)",
      userRole: "employer",
      isGoogleNoPassword,
      errors,
      old: req.body,
    });

  const result = parseWithSchema(changePasswordSchema, payload);
  if (!result.success) {
    return renderError(result.errors);
  }

  const { currentPassword, newPassword } = result.data;

  // Nếu đang đăng nhập bằng tài khoản Chuyên viên tuyển dụng (teamMember) -> chỉ đổi mật khẩu riêng của thành viên đó
  if (req.user.currentMember && req.user.currentMember._id) {
    const employer = await Employer.findById(req.user._id).select("+teamMembers.password");
    const member = employer && (employer.teamMembers || []).find(
      (m) => m._id.toString() === req.user.currentMember._id.toString()
    );
    if (!member) {
      req.flash("error", "Không tìm thấy thông tin thành viên.");
      return res.redirect("/employer/login");
    }

    const isMemberMatch = await comparePassword(currentPassword, member.password || "");
    if (!isMemberMatch) {
      return renderError({ currentPassword: "Mật khẩu hiện tại không chính xác" });
    }

    member.password = await hashPassword(newPassword);
    member.tokenVersion = (member.tokenVersion || 0) + 1;
    await employer.save();

    setAuthCookie(res, signTeamMemberToken(employer, member));

    req.flash("success", "Đổi mật khẩu thành công!");
    return res.redirect("/employer/company-profile");
  }

  const employer = await Employer.findById(req.user._id).select("+password");

  if (isGoogleNoPassword) {
    employer.password = await hashPassword(newPassword);
    employer.authProvider = "local"; // Đã có mật khẩu thật, vẫn giữ googleId để đăng nhập Google song song
    employer.tokenVersion = (employer.tokenVersion || 0) + 1;
    await employer.save();
    setAuthCookie(res, signUserToken(employer, "employer"));
    req.flash("success", "Đặt mật khẩu thành công! Từ giờ bạn có thể đăng nhập bằng Email + Mật khẩu hoặc Google.");
    return res.redirect("/employer/company-profile");
  }

  const isMatch = await comparePassword(currentPassword, employer.password);
  if (!isMatch) {
    return renderError({ currentPassword: "Mật khẩu hiện tại không chính xác" });
  }

  employer.password = await hashPassword(newPassword);
  employer.tokenVersion = (employer.tokenVersion || 0) + 1; // Hủy mọi phiên cũ
  await employer.save();

  setAuthCookie(res, signUserToken(employer, "employer"));

  req.flash("success", "Đổi mật khẩu thành công!");
  res.redirect("/employer/company-profile");
};

// Chuyển hướng sang Google OAuth Consent Screen cho Nhà tuyển dụng
const redirectToGoogle = (req, res) => {
  startGoogleOAuthRedirect(req, res, EMPLOYER_OAUTH_CONFIG);
};

async function handleTeamMemberGoogleLogin(req, res, teamEmployer, cleanEmail, nextUrl) {
  if (teamEmployer.status === EMPLOYER_STATUS.BANNED) {
    const reasonMsg = teamEmployer.banReason ? ` Lí do: ${teamEmployer.banReason}` : "";
    req.flash("error", `Tài khoản công ty của bạn đã bị khóa.${reasonMsg}`);
    return res.redirect("/employer/login");
  }
  if (teamEmployer.isEmailVerified === false) {
    req.flash("error", "Tài khoản công ty chưa xác thực email. Vui lòng xác thực trước khi đăng nhập.");
    return res.redirect("/employer/login");
  }
  const member = (teamEmployer.teamMembers || []).find((m) => m.email === cleanEmail);
  if (!member) {
    req.flash("error", "Không tìm thấy thông tin thành viên tuyển dụng.");
    return res.redirect("/employer/login");
  }
  member.tokenVersion = (member.tokenVersion || 0) + 1;
  member.lastLoginAt = new Date();
  await teamEmployer.save();

  setAuthCookie(res, signTeamMemberToken(teamEmployer, member));
  notifyEmployerSecurityLogin(req, {
    toEmail: member.email,
    fullName: member.fullName,
    loginTime: member.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật Google Chuyên viên",
  });

  req.flash("success", `Chào mừng chuyên viên ${member.fullName} đăng nhập bằng Google thành công!`);
  return res.redirect(nextUrl);
}

// Xử lý callback sau khi Nhà tuyển dụng đồng ý đăng nhập Google
const handleGoogleCallback = async (req, res) => {
  try {
    const oauthResult = await verifyAndFetchGoogleProfile(req, res, EMPLOYER_OAUTH_CONFIG);
    if (!oauthResult.ok) return;

    const { profile, cleanEmail, nextUrl } = oauthResult;

    // Tìm nhà tuyển dụng theo googleId trước, sau đó mới theo email (KỂ CẢ tài khoản đã xóa mềm)
    let employer = await Employer.findOne({ googleId: profile.sub });
    if (employer && employer.deletedAt) {
      req.flash(
        "error",
        "Tài khoản công ty gắn với tài khoản Google này đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ."
      );
      return res.redirect("/employer/login");
    }
    if (!employer) {
      const ownerByEmail = await Employer.findOne({ email: cleanEmail });
      if (ownerByEmail && ownerByEmail.deletedAt) {
        req.flash("error", "Tài khoản công ty gắn với email Google này đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.");
        return res.redirect("/employer/login");
      }
      if (ownerByEmail && ownerByEmail.googleId && ownerByEmail.googleId !== profile.sub) {
        req.flash("error", "Email công ty này đã được liên kết với một tài khoản Google khác.");
        return res.redirect("/employer/login");
      }
      employer = ownerByEmail;
    }

    // QA-B10: Email là Chuyên viên (teamMember) của một công ty → đăng nhập vào ĐÚNG công ty đó
    if (!employer) {
      const teamEmployer = await Employer.findOne({ "teamMembers.email": cleanEmail, deletedAt: null });
      if (teamEmployer) {
        return handleTeamMemberGoogleLogin(req, res, teamEmployer, cleanEmail, nextUrl);
      }
    }

    if (employer) {
      if (employer.status === EMPLOYER_STATUS.BANNED) {
        const reasonMsg = employer.banReason ? ` Lí do: ${employer.banReason}` : "";
        req.flash("error", `Tài khoản công ty của bạn đã bị khóa.${reasonMsg}`);
        return res.redirect("/employer/login");
      }

      if (!employer.googleId) {
        employer.googleId = profile.sub;
      }
      const wasUnverified = employer.isEmailVerified === false;
      employer.isEmailVerified = true;
      if (wasUnverified) {
        // Chống Pre-Account Takeover: vô hiệu hóa mật khẩu/tên công ty do kẻ tấn công tạo trước khi chủ email xác thực qua Google
        employer.password = await hashPassword(generateRandomOAuthPassword());
        employer.authProvider = "google";
        employer.companyName = profile.name
          ? `Công ty ${profile.name}`
          : `Công ty ${cleanEmail.split("@")[0]}`;
        await Otp.deleteMany({ email: cleanEmail, userType: "employer", type: "register" });
      }
      if (!employer.logo || !employer.logo.url) {
        employer.logo = { url: profile.picture || "", key: "" };
      }
      employer.tokenVersion = (employer.tokenVersion || 0) + 1;
      employer.lastLoginAt = new Date();
      await employer.save();
    } else {
      // Đăng ký mới tự động cho Nhà tuyển dụng đăng nhập lần đầu bằng Google
      const hashedPassword = await hashPassword(generateRandomOAuthPassword());
      const baseCompanyName = profile.name ? `Công ty ${profile.name}` : `Công ty ${cleanEmail.split("@")[0]}`;
      const slug = slugify(baseCompanyName, true);

      employer = await Employer.create({
        companyName: baseCompanyName,
        slug,
        email: cleanEmail,
        password: hashedPassword,
        googleId: profile.sub,
        authProvider: "google",
        logo: { url: profile.picture || "", key: "" },
        isEmailVerified: true,
        status: env.EMPLOYER_REQUIRE_APPROVAL ? EMPLOYER_STATUS.PENDING : EMPLOYER_STATUS.ACTIVE,
        city: "ha-noi",
        lastLoginAt: new Date(),
      });
    }

    setAuthCookie(res, signUserToken(employer, "employer"));
    notifyEmployerSecurityLogin(req, {
      toEmail: employer.email,
      fullName: employer.companyName,
      loginTime: employer.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Google NTD",
    });

    req.flash("success", "Đăng nhập tài khoản Nhà tuyển dụng bằng Google thành công!");
    res.redirect(nextUrl);
  } catch (err) {
    logger.error({ err }, "Lỗi Google Auth Employer Callback");
    const errMsg = env.NODE_ENV === "production" ? "Đăng nhập Google thất bại. Vui lòng thử lại." : "Đăng nhập Google thất bại: " + err.message;
    req.flash("error", errMsg);
    res.redirect("/employer/login");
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
