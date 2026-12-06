// src/controllers/employer/employerAuth.controller.js
const { Employer, Otp } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const { hashPassword, comparePassword, signUserToken } = require("../../services/auth.service");
const { sendRegistrationOtpEmail } = require("../../services/mail.service");
const { verifyOtp } = require("../../services/otp.service");
const {
  issueAndDeliverOtp,
  parsePasswordChangePayload,
  revokeTokenVersion,
  sendSecurityLoginNotification,
} = require("../../services/authAccount.service");
const {
  employerSignupSchema,
  loginSchema,
} = require("../../validators/auth.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const slugify = require("../../utils/slugify");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const {
  DUMMY_BCRYPT_HASH,
  UNIFORM_RESEND_OTP_MSG,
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

const EMPLOYER_OAUTH_CONFIG = {
  role: "employer",
  loginPath: "/employer/login",
  defaultNext: "/employer/company-profile",
};

function signTeamMemberToken(employer, member) {
  return signUserToken(employer, "employer", {
    memberId: member._id.toString(),
    memberName: member.fullName,
    memberEmail: member.email,
    memberRole: member.role,
    tv: member.tokenVersion || 0,
  });
}

const renderSignup = (req, res) => {
  res.render("pages/employer-signup", {
    title: "Đăng ký (Nhà tuyển dụng)",
    errors: {},
    old: {},
    next: getSafeNext(req.query.next),
  });
};

async function handleExistingEmployerSignup(req, res, existing, cleanEmail, verifyUrl, renderSignupError) {
  if (existing.deletedAt) {
    return renderSignupError({
      email: "Email này thuộc một tài khoản công ty đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ khôi phục.",
    });
  }
  if (existing.isEmailVerified !== false) {
    return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
  }

  // Tài khoản chưa xác thực email: KHÔNG âm thầm ghi đè companyName/password trước khi xác minh quyền sở hữu OTP
  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: "employer",
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, "employer"),
    logContext: "Lỗi gửi email đăng ký NTD",
  });

  if (otpResult.throttled) {
    req.flash(
      "error",
      `Mã OTP đã được gửi gần đây. Vui lòng kiểm tra hòm thư hoặc đợi ${otpResult.retryAfterSec} giây để gửi lại.`
    );
    return res.redirect(verifyUrl);
  }

  if (!otpResult.ok) {
    return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
  }

  req.flash("success", "Email này đang chờ xác thực. Chúng tôi đã gửi lại mã OTP mới tới hòm thư của bạn!");
  return res.redirect(verifyUrl);
}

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
  const cleanEmail = normalizeEmail(email);
  const verifyUrl = buildVerifyRegistrationUrl("employer", cleanEmail, nextUrl);

  const existingTeamConflict = await Employer.exists({ "teamMembers.email": cleanEmail });
  if (existingTeamConflict) {
    return renderSignupError({ email: "Email này đã được sử dụng. Vui lòng chọn email khác hoặc Đăng nhập." });
  }

  const existing = await Employer.findOne({ email: cleanEmail });
  if (existing) {
    return handleExistingEmployerSignup(req, res, existing, cleanEmail, verifyUrl, renderSignupError);
  }

  const hashedPassword = await hashPassword(password);
  const status = env.EMPLOYER_REQUIRE_APPROVAL ? EMPLOYER_STATUS.PENDING : EMPLOYER_STATUS.ACTIVE;
  const createdEmployer = await Employer.create({
    companyName,
    slug: slugify(companyName, true),
    email: cleanEmail,
    password: hashedPassword,
    status,
    isEmailVerified: false, // Bắt buộc phải xác thực email
    approvedAt: status === EMPLOYER_STATUS.ACTIVE ? new Date() : null,
  });

  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: "employer",
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, "employer"),
    rollbackModel: Employer,
    rollbackDocId: createdEmployer._id,
    logContext: "Lỗi gửi email đăng ký NTD",
  });

  if (!otpResult.ok) {
    return renderSignupError({ general: "Không thể gửi email xác thực OTP lúc này. Vui lòng thử lại sau." }, 503);
  }

  req.flash("success", "Đăng ký thành công! Vui lòng nhập mã xác thực OTP gửi về Gmail để kích hoạt tài khoản công ty.");
  res.redirect(verifyUrl);
};

