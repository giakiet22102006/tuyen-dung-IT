// src/controllers/auth/passwordReset.controller.js
const crypto = require("crypto");
const { Candidate, Employer, Otp } = require("../../models");
const { hashPassword } = require("../../services/auth.service");
const { sendOtpEmail } = require("../../services/mail.service");
const { issueOtp, verifyOtp } = require("../../services/otp.service");
const { isSecureCookie } = require("../../utils/cookieOptions");

// Helper lấy tên hiển thị role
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

// 1. Giao diện Nhập Email quên mật khẩu
const renderForgotPassword = (userType) => (req, res) => {
  res.render("pages/forgot-password", {
    title: `Quên mật khẩu (${getRoleLabel(userType)})`,
    userRole: userType,
    errors: {},
    old: {},
  });
};

// 2. Xử lý gửi OTP qua Email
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

  // Kiểm tra tài khoản có tồn tại không (với Employer, tìm cả teamMembers phụ)
  const Model = userType === "employer" ? Employer : Candidate;
  let user = await Model.findOne({ email: cleanEmail, deletedAt: null });
  if (!user && userType === "employer") {
    user = await Employer.findOne({ "teamMembers.email": cleanEmail, deletedAt: null }).select(
      "+teamMembers.password"
    );
  }

  if (!user || user.status === "banned") {
    req.flash("success", GENERIC_OTP_SENT_MSG);
    return res.redirect(`/${userType}/verify-otp?email=${encodeURIComponent(cleanEmail)}`);
  }

  // Sinh mã OTP 6 số ngẫu nhiên và lưu DB
  const { otpCode, record: createdOtp, throttled } = await issueOtp({
    email: cleanEmail,
    userType,
    type: "forgot_password",
  });

  // Đang trong cooldown: giữ nguyên flash/redirect chung để không tạo email enumeration oracle và không gọi SMTP
  if (throttled) {
    req.flash("success", GENERIC_OTP_SENT_MSG);
    return res.redirect(`/${userType}/verify-otp?email=${encodeURIComponent(cleanEmail)}`);
  }

  // Gửi email qua Nodemailer / Gmail SMTP
  try {
    await sendOtpEmail(cleanEmail, otpCode, userType);
  } catch (err) {
    await Otp.deleteOne({ _id: createdOtp._id }).catch(() => {});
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

// 3. Giao diện Nhập mã OTP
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

// 4. Xử lý Xác thực mã OTP
const postVerifyOtp = (userType) => async (req, res) => {
  const { email, otp } = req.body;
  const cleanEmail = typeof email === "string" ? email.toLowerCase().trim() : "";
  const cleanOtp = typeof otp === "string" ? otp.trim() : "";

  if (!cleanEmail || !cleanOtp || cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).render("pages/verify-otp", {
      title: `Xác thực mã OTP (${getRoleLabel(userType)})`,
      userRole: userType,
      email: cleanEmail,
      errors: { otp: "Mã OTP phải gồm chính xác 6 chữ số." },
    });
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
    const errorMsg =
      verifyResult.reason === "expired_or_exhausted"
        ? "Mã OTP đã hết hạn, không tồn tại hoặc đã vượt quá 5 lần thử. Vui lòng yêu cầu mã mới."
        : verifyResult.reason === "max_attempts"
          ? "Bạn đã nhập sai mã quá 5 lần. Vui lòng yêu cầu gửi mã mới."
          : `Mã OTP không chính xác. Bạn còn ${verifyResult.remaining} lần thử.`;
    return res.status(400).render("pages/verify-otp", {
      title: `Xác thực mã OTP (${getRoleLabel(userType)})`,
      userRole: userType,
      email: cleanEmail,
      errors: { otp: errorMsg },
    });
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
    {
      ...getResetCookieBaseOptions(),
      maxAge: 10 * 60 * 1000,
    }
  );

  res.redirect(`/${userType}/reset-password`);
};

