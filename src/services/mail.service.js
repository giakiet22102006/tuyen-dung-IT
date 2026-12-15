// src/services/mail.service.js
const nodemailer = require("nodemailer");
const env = require("../config/env");
const logger = require("../utils/logger");
const { sanitizeSingleLine, safeUrl } = require("../utils/securityHelpers");
const { stripTrailingSlash } = require("../utils/httpHelpers");
const formatSalary = require("../utils/formatSalary");
const { getCityLabel, getPositionLabel } = require("../utils/labels");
const {
  buildOtpEmailHtml,
  buildRegistrationOtpEmailHtml,
  buildInterviewInvitationEmailHtml,
  buildInterviewCancelledEmailHtml,
  buildOfferLetterEmailHtml,
  buildRejectionEmailHtml,
  buildJobAlertEmailHtml,
  buildJobAlertDigestEmailHtml,
  buildSecurityAlertEmailHtml,
  buildAdmin2faOtpEmailHtml,
  buildEmployerStatusEmailHtml,
  buildAdminWelcomeEmailHtml,
  buildEmployerTeamInviteEmailHtml,
} = require("./mail/emailTemplates");

function sanitizeEmailHeader(addr) {
  return sanitizeSingleLine(addr, 254).replace(/[<>,"']/g, "").trim();
}

function logMailEvent(meta, message) {
  logger.info(meta, message);
}

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  if (env.SMTP_USER && env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

/**
 * Fail-closed guard in production when SMTP credentials are missing,
 * ensuring OTP/2FA codes are never logged in plaintext.
 */
function failClosedIfProductionMissingSmtp(contextLabel) {
  if (env.NODE_ENV === "production") {
    logger.warn(
      { context: contextLabel },
      "[SMTP] Thiếu cấu hình SMTP_USER/SMTP_PASS trong production. Từ chối gửi để bảo mật."
    );
    throw new Error("Hệ thống email chưa được cấu hình. Không thể gửi mã xác thực.");
  }
}

/**
 * Helper điều phối gửi email thống nhất (SMTP thực hoặc mô phỏng dev/test, logging chuẩn Pino `{ err }`).
 */
async function dispatchMail({
  mailOptions,
  logSuccessMessage,
  logSuccessMeta = {},
  logErrorMessage,
  logErrorMeta = {},
  simulateMessage,
  simulateMeta = {},
  failClosedContext = "",
  throwErrorMessage = null,
}) {
  const mailTransporter = getTransporter();
  const safeToEmail = mailOptions.to;

  if (!mailTransporter) {
    if (failClosedContext) {
      failClosedIfProductionMissingSmtp(failClosedContext);
    }
    logMailEvent({ simulated: true, toEmail: safeToEmail, ...simulateMeta }, simulateMessage);
    return { success: true, simulated: true };
  }

  try {
    const info = await mailTransporter.sendMail({
      from: env.SMTP_FROM,
      ...mailOptions,
    });
    logMailEvent({ toEmail: safeToEmail, ...logSuccessMeta, messageId: info.messageId }, logSuccessMessage);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err, toEmail: safeToEmail, ...logErrorMeta }, logErrorMessage);
    if (throwErrorMessage) {
      const msg = typeof throwErrorMessage === "function" ? throwErrorMessage(err) : throwErrorMessage;
      throw new Error(msg);
    }
    return { success: false, error: err.message };
  }
}

function attachCalendarIcs(mailOptions, icsContent, { method = "REQUEST", filename = "interview-invitation.ics" } = {}) {
  if (!icsContent) return;
  mailOptions.attachments = [
    {
      filename,
      content: icsContent,
      contentType: `text/calendar; charset=utf-8; method=${method}`,
    },
  ];
  mailOptions.icalEvent = {
    filename,
    method,
    content: icsContent,
  };
}

function attachInterviewCalendar(mailOptions, icsContent) {
  attachCalendarIcs(mailOptions, icsContent, {
    method: "REQUEST",
    filename: "interview-invitation.ics",
  });
}

/**
 * Gửi email chứa mã OTP đặt lại mật khẩu
 * @param {string} toEmail
 * @param {string} otpCode
 * @param {string} userType 'candidate' | 'employer'
 */
async function sendOtpEmail(toEmail, otpCode, userType = "candidate") {
  const roleName = userType === "employer" ? "Nhà tuyển dụng" : "Ứng viên";
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeOtpCode = sanitizeSingleLine(otpCode, 20);
  const htmlContent = buildOtpEmailHtml({ roleName, safeToEmail, safeOtpCode });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: sanitizeSingleLine(`[VN.ITJobs] Mã xác thực đặt lại mật khẩu: ${safeOtpCode}`, 200),
      text: `Mã xác thực OTP của bạn là: ${safeOtpCode}. Mã này có hiệu lực trong 10 phút.`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email OTP",
    logErrorMessage: "Lỗi gửi email OTP qua SMTP",
    simulateMessage: "[MÔ PHỎNG EMAIL] Đã gửi OTP đặt lại mật khẩu",
    simulateMeta: { type: "password_reset_otp", otpCode: safeOtpCode, ttlMinutes: 10 },
    failClosedContext: "sendOtpEmail",
    throwErrorMessage: "Không thể gửi email xác thực. Vui lòng thử lại sau.",
  });
}

