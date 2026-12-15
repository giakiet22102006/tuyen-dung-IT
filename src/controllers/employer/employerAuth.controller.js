// src/controllers/employer/employerAuth.controller.js
const { Employer, Otp } = require("../../models");
const { EMPLOYER_STATUS } = require("../../config/constants");
const { hashPassword, comparePassword, signUserToken } = require("../../services/auth.service");
const { sendRegistrationOtpEmail } = require("../../services/mail.service");
const { issueAndDeliverOtp, revokeTokenVersion } = require("../../services/authAccount.service");
const { employerSignupSchema, loginSchema } = require("../../validators/auth.validator");
const { parseWithSchema } = require("../../validators/validate.middleware");
const slugify = require("../../utils/slugify");
const env = require("../../config/env");
const {
  DUMMY_BCRYPT_HASH,
  normalizeEmail,
  getSafeNext,
  buildVerifyRegistrationUrl,
  setAuthCookie,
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
    return handleExistingUnverifiedSignup(req, res, existing, {
      role: "employer",
      cleanEmail,
      verifyUrl,
      deletedErrorMsg:
        "Email này thuộc một tài khoản công ty đã bị xóa. Vui lòng liên hệ quản trị viên để được hỗ trợ khôi phục.",
      logContext: "Lỗi gửi email đăng ký NTD",
      renderSignupError,
    });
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
  return res.redirect(verifyUrl);
};

const { renderVerifyRegistration, postVerifyRegistration } = createVerifyRegistrationHandlers({
  role: "employer",
  Model: Employer,
  bannedStatus: EMPLOYER_STATUS.BANNED,
  title: "Xác thực Email đăng ký (Nhà tuyển dụng)",
  signupPath: "/employer/signup",
  loginPath: "/employer/login",
  defaultRedirect: "/employer/company-profile",
  notFoundMsg: "Không tìm thấy thông tin tài khoản công ty.",
  bannedMsgPrefix: "Tài khoản công ty của bạn đã bị khóa.",
  successMsg: "Xác thực email thành công! Tài khoản công ty đã được kích hoạt.",
});

const postResendRegistrationOtp = createResendRegistrationOtpHandler({
  role: "employer",
  Model: Employer,
  bannedStatus: EMPLOYER_STATUS.BANNED,
  logContext: "Lỗi gửi lại mã OTP NTD",
});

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

    return completeAuthSession(req, res, {
      token: signTeamMemberToken(employer, loggedInMember),
      toEmail: loggedInMember.email,
      fullName: loggedInMember.fullName,
      userType: "employer",
      loginTime: loggedInMember.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Chuyên viên",
      successMsg: `Chào mừng chuyên viên ${loggedInMember.fullName} đăng nhập thành công!`,
      redirectUrl,
    });
  }

  employer.tokenVersion = (employer.tokenVersion || 0) + 1;
  employer.lastLoginAt = new Date();
  await employer.save();

  return completeAuthSession(req, res, {
    token: signUserToken(employer, "employer"),
    toEmail: employer.email,
    fullName: employer.companyName,
    userType: "employer",
    loginTime: employer.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật NTD",
    successMsg: "Đăng nhập thành công!",
    redirectUrl,
  });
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

async function handleTeamMemberPasswordChange(req, res, currentPassword, newPassword, renderError) {
  const employer = await Employer.findById(req.user._id).select("+teamMembers.password");
  const member =
    employer &&
    (employer.teamMembers || []).find((m) => m._id.toString() === req.user.currentMember._id.toString());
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

const { renderChangePassword, postChangePassword } = createChangePasswordHandlers({
  role: "employer",
  Model: Employer,
  getTitle: () => "Đổi mật khẩu (Nhà tuyển dụng)",
  profileRedirect: "/employer/company-profile",
  loginRedirect: "/employer/login",
  setPasswordSuccessMsg:
    "Đặt mật khẩu thành công! Từ giờ bạn có thể đăng nhập bằng Email + Mật khẩu hoặc Google.",
  handleTeamMember: handleTeamMemberPasswordChange,
});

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

  return completeAuthSession(req, res, {
    token: signTeamMemberToken(teamEmployer, member),
    toEmail: member.email,
    fullName: member.fullName,
    userType: "employer",
    loginTime: member.lastLoginAt,
    logContext: "Lỗi gửi email cảnh báo bảo mật Google Chuyên viên",
    successMsg: `Chào mừng chuyên viên ${member.fullName} đăng nhập bằng Google thành công!`,
    redirectUrl: nextUrl,
  });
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
    return completeAuthSession(req, res, {
      token: signUserToken(employer, "employer"),
      toEmail: employer.email,
      fullName: employer.companyName,
      userType: "employer",
      loginTime: employer.lastLoginAt,
      logContext: "Lỗi gửi email cảnh báo bảo mật Google NTD",
      successMsg: "Đăng nhập tài khoản Nhà tuyển dụng bằng Google thành công!",
      redirectUrl: nextUrl,
    });
  } catch (err) {
    return handleGoogleOAuthError(req, res, err, {
      loginPath: "/employer/login",
      logLabel: "Lỗi Google Auth Employer Callback",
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