// 5. Giao diện Đặt lại mật khẩu mới
const renderResetPassword = (userType) => async (req, res) => {
  // Chặn rò rỉ thông tin phiên đặt lại mật khẩu qua Referer header hoặc cache trình duyệt
  res.set("Referrer-Policy", "no-referrer");
  res.set("Cache-Control", "no-store");

  const resetSession = readResetCookie(req, userType);
  if (!resetSession) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Đường dẫn không hợp lệ hoặc đã hết hạn.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  const { email: cleanEmail, token } = resetSession;
  const tokenHash = hashResetToken(token);
  const otpRecord = await Otp.findOne({
    email: cleanEmail,
    userType,
    type: "forgot_password",
    resetToken: tokenHash,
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

// 6. Xử lý Đặt lại mật khẩu mới
const postResetPassword = (userType) => async (req, res) => {
  const { newPassword, confirmPassword } = req.body;
  const resetSession = readResetCookie(req, userType);

  if (!resetSession) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Yêu cầu đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  const { email: cleanEmail, token: safeToken } = resetSession;

  const renderWithError = (errMsg) => {
    return res.status(400).render("pages/reset-password", {
      title: `Đặt lại mật khẩu mới (${getRoleLabel(userType)})`,
      userRole: userType,
      email: cleanEmail,
      errors: { newPassword: errMsg },
    });
  };

  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return renderWithError("Mật khẩu mới phải có ít nhất 8 ký tự.");
  }

  if (newPassword.length > 72) {
    return renderWithError("Mật khẩu mới tối đa 72 ký tự.");
  }

  if (!/(?=.*[a-zA-Z])(?=.*[0-9])/.test(newPassword)) {
    return renderWithError("Mật khẩu phải chứa ít nhất một chữ cái và một chữ số.");
  }

  if (newPassword !== confirmPassword) {
    return renderWithError("Mật khẩu xác nhận không khớp.");
  }

  // Tiêu thụ nguyên tử (one-time use) resetToken để chặn replay hoặc double-submit đồng thời
  const tokenHash = hashResetToken(safeToken);
  const otpRecord = await Otp.findOneAndDelete({
    email: cleanEmail,
    userType,
    type: "forgot_password",
    resetToken: tokenHash,
    isVerified: true,
    expiresAt: { $gt: new Date() },
  });

  if (!otpRecord) {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    req.flash("error", "Yêu cầu đặt lại mật khẩu đã hết hạn. Vui lòng thử lại.");
    return res.redirect(`/${userType}/forgot-password`);
  }

  // Cập nhật mật khẩu tài khoản (từ chối tài khoản đã xóa mềm hoặc bị khóa; hỗ trợ cả HR teamMember)
  let user = null;
  let isTeamMember = false;

  if (userType === "employer") {
    user = await Employer.findOne({ email: cleanEmail, deletedAt: null }).select("+teamMembers.password");
    if (!user) {
      user = await Employer.findOne({ "teamMembers.email": cleanEmail, deletedAt: null }).select(
        "+teamMembers.password"
      );
      isTeamMember = Boolean(user);
    }
  } else {
    user = await Candidate.findOne({ email: cleanEmail, deletedAt: null });
  }

  if (!user || user.status === "banned") {
    res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
    await Otp.deleteMany({ email: cleanEmail, userType, type: "forgot_password" });
    req.flash("error", "Tài khoản không tồn tại hoặc đã bị khóa.");
    return res.redirect(`/${userType}/login`);
  }

  if (isTeamMember) {
    const member = (user.teamMembers || []).find(
      (m) => m.email && m.email.toLowerCase().trim() === cleanEmail
    );
    if (!member) {
      res.clearCookie(RESET_COOKIE_NAME, getResetCookieBaseOptions());
      await Otp.deleteMany({ email: cleanEmail, userType, type: "forgot_password" });
      req.flash("error", "Không tìm thấy tài khoản thành viên tương ứng.");
      return res.redirect(`/${userType}/login`);
    }
    member.password = await hashPassword(newPassword);
    member.tokenVersion = (member.tokenVersion || 0) + 1;
    await user.save();
  } else {
    user.password = await hashPassword(newPassword);
    user.authProvider = "local"; // Đã có mật khẩu thật -> buộc xác thực currentPassword khi đổi mật khẩu sau này
    user.tokenVersion = (user.tokenVersion || 0) + 1; // Hủy mọi session cũ
    user.isEmailVerified = true; // Đã chứng minh quyền sở hữu hòm thư qua mã OTP
    await user.save();
  }

  // Xóa sạch mọi OTP forgot_password còn sót lại của email này và xóa cookie phiên đặt lại mật khẩu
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