/**
 * Gửi email chứa mã OTP xác thực kích hoạt tài khoản khi Đăng ký
 * @param {string} toEmail
 * @param {string} otpCode
 * @param {string} userType 'candidate' | 'employer'
 */
async function sendRegistrationOtpEmail(toEmail, otpCode, userType = "candidate") {
  const roleName = userType === "employer" ? "Nhà tuyển dụng" : "Ứng viên";
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeOtpCode = sanitizeSingleLine(otpCode, 20);
  const htmlContent = buildRegistrationOtpEmailHtml({ roleName, safeToEmail, safeOtpCode });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: sanitizeSingleLine(`[VN.ITJobs] Mã xác thực đăng ký tài khoản: ${safeOtpCode}`, 200),
      text: `Mã xác thực đăng ký tài khoản của bạn là: ${safeOtpCode}. Mã này có hiệu lực trong 10 phút.`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email kích hoạt tài khoản",
    logErrorMessage: "Lỗi gửi email kích hoạt qua SMTP",
    simulateMessage: "[MÔ PHỎNG EMAIL ĐĂNG KÝ] Đã gửi OTP kích hoạt tài khoản",
    simulateMeta: { type: "registration_otp", otpCode: safeOtpCode, ttlMinutes: 10 },
    failClosedContext: "sendRegistrationOtpEmail",
    throwErrorMessage: "Không thể gửi email xác thực lúc này. Vui lòng thử lại sau.",
  });
}

/**
 * Gửi email thư mời phỏng vấn trực tiếp từ Nhà tuyển dụng tới Ứng viên
 */
async function sendInterviewInvitationEmail({
  toEmail,
  candidateName,
  companyName,
  jobTitle,
  subject,
  content,
  interviewDate,
  location,
  replyTo,
  contactPhone,
  icsContent,
}) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeReplyTo = replyTo ? sanitizeEmailHeader(replyTo) : "";
  const safeSubject = sanitizeSingleLine(
    subject || `[VN.ITJobs] Thư mời phỏng vấn vị trí ${jobTitle} - ${companyName}`,
    200
  );
  const htmlContent = buildInterviewInvitationEmailHtml({
    jobTitle,
    candidateName,
    companyName,
    interviewDate,
    location,
    safeReplyTo,
    contactPhone,
    content,
  });

  const mailOptions = {
    to: safeToEmail,
    replyTo: safeReplyTo || undefined,
    subject: safeSubject,
    text: `Chào ${candidateName}, Công ty ${companyName} mời bạn tham gia phỏng vấn vị trí ${jobTitle}. Thời gian: ${interviewDate || "Thỏa thuận"}. Địa điểm: ${location || "Trao đổi qua email"}. Chi tiết: ${content}`,
    html: htmlContent,
  };
  attachInterviewCalendar(mailOptions, icsContent);

  return dispatchMail({
    mailOptions,
    logSuccessMessage: "Đã gửi thư mời phỏng vấn",
    logErrorMessage: "Lỗi gửi email thư mời phỏng vấn",
    simulateMessage: "[MÔ PHỎNG EMAIL THƯ MỜI PHỎNG VẤN]",
    simulateMeta: {
      type: "interview_invitation",
      companyName,
      jobTitle,
      interviewDate,
      location,
      subject: safeSubject,
    },
    throwErrorMessage: (err) =>
      env.NODE_ENV === "production"
        ? "Không thể gửi email thư mời phỏng vấn lúc này. Vui lòng thử lại sau."
        : "Không thể gửi email thư mời phỏng vấn lúc này: " + err.message,
  });
}

