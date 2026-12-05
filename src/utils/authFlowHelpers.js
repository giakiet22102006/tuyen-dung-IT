// src/utils/authFlowHelpers.js
const crypto = require("crypto");
const isSafeRedirect = require("./sanitizeRedirect");
const { isSecureCookie } = require("./cookieOptions");
const { AUTH_COOKIE_OPTIONS } = require("../services/auth.service");

const AUTH_COOKIE_NAME = "itj_token";
const SESSION_CONFLICT_COOKIE_NAME = "itj_session_conflict";
// Hash bcrypt cost-12 giả dùng khi tài khoản không tồn tại để đồng nhất thời gian phản hồi (chống timing enumeration)
const DUMMY_BCRYPT_HASH = "$2b$12$pWPdQdb5ft4tUYLONWPzi.NUgF9ovEvU2PvfC82OP0cVcYyks5DMi";
const UNIFORM_RESEND_OTP_MSG =
  "Nếu email này đang chờ xác thực, mã OTP mới đã được gửi tới hòm thư của bạn.";

function getCookieBaseOptions() {
  return {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: "lax",
    path: "/",
  };
}

function normalizeEmail(email) {
  return typeof email === "string" ? email.toLowerCase().trim() : "";
}

function isValidSixDigitOtp(otp) {
  return typeof otp === "string" && /^\d{6}$/.test(otp);
}

function isGoogleNoPasswordUser(user) {
  return Boolean(user && user.authProvider === "google" && !user.currentMember);
}

/**
 * Chỉ giữ lại `next` nếu là đường dẫn nội bộ an toàn (chống Open Redirect)
 */
function getSafeNext(...candidates) {
  for (const value of candidates) {
    if (typeof value === "string" && value && isSafeRedirect(value)) {
      return value;
    }
  }
  return "";
}

function buildVerifyRegistrationUrl(role, email, nextUrl) {
  const qs = [`email=${encodeURIComponent(email)}`];
  if (nextUrl) {
    qs.push(`next=${encodeURIComponent(nextUrl)}`);
  }
  return `/${role}/verify-registration?${qs.join("&")}`;
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, AUTH_COOKIE_OPTIONS);
}

function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME, getCookieBaseOptions());
}

/**
 * Xử lý cookie cảnh báo xung đột phiên (Single Active Session) trên màn hình đăng nhập
 */
function handleSessionConflictCookie(req, res) {
  if (!req.cookies?.itj_session_conflict) return;
  res.clearCookie(SESSION_CONFLICT_COOKIE_NAME, getCookieBaseOptions());
  if (req.flash) {
    req.flash(
      "error",
      "⚠️ Phiên làm việc đã kết thúc do tài khoản vừa đăng nhập trên một thiết bị/trình duyệt khác. Nếu không phải bạn, hãy đổi mật khẩu ngay!"
    );
  }
}

/**
 * Chuẩn hóa thông báo lỗi xác thực mã OTP
 */
function formatOtpVerifyError(verifyResult, overrides = {}) {
  if (verifyResult.reason === "expired_or_exhausted") {
    return (
      overrides.expired ||
      "Mã OTP đã hết hạn, không tồn tại hoặc đã vượt quá 5 lần thử. Vui lòng bấm 'Gửi lại mã OTP'."
    );
  }
  if (verifyResult.reason === "max_attempts") {
    return (
      overrides.maxAttempts ||
      "Bạn đã nhập sai mã quá 5 lần. Vui lòng bấm gửi lại mã mới."
    );
  }
  return `Mã OTP không chính xác. Bạn còn ${verifyResult.remaining} lần thử.`;
}

function buildClientRequestMeta(req) {
  return {
    ip: req.ip || req.headers["x-forwarded-for"] || "127.0.0.1",
    userAgent: req.headers["user-agent"] || "Trình duyệt web",
  };
}

function generateRandomOAuthPassword() {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Chuyển hướng sang Google OAuth Consent Screen (dùng chung cho Candidate & Employer)
 */
function startGoogleOAuthRedirect(req, res, { role, loginPath, defaultNext }) {
  const googleAuthService = require("../services/googleAuth.service");
  if (!googleAuthService.isGoogleConfigured()) {
    req.flash("error", "Chưa cấu hình GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET để sử dụng đăng nhập Google.");
    return res.redirect(loginPath);
  }

  const nextUrl = isSafeRedirect(req.query.next) ? req.query.next : defaultNext;
  const authUrl = googleAuthService.getGoogleAuthUrl(role, nextUrl, req, res);
  return res.redirect(authUrl);
}

/**
 * Xác thực OAuth state nonce, đổi authorization code lấy access_token và tải thông tin Google profile.
 * Tự động flash lỗi & redirect về loginPath nếu không hợp lệ (trả về `{ ok: false }`).
 */
async function verifyAndFetchGoogleProfile(req, res, { role, loginPath, defaultNext }) {
  const googleAuthService = require("../services/googleAuth.service");
  const { code, state, error } = req.query;

  if (error || !code || typeof code !== "string") {
    googleAuthService.verifyOAuthState(null, role, req, res, defaultNext);
    req.flash("error", "Đăng nhập Google bị hủy hoặc gặp lỗi xác thực.");
    res.redirect(loginPath);
    return { ok: false };
  }

  // Xác thực state nonce cookie để chống OAuth Login CSRF
  const stateCheck = googleAuthService.verifyOAuthState(state, role, req, res, defaultNext);
  if (!stateCheck.valid) {
    req.flash("error", "Phiên xác thực Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.");
    res.redirect(loginPath);
    return { ok: false };
  }

  const redirectUri = googleAuthService.getCallbackUrl(role, req);
  const tokens = await googleAuthService.exchangeCodeForTokens(code, redirectUri);
  const profile = await googleAuthService.fetchGoogleUserInfo(tokens.access_token);

  if (!profile || !profile.email || !profile.sub) {
    req.flash("error", "Không lấy được địa chỉ email từ tài khoản Google.");
    res.redirect(loginPath);
    return { ok: false };
  }

  // Bắt buộc email đã được Google xác minh để chống chiếm đoạt tài khoản qua OAuth
  if (profile.email_verified !== true) {
    req.flash("error", "Tài khoản Google của bạn chưa xác minh email nên không thể đăng nhập.");
    res.redirect(loginPath);
    return { ok: false };
  }

  return {
    ok: true,
    profile,
    cleanEmail: profile.email.toLowerCase().trim(),
    nextUrl: stateCheck.next,
  };
}

module.exports = {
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
  buildClientRequestMeta,
  generateRandomOAuthPassword,
  startGoogleOAuthRedirect,
  verifyAndFetchGoogleProfile,
};