const renderVerifyRegistration = (req, res) => {
  const email = normalizeEmail(req.query.email);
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

const postVerifyRegistration = async (req, res) => {
  const cleanEmail = normalizeEmail(req.body.email);
  const cleanOtp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";

  const renderVerifyError = (otpError) =>
    res.status(400).render("pages/verify-registration", {
      title: "Xác thực Email đăng ký (Nhà tuyển dụng)",
      userRole: "employer",
      email: cleanEmail,
      errors: { otp: otpError },
    });

  if (!isValidSixDigitOtp(cleanOtp)) {
    return renderVerifyError("Mã OTP phải gồm đúng 6 chữ số.");
  }

  const verifyResult = await verifyOtp({
    email: cleanEmail,
    otp: cleanOtp,
    userType: "employer",
    type: "register",
  });
  if (!verifyResult.ok) {
    return renderVerifyError(formatOtpVerifyError(verifyResult));
  }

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

const postResendRegistrationOtp = async (req, res) => {
  const cleanEmail = normalizeEmail(req.body.email);
  const resendNext = getSafeNext(req.body.next, req.query.next);
  const verifyUrl = buildVerifyRegistrationUrl("employer", cleanEmail, resendNext);

  const employer = await Employer.findOne({ email: cleanEmail, deletedAt: null });
  if (!employer || employer.isEmailVerified || employer.status === EMPLOYER_STATUS.BANNED) {
    req.flash("success", UNIFORM_RESEND_OTP_MSG);
    return res.redirect(verifyUrl);
  }

  const otpResult = await issueAndDeliverOtp({
    email: cleanEmail,
    userType: "employer",
    type: "register",
    sendEmail: (otpCode) => sendRegistrationOtpEmail(cleanEmail, otpCode, "employer"),
    logContext: "Lỗi gửi lại mã OTP NTD",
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

  res.render("pages/employer-login", {
    title: "Đăng nhập (Nhà tuyển dụng)",
    next: getSafeNext(req.query.next),
    errors: {},
    old: {},
  });
};

async function findEmployerLoginTarget(cleanEmail) {
  let employer = await Employer.findOne({ email: cleanEmail, deletedAt: null }).select("+password");
  if (employer) {
    return { employer, loggedInMember: null };
  }

  // Tìm kiếm trong danh sách Chuyên viên tuyển dụng (Team members) — cần select rõ +teamMembers.password
  employer = await Employer.findOne({
    "teamMembers.email": cleanEmail,
    deletedAt: null,
  }).select("+teamMembers.password");

  const loggedInMember = employer
    ? (employer.teamMembers || []).find((m) => m.email === cleanEmail) || null
    : null;
  return { employer, loggedInMember };
}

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

  const cleanEmail = normalizeEmail(result.data.email);
  const { employer, loggedInMember } = await findEmployerLoginTarget(cleanEmail);
  const targetHash = loggedInMember ? loggedInMember.password : employer?.password;
  const isMatch = await comparePassword(result.data.password, targetHash || DUMMY_BCRYPT_HASH);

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

  const redirectUrl = safeNext || "/employer/company-profile";

  if (loggedInMember) {
    loggedInMember.tokenVersion = (loggedInMember.tokenVersion || 0) + 1;
    loggedInMember.lastLoginAt = new Date();
    await employer.save();

    setAuthCookie(res, signTeamMemberToken(employer, loggedInMember));
    await sendSecurityLoginNotification(req, {
      toEmail: loggedInMember.email,
      fullName: loggedInMember.fullName,
      userType: "employer",
      loginTime: loggedInMember.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Chuyên viên",
    });

    req.flash("success", `Chào mừng chuyên viên ${loggedInMember.fullName} đăng nhập thành công!`);
    return res.redirect(redirectUrl);
  }

  employer.tokenVersion = (employer.tokenVersion || 0) + 1;
  employer.lastLoginAt = new Date();
  await employer.save();

  setAuthCookie(res, signUserToken(employer, "employer"));
  await sendSecurityLoginNotification(req, {
    toEmail: employer.email,
    fullName: employer.companyName,
    userType: "employer",
    loginTime: employer.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật NTD",
  });

  req.flash("success", "Đăng nhập thành công!");
  res.redirect(redirectUrl);
};

const postLogout = async (req, res) => {
  if (req.user && req.user._id && req.role === "employer") {
    if (req.user.currentMember && req.user.currentMember._id) {
      await revokeTokenVersion(
        Employer,
        { _id: req.user._id, "teamMembers._id": req.user.currentMember._id },
        { $inc: { "teamMembers.$.tokenVersion": 1 } },
        { role: "employer_member", employerId: req.user._id, memberId: req.user.currentMember._id }
      );
    } else {
      await revokeTokenVersion(
        Employer,
        { _id: req.user._id },
        { $inc: { tokenVersion: 1 } },
        { role: "employer", employerId: req.user._id }
      );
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

async function handleTeamMemberPasswordChange(req, res, currentPassword, newPassword, renderError) {
  const employer = await Employer.findById(req.user._id).select("+teamMembers.password");
  const member =
    employer &&
    (employer.teamMembers || []).find(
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

const postChangePassword = async (req, res) => {
  // Chủ công ty đăng ký bằng Google chưa từng có mật khẩu thật → cho đặt mật khẩu lần đầu không cần mật khẩu hiện tại
  const isGoogleNoPassword = isGoogleNoPasswordUser(req.user);
  const renderError = (errors) =>
    res.status(400).render("pages/change-password", {
      title: "Đổi mật khẩu (Nhà tuyển dụng)",
      userRole: "employer",
      isGoogleNoPassword,
      errors,
      old: req.body,
    });

  const result = parsePasswordChangePayload(req.body, { isGoogleNoPassword });
  if (!result.success) return renderError(result.errors);

  const { currentPassword, newPassword } = result.data;
  if (req.user.currentMember && req.user.currentMember._id) {
    return handleTeamMemberPasswordChange(req, res, currentPassword, newPassword, renderError);
  }

  const employer = await Employer.findById(req.user._id).select("+password");
  if (!isGoogleNoPassword) {
    const isMatch = await comparePassword(currentPassword, employer.password);
    if (!isMatch) {
      return renderError({ currentPassword: "Mật khẩu hiện tại không chính xác" });
    }
  } else {
    employer.authProvider = "local"; // Đã có mật khẩu thật, vẫn giữ googleId để đăng nhập Google song song
  }

  employer.password = await hashPassword(newPassword);
  employer.tokenVersion = (employer.tokenVersion || 0) + 1; // Hủy mọi phiên cũ
  await employer.save();

  setAuthCookie(res, signUserToken(employer, "employer"));
  const successMsg = isGoogleNoPassword
    ? "Đặt mật khẩu thành công! Từ giờ bạn có thể đăng nhập bằng Email + Mật khẩu hoặc Google."
    : "Đổi mật khẩu thành công!";
  req.flash("success", successMsg);
  res.redirect("/employer/company-profile");
};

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
  await sendSecurityLoginNotification(req, {
    toEmail: member.email,
    fullName: member.fullName,
    userType: "employer",
    loginTime: member.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật Google Chuyên viên",
  });

  req.flash("success", `Chào mừng chuyên viên ${member.fullName} đăng nhập bằng Google thành công!`);
  return res.redirect(nextUrl);
}

async function resolveEmployerByGoogleProfile(profile, cleanEmail) {
  const byGoogle = await Employer.findOne({ googleId: profile.sub });
  if (byGoogle && byGoogle.deletedAt) {
    return {
      error: "Tài khoản công ty gắn với tài khoản Google này đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.",
    };
  }
  if (byGoogle) return { employer: byGoogle };

  const ownerByEmail = await Employer.findOne({ email: cleanEmail });
  if (ownerByEmail && ownerByEmail.deletedAt) {
    return {
      error: "Tài khoản công ty gắn với email Google này đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.",
    };
  }
  if (ownerByEmail && ownerByEmail.googleId && ownerByEmail.googleId !== profile.sub) {
    return { error: "Email công ty này đã được liên kết với một tài khoản Google khác." };
  }
  return { employer: ownerByEmail || null };
}

async function syncOrCreateGoogleEmployer(employer, profile, cleanEmail) {
  if (!employer) {
    const hashedPassword = await hashPassword(generateRandomOAuthPassword());
    const baseCompanyName = profile.name ? `Công ty ${profile.name}` : `Công ty ${cleanEmail.split("@")[0]}`;
    const created = await Employer.create({
      companyName: baseCompanyName,
      slug: slugify(baseCompanyName, true),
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
    return { employer: created };
  }

  if (employer.status === EMPLOYER_STATUS.BANNED) {
    const reasonMsg = employer.banReason ? ` Lí do: ${employer.banReason}` : "";
    return { error: `Tài khoản công ty của bạn đã bị khóa.${reasonMsg}` };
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
    employer.companyName = profile.name ? `Công ty ${profile.name}` : `Công ty ${cleanEmail.split("@")[0]}`;
    await Otp.deleteMany({ email: cleanEmail, userType: "employer", type: "register" });
  }
  if (!employer.logo || !employer.logo.url) {
    employer.logo = { url: profile.picture || "", key: "" };
  }
  employer.tokenVersion = (employer.tokenVersion || 0) + 1;
  employer.lastLoginAt = new Date();
  await employer.save();
  return { employer };
}

const handleGoogleCallback = async (req, res) => {
  try {
    const oauthResult = await verifyAndFetchGoogleProfile(req, res, EMPLOYER_OAUTH_CONFIG);
    if (!oauthResult.ok) return;

    const { profile, cleanEmail, nextUrl } = oauthResult;
    const lookup = await resolveEmployerByGoogleProfile(profile, cleanEmail);
    if (lookup.error) {
      req.flash("error", lookup.error);
      return res.redirect("/employer/login");
    }

    // QA-B10: Email là Chuyên viên (teamMember) của một công ty → đăng nhập vào ĐÚNG công ty đó
    // Bắt buộc select +teamMembers.password để teamEmployer.save() không văng ValidationError: teamMembers.X.password is required
    if (!lookup.employer) {
      const teamQuery = Employer.findOne({ "teamMembers.email": cleanEmail, deletedAt: null });
      const teamEmployer =
        teamQuery && typeof teamQuery.select === "function"
          ? await teamQuery.select("+teamMembers.password")
          : await teamQuery;
      if (teamEmployer) {
        return handleTeamMemberGoogleLogin(req, res, teamEmployer, cleanEmail, nextUrl);
      }
    }

    const synced = await syncOrCreateGoogleEmployer(lookup.employer, profile, cleanEmail);
    if (synced.error) {
      req.flash("error", synced.error);
      return res.redirect("/employer/login");
    }

    const employer = synced.employer;
    setAuthCookie(res, signUserToken(employer, "employer"));
    await sendSecurityLoginNotification(req, {
      toEmail: employer.email,
      fullName: employer.companyName,
      userType: "employer",
      loginTime: employer.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Google NTD",
    });

    req.flash("success", "Đăng nhập tài khoản Nhà tuyển dụng bằng Google thành công!");
    res.redirect(nextUrl);
  } catch (err) {
    logger.error({ err }, "Lỗi Google Auth Employer Callback");
    const errMsg =
      env.NODE_ENV === "production"
        ? "Đăng nhập Google thất bại. Vui lòng thử lại."
        : "Đăng nhập Google thất bại: " + err.message;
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