/**
 * Gửi email thông báo kết quả và lý do từ chối hồ sơ tới Ứng viên
 */
async function sendRejectionEmail({
  toEmail,
  candidateName,
  companyName,
  jobTitle,
  reason,
  note,
  replyTo,
}) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeReplyTo = replyTo ? sanitizeEmailHeader(replyTo) : "";
  const safeSubject = sanitizeSingleLine(
    `[VN.ITJobs] Thông báo kết quả ứng tuyển vị trí ${jobTitle} - ${companyName}`,
    200
  );
  const defaultReason = reason || "Chưa phù hợp với yêu cầu của vị trí tại thời điểm này";
  const htmlContent = buildRejectionEmailHtml({
    jobTitle,
    candidateName,
    companyName,
    reason: defaultReason,
    note,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      replyTo: safeReplyTo || undefined,
      subject: safeSubject,
      text: `Chào ${candidateName}, Công ty ${companyName} cảm ơn bạn đã ứng tuyển vị trí ${jobTitle}. Sau khi xem xét, rất tiếc hồ sơ của bạn chưa phù hợp ở thời điểm này: ${defaultReason}. Lời nhắn: ${note || ""}`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email thông báo từ chối",
    logErrorMessage: "Lỗi gửi email thông báo từ chối",
    simulateMessage: "[MÔ PHỎNG EMAIL THÔNG BÁO TỪ CHỐI CV]",
    simulateMeta: {
      type: "rejection",
      companyName,
      jobTitle,
      reason: defaultReason,
      note: note || "Không có",
      subject: safeSubject,
    },
  });
}

/**
 * Gửi email thông báo việc làm mới phù hợp (Job Alert)
 */
async function sendJobAlertEmail({ toEmail, alert, job, companyName }) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeTitle = job.title || "Việc làm IT mới";
  const salaryDisplay = formatSalary(job.salaryMin, job.salaryMax);
  const cityDisplay = job.city ? getCityLabel(job.city) : "Toàn quốc";
  const positionDisplay = job.position ? getPositionLabel(job.position) : "Tất cả cấp bậc";

  const cleanAppUrl = stripTrailingSlash(safeUrl(env.APP_URL) || env.APP_URL);
  const jobUrl = `${cleanAppUrl}/jobs/${encodeURIComponent(job.slug || "")}`;
  const unsubUrl = `${cleanAppUrl}/job-alerts/unsubscribe/${encodeURIComponent(alert.unsubscribeToken || "")}`;
  const htmlContent = buildJobAlertEmailHtml({
    safeTitle,
    companyName,
    salaryDisplay,
    cityDisplay,
    positionDisplay,
    jobUrl,
    unsubUrl,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: sanitizeSingleLine(`[VN.ITJobs] Việc làm IT mới: ${safeTitle} - ${companyName || ""}`, 200),
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi Job Alert",
    logErrorMessage: "Lỗi gửi Job Alert",
    simulateMessage: "[MÔ PHỎNG JOB ALERT EMAIL]",
    simulateMeta: {
      type: "job_alert",
      jobTitle: safeTitle,
      companyName,
      salaryDisplay,
      jobUrl,
    },
  });
}

/**
 * Gửi email tổng hợp nhiều việc làm mới phù hợp (Job Alert Digest cho daily/weekly)
 */
async function sendJobAlertDigestEmail({ toEmail, alert, jobs = [], frequency = "daily" }) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const cleanAppUrl = stripTrailingSlash(safeUrl(env.APP_URL) || env.APP_URL);
  const unsubUrl = `${cleanAppUrl}/job-alerts/unsubscribe/${encodeURIComponent(alert?.unsubscribeToken || "")}`;

  const formattedJobs = (Array.isArray(jobs) ? jobs : []).map((job) => {
    const companyName =
      (job.employerId && typeof job.employerId === "object" && job.employerId.companyName) ||
      job.companyName ||
      "Công ty IT";
    return {
      title: job.title || "Việc làm IT mới",
      companyName,
      salaryDisplay: formatSalary(job.salaryMin, job.salaryMax),
      cityDisplay: job.city ? getCityLabel(job.city) : "Toàn quốc",
      positionDisplay: job.position ? getPositionLabel(job.position) : "Tất cả cấp bậc",
      jobUrl: `${cleanAppUrl}/jobs/${encodeURIComponent(job.slug || "")}`,
    };
  });

  const freqLabel = frequency === "weekly" ? "Hàng tuần" : "Hàng ngày";
  const keywordPart = alert && alert.keyword ? `: ${alert.keyword}` : "";
  const subject = sanitizeSingleLine(
    `[VN.ITJobs] Tổng hợp ${formattedJobs.length} việc làm IT mới (${freqLabel})${keywordPart}`,
    200
  );
  const htmlContent = buildJobAlertDigestEmailHtml({
    jobs: formattedJobs,
    frequency,
    alert,
    unsubUrl,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi Job Alert Digest",
    logSuccessMeta: { frequency, jobsCount: formattedJobs.length },
    logErrorMessage: "Lỗi gửi Job Alert Digest",
    logErrorMeta: { frequency },
    simulateMessage: "[MÔ PHỎNG JOB ALERT DIGEST EMAIL]",
    simulateMeta: {
      type: "job_alert_digest",
      frequency,
      jobsCount: formattedJobs.length,
      subject,
    },
  });
}

/**
 * Gửi email cảnh báo bảo mật khi tài khoản đăng nhập trên thiết bị mới
 */
async function sendSecurityAlertEmail({ toEmail, fullName, userType, ip, userAgent, loginTime }) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const roleTitle = userType === "employer" ? "Nhà tuyển dụng" : "Ứng viên";
  const formattedTime = loginTime
    ? new Date(loginTime).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : new Date().toLocaleString("vi-VN");
  const htmlContent = buildSecurityAlertEmailHtml({
    fullName,
    safeToEmail,
    roleTitle,
    formattedTime,
    ip,
    userAgent,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: sanitizeSingleLine(
        `[Cảnh báo bảo mật VN.ITJobs] Phát hiện đăng nhập mới cho tài khoản ${fullName || safeToEmail}`,
        200
      ),
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email cảnh báo đăng nhập",
    logErrorMessage: "Lỗi gửi email cảnh báo bảo mật",
    simulateMessage: "[MÔ PHỎNG EMAIL CẢNH BÁO BẢO MẬT]",
    simulateMeta: {
      type: "security_alert",
      fullName,
      roleTitle,
      ip,
      userAgent,
      formattedTime,
    },
  });
}

/**
 * Gửi mã OTP xác thực 2 bước (2FA) khi Admin đăng nhập
 */
async function sendAdmin2faOtpEmail(toEmail, otpCode, adminName) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeOtpCode = sanitizeSingleLine(otpCode, 20);
  const htmlContent = buildAdmin2faOtpEmailHtml({ adminName, safeToEmail, safeOtpCode });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: sanitizeSingleLine(`[VN.ITJobs Admin] Mã xác thực 2 bước (2FA): ${safeOtpCode}`, 200),
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi mã 2FA tới Admin",
    logErrorMessage: "Lỗi gửi mã 2FA Admin",
    simulateMessage: "[MÔ PHỎNG 2FA ADMIN OTP] Đã gửi mã 2FA quản trị viên",
    simulateMeta: { type: "admin_2fa_otp", otpCode: safeOtpCode, ttlMinutes: 5 },
    failClosedContext: "sendAdmin2faOtpEmail",
  });
}

/**
 * Gửi email thông báo hủy lịch phỏng vấn kèm file .ics (METHOD:CANCEL)
 */
async function sendInterviewCancelledEmail({
  toEmail,
  candidateName,
  companyName,
  jobTitle,
  interviewDate,
  location,
  cancelReason,
  replyTo,
  icsContent,
}) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeReplyTo = replyTo ? sanitizeEmailHeader(replyTo) : "";
  const safeSubject = sanitizeSingleLine(
    `[VN.ITJobs] Hủy lịch phỏng vấn vị trí ${jobTitle} - ${companyName}`,
    200
  );
  const htmlContent = buildInterviewCancelledEmailHtml({
    jobTitle,
    candidateName,
    companyName,
    interviewDate,
    location,
    cancelReason,
    safeReplyTo,
  });

  const mailOptions = {
    to: safeToEmail,
    replyTo: safeReplyTo || undefined,
    subject: safeSubject,
    text: `Chào ${candidateName}, lịch phỏng vấn vị trí ${jobTitle} tại ${companyName} đã bị hủy. Lý do: ${cancelReason || ""}`,
    html: htmlContent,
  };
  attachCalendarIcs(mailOptions, icsContent, {
    method: "CANCEL",
    filename: "interview-cancelled.ics",
  });

  return dispatchMail({
    mailOptions,
    logSuccessMessage: "Đã gửi email hủy lịch phỏng vấn",
    logErrorMessage: "Lỗi gửi email hủy lịch phỏng vấn",
    simulateMessage: "[MÔ PHỎNG EMAIL HỦY LỊCH PHỎNG VẤN]",
    simulateMeta: { type: "interview_cancelled", companyName, jobTitle, cancelReason },
  });
}

/**
 * Gửi email Thư đề nghị tuyển dụng (Job Offer) tới ứng viên
 */
async function sendOfferLetterEmail({
  toEmail,
  candidateName,
  companyName,
  jobTitle,
  salary,
  onboardingDate,
  note,
  replyTo,
}) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeReplyTo = replyTo ? sanitizeEmailHeader(replyTo) : "";
  const safeSubject = sanitizeSingleLine(
    `[VN.ITJobs] Thư đề nghị tuyển dụng (Offer) vị trí ${jobTitle} - ${companyName}`,
    200
  );
  const htmlContent = buildOfferLetterEmailHtml({
    jobTitle,
    candidateName,
    companyName,
    salary,
    onboardingDate,
    note,
    safeReplyTo,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      replyTo: safeReplyTo || undefined,
      subject: safeSubject,
      text: `Chúc mừng ${candidateName}! Công ty ${companyName} gửi đề nghị tuyển dụng vị trí ${jobTitle}. Mức lương: ${salary || "Trao đổi"}. Ngày nhận việc: ${onboardingDate || "Trao đổi"}. Ghi chú: ${note || ""}`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email Offer Letter",
    logErrorMessage: "Lỗi gửi email Offer Letter",
    simulateMessage: "[MÔ PHỎNG EMAIL OFFER LETTER]",
    simulateMeta: { type: "offer_letter", companyName, jobTitle, salary, onboardingDate },
  });
}

const EMPLOYER_STATUS_SUBJECTS = {
  approved: "Tài khoản Nhà tuyển dụng đã được phê duyệt",
  rejected: "Thông báo từ chối đăng ký tài khoản Nhà tuyển dụng",
  banned: "Thông báo khóa tài khoản Nhà tuyển dụng",
};

/**
 * Gửi email thông báo trạng thái tài khoản Nhà tuyển dụng (approved / rejected / banned)
 */
async function sendEmployerStatusEmail({ toEmail, companyName, status, reason = "" }) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const statusTitle = EMPLOYER_STATUS_SUBJECTS[status] || "Cập nhật trạng thái tài khoản Nhà tuyển dụng";
  const safeSubject = sanitizeSingleLine(`[VN.ITJobs] ${statusTitle} - ${companyName || ""}`, 200);
  const htmlContent = buildEmployerStatusEmailHtml({ companyName, status, reason });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: safeSubject,
      text: `${statusTitle} cho ${companyName || "doanh nghiệp"}. ${reason ? `Lý do: ${reason}` : ""}`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email trạng thái NTD",
    logSuccessMeta: { status },
    logErrorMessage: "Lỗi gửi email trạng thái NTD",
    logErrorMeta: { status },
    simulateMessage: "[MÔ PHỎNG EMAIL TRẠNG THÁI NTD]",
    simulateMeta: { type: "employer_status", status, companyName, reason },
  });
}

/**
 * Gửi email chào mừng cho tài khoản Admin mới được Superadmin tạo
 */
async function sendAdminWelcomeEmail({ toEmail, fullName, role, adminPath, createdByName }) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const cleanAppUrl = stripTrailingSlash(safeUrl(env.APP_URL) || env.APP_URL);
  const resolvedAdminPath = String(adminPath || env.ADMIN_PATH || "admin").replace(/^\/+|\/+$/g, "");
  const adminLoginUrl = `${cleanAppUrl}/${resolvedAdminPath}/login`;
  const safeSubject = sanitizeSingleLine("[VN.ITJobs Admin] Tài khoản quản trị viên của bạn đã sẵn sàng", 200);
  const htmlContent = buildAdminWelcomeEmailHtml({
    fullName,
    safeToEmail,
    role,
    adminLoginUrl,
    createdByName,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: safeSubject,
      text: `Chào ${fullName || safeToEmail}, tài khoản quản trị viên VN.ITJobs của bạn đã được tạo. Đăng nhập tại: ${adminLoginUrl}`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email chào mừng Admin",
    logErrorMessage: "Lỗi gửi email chào mừng Admin",
    simulateMessage: "[MÔ PHỎNG EMAIL CHÀO MỪNG ADMIN]",
    simulateMeta: { type: "admin_welcome", fullName, role },
  });
}

/**
 * Gửi email mời thành viên HR mới gia nhập đội ngũ tuyển dụng công ty
 */
async function sendEmployerTeamInviteEmail({ toEmail, fullName, companyName, role, invitedByName }) {
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeSubject = sanitizeSingleLine(
    `[VN.ITJobs] Lời mời tham gia đội ngũ tuyển dụng của ${companyName || "doanh nghiệp"}`,
    200
  );
  const htmlContent = buildEmployerTeamInviteEmailHtml({
    fullName,
    safeToEmail,
    companyName,
    role,
    invitedByName,
  });

  return dispatchMail({
    mailOptions: {
      to: safeToEmail,
      subject: safeSubject,
      text: `Chào ${fullName || safeToEmail}, bạn đã được thêm vào đội ngũ tuyển dụng của ${companyName} trên VN.ITJobs.`,
      html: htmlContent,
    },
    logSuccessMessage: "Đã gửi email mời thành viên HR",
    logErrorMessage: "Lỗi gửi email mời thành viên HR",
    simulateMessage: "[MÔ PHỎNG EMAIL MỜI THÀNH VIÊN HR]",
    simulateMeta: { type: "employer_team_invite", companyName, role },
  });
}

module.exports = {
  sendOtpEmail,
  sendRegistrationOtpEmail,
  sendInterviewInvitationEmail,
  sendInterviewCancelledEmail,
  sendOfferLetterEmail,
  sendRejectionEmail,
  sendJobAlertEmail,
  sendJobAlertDigestEmail,
  sendSecurityAlertEmail,
  sendAdmin2faOtpEmail,
  sendEmployerStatusEmail,
  sendAdminWelcomeEmail,
  sendEmployerTeamInviteEmail,
};
