// src/services/mail.service.js
const nodemailer = require("nodemailer");
const env = require("../config/env");
const logger = require("../utils/logger");
const { sanitizeSingleLine, safeUrl } = require("../utils/securityHelpers");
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
 * Gửi email chứa mã OTP đặt lại mật khẩu
 * @param {string} toEmail
 * @param {string} otpCode
 * @param {string} userType 'candidate' | 'employer'
 */
async function sendOtpEmail(toEmail, otpCode, userType = "candidate") {
  const mailTransporter = getTransporter();
  const roleName = userType === "employer" ? "Nhà tuyển dụng" : "Ứng viên";
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeOtpCode = sanitizeSingleLine(otpCode, 20);
  const htmlContent = buildOtpEmailHtml({ roleName, safeToEmail, safeOtpCode });

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        subject: sanitizeSingleLine(`[VN.ITJobs] Mã xác thực đặt lại mật khẩu: ${safeOtpCode}`, 200),
        text: `Mã xác thực OTP của bạn là: ${safeOtpCode}. Mã này có hiệu lực trong 10 phút.`,
        html: htmlContent,
      });
      logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email OTP");
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email OTP qua SMTP");
      throw new Error("Không thể gửi email xác thực. Vui lòng thử lại sau.");
    }
  } else {
    failClosedIfProductionMissingSmtp("sendOtpEmail");
    logMailEvent(
      { simulated: true, type: "password_reset_otp", toEmail: safeToEmail, otpCode: safeOtpCode, ttlMinutes: 10 },
      "[MÔ PHỎNG EMAIL] Đã gửi OTP đặt lại mật khẩu"
    );
    return { success: true, simulated: true };
  }
}

/**
 * Gửi email chứa mã OTP xác thực kích hoạt tài khoản khi Đăng ký
 * @param {string} toEmail
 * @param {string} otpCode
 * @param {string} userType 'candidate' | 'employer'
 */
async function sendRegistrationOtpEmail(toEmail, otpCode, userType = "candidate") {
  const mailTransporter = getTransporter();
  const roleName = userType === "employer" ? "Nhà tuyển dụng" : "Ứng viên";
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeOtpCode = sanitizeSingleLine(otpCode, 20);
  const htmlContent = buildRegistrationOtpEmailHtml({ roleName, safeToEmail, safeOtpCode });

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        subject: sanitizeSingleLine(`[VN.ITJobs] Mã xác thực đăng ký tài khoản: ${safeOtpCode}`, 200),
        text: `Mã xác thực đăng ký tài khoản của bạn là: ${safeOtpCode}. Mã này có hiệu lực trong 10 phút.`,
        html: htmlContent,
      });
      logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email kích hoạt tài khoản");
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email kích hoạt qua SMTP");
      throw new Error("Không thể gửi email xác thực lúc này. Vui lòng thử lại sau.");
    }
  } else {
    failClosedIfProductionMissingSmtp("sendRegistrationOtpEmail");
    logMailEvent(
      { simulated: true, type: "registration_otp", toEmail: safeToEmail, otpCode: safeOtpCode, ttlMinutes: 10 },
      "[MÔ PHỎNG EMAIL ĐĂNG KÝ] Đã gửi OTP kích hoạt tài khoản"
    );
    return { success: true, simulated: true };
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
  const mailTransporter = getTransporter();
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

  if (!mailTransporter) {
    logMailEvent(
      {
        simulated: true,
        type: "interview_invitation",
        toEmail: safeToEmail,
        companyName,
        jobTitle,
        interviewDate,
        location,
        subject: safeSubject,
      },
      "[MÔ PHỎNG EMAIL THƯ MỜI PHỎNG VẤN]"
    );
    return { success: true, simulated: true };
  }

  try {
    const mailOptions = {
      from: env.SMTP_FROM,
      to: safeToEmail,
      replyTo: safeReplyTo || undefined,
      subject: safeSubject,
      text: `Chào ${candidateName}, Công ty ${companyName} mời bạn tham gia phỏng vấn vị trí ${jobTitle}. Thời gian: ${interviewDate || "Thỏa thuận"}. Địa điểm: ${location || "Trao đổi qua email"}. Chi tiết: ${content}`,
      html: htmlContent,
    };
    attachInterviewCalendar(mailOptions, icsContent);

    const info = await mailTransporter.sendMail(mailOptions);
    logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi thư mời phỏng vấn");
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err, toEmail: safeToEmail }, "Lỗi gửi email thư mời phỏng vấn");
    throw new Error(
      env.NODE_ENV === "production"
        ? "Không thể gửi email thư mời phỏng vấn lúc này. Vui lòng thử lại sau."
        : "Không thể gửi email thư mời phỏng vấn lúc này: " + err.message
    );
  }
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
  const mailTransporter = getTransporter();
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

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        replyTo: safeReplyTo || undefined,
        subject: safeSubject,
        text: `Chào ${candidateName}, Công ty ${companyName} cảm ơn bạn đã ứng tuyển vị trí ${jobTitle}. Sau khi xem xét, rất tiếc hồ sơ của bạn chưa phù hợp ở thời điểm này: ${defaultReason}. Lời nhắn: ${note || ""}`,
        html: htmlContent,
      });
      logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email thông báo từ chối");
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email thông báo từ chối");
      return { success: false, error: err.message };
    }
  } else {
    logMailEvent(
      {
        simulated: true,
        type: "rejection",
        toEmail: safeToEmail,
        companyName,
        jobTitle,
        reason: defaultReason,
        note: note || "Không có",
        subject: safeSubject,
      },
      "[MÔ PHỎNG EMAIL THÔNG BÁO TỪ CHỐI CV]"
    );
    return { success: true, simulated: true };
  }
}

/**
 * Gửi email thông báo việc làm mới phù hợp (Job Alert)
 */
async function sendJobAlertEmail({ toEmail, alert, job, companyName }) {
  const mailTransporter = getTransporter();
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeTitle = job.title || "Việc làm IT mới";
  const salaryDisplay = formatSalary(job.salaryMin, job.salaryMax);
  const cityDisplay = job.city ? getCityLabel(job.city) : "Toàn quốc";
  const positionDisplay = job.position ? getPositionLabel(job.position) : "Tất cả cấp bậc";

  const appUrl = safeUrl(env.APP_URL) || env.APP_URL;
  const cleanAppUrl = appUrl.replace(/\/+$/, "");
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

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        subject: sanitizeSingleLine(`[VN.ITJobs] Việc làm IT mới: ${safeTitle} - ${companyName || ""}`, 200),
        html: htmlContent,
      });
      logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi Job Alert");
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi Job Alert");
      return { success: false, error: err.message };
    }
  } else {
    logMailEvent(
      {
        simulated: true,
        type: "job_alert",
        toEmail: safeToEmail,
        jobTitle: safeTitle,
        companyName,
        salaryDisplay,
        jobUrl,
      },
      "[MÔ PHỎNG JOB ALERT EMAIL]"
    );
    return { success: true, simulated: true };
  }
}

/**
 * Gửi email tổng hợp nhiều việc làm mới phù hợp (Job Alert Digest cho daily/weekly)
 */
async function sendJobAlertDigestEmail({ toEmail, alert, jobs = [], frequency = "daily" }) {
  const mailTransporter = getTransporter();
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const appUrl = safeUrl(env.APP_URL) || env.APP_URL;
  const cleanAppUrl = String(appUrl || "").replace(/\/+$/, "");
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

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        subject,
        html: htmlContent,
      });
      logMailEvent(
        { toEmail: safeToEmail, frequency, jobsCount: formattedJobs.length, messageId: info.messageId },
        "Đã gửi Job Alert Digest"
      );
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail, frequency }, "Lỗi gửi Job Alert Digest");
      return { success: false, error: err.message };
    }
  }

  logMailEvent(
    {
      simulated: true,
      type: "job_alert_digest",
      frequency,
      toEmail: safeToEmail,
      jobsCount: formattedJobs.length,
      subject,
    },
    "[MÔ PHỎNG JOB ALERT DIGEST EMAIL]"
  );
  return { success: true, simulated: true };
}

/**
 * Gửi email cảnh báo bảo mật khi tài khoản đăng nhập trên thiết bị mới
 */
async function sendSecurityAlertEmail({ toEmail, fullName, userType, ip, userAgent, loginTime }) {
  const mailTransporter = getTransporter();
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

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        subject: sanitizeSingleLine(
          `[Cảnh báo bảo mật VN.ITJobs] Phát hiện đăng nhập mới cho tài khoản ${fullName || safeToEmail}`,
          200
        ),
        html: htmlContent,
      });
      logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email cảnh báo đăng nhập");
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email cảnh báo bảo mật");
      return { success: false, error: err.message };
    }
  } else {
    logMailEvent(
      {
        simulated: true,
        type: "security_alert",
        toEmail: safeToEmail,
        fullName,
        roleTitle,
        ip,
        userAgent,
        formattedTime,
      },
      "[MÔ PHỎNG EMAIL CẢNH BÁO BẢO MẬT]"
    );
    return { success: true, simulated: true };
  }
}

/**
 * Gửi mã OTP xác thực 2 bước (2FA) khi Admin đăng nhập
 */
async function sendAdmin2faOtpEmail(toEmail, otpCode, adminName) {
  const mailTransporter = getTransporter();
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const safeOtpCode = sanitizeSingleLine(otpCode, 20);
  const htmlContent = buildAdmin2faOtpEmailHtml({ adminName, safeToEmail, safeOtpCode });

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: env.SMTP_FROM,
        to: safeToEmail,
        subject: sanitizeSingleLine(`[VN.ITJobs Admin] Mã xác thực 2 bước (2FA): ${safeOtpCode}`, 200),
        html: htmlContent,
      });
      logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi mã 2FA tới Admin");
      return { success: true, messageId: info.messageId };
    } catch (err) {
      logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi mã 2FA Admin");
      return { success: false, error: err.message };
    }
  } else {
    failClosedIfProductionMissingSmtp("sendAdmin2faOtpEmail");
    logMailEvent(
      { simulated: true, type: "admin_2fa_otp", toEmail: safeToEmail, otpCode: safeOtpCode, ttlMinutes: 5 },
      "[MÔ PHỎNG 2FA ADMIN OTP] Đã gửi mã 2FA quản trị viên"
    );
    return { success: true, simulated: true };
  }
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
  const mailTransporter = getTransporter();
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

  if (!mailTransporter) {
    logMailEvent(
      { simulated: true, type: "interview_cancelled", toEmail: safeToEmail, companyName, jobTitle, cancelReason },
      "[MÔ PHỎNG EMAIL HỦY LỊCH PHỎNG VẤN]"
    );
    return { success: true, simulated: true };
  }

  try {
    const mailOptions = {
      from: env.SMTP_FROM,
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
    const info = await mailTransporter.sendMail(mailOptions);
    logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email hủy lịch phỏng vấn");
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email hủy lịch phỏng vấn");
    return { success: false, error: err.message };
  }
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
  const mailTransporter = getTransporter();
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

  if (!mailTransporter) {
    logMailEvent(
      { simulated: true, type: "offer_letter", toEmail: safeToEmail, companyName, jobTitle, salary, onboardingDate },
      "[MÔ PHỎNG EMAIL OFFER LETTER]"
    );
    return { success: true, simulated: true };
  }

  try {
    const info = await mailTransporter.sendMail({
      from: env.SMTP_FROM,
      to: safeToEmail,
      replyTo: safeReplyTo || undefined,
      subject: safeSubject,
      text: `Chúc mừng ${candidateName}! Công ty ${companyName} gửi đề nghị tuyển dụng vị trí ${jobTitle}. Mức lương: ${salary || "Trao đổi"}. Ngày nhận việc: ${onboardingDate || "Trao đổi"}. Ghi chú: ${note || ""}`,
      html: htmlContent,
    });
    logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email Offer Letter");
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email Offer Letter");
    return { success: false, error: err.message };
  }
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
  const mailTransporter = getTransporter();
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const statusTitle = EMPLOYER_STATUS_SUBJECTS[status] || "Cập nhật trạng thái tài khoản Nhà tuyển dụng";
  const safeSubject = sanitizeSingleLine(`[VN.ITJobs] ${statusTitle} - ${companyName || ""}`, 200);
  const htmlContent = buildEmployerStatusEmailHtml({ companyName, status, reason });

  if (!mailTransporter) {
    logMailEvent(
      { simulated: true, type: "employer_status", status, toEmail: safeToEmail, companyName, reason },
      "[MÔ PHỎNG EMAIL TRẠNG THÁI NTD]"
    );
    return { success: true, simulated: true };
  }

  try {
    const info = await mailTransporter.sendMail({
      from: env.SMTP_FROM,
      to: safeToEmail,
      subject: safeSubject,
      text: `${statusTitle} cho ${companyName || "doanh nghiệp"}. ${reason ? `Lý do: ${reason}` : ""}`,
      html: htmlContent,
    });
    logMailEvent({ toEmail: safeToEmail, status, messageId: info.messageId }, "Đã gửi email trạng thái NTD");
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err: err.message, toEmail: safeToEmail, status }, "Lỗi gửi email trạng thái NTD");
    return { success: false, error: err.message };
  }
}

/**
 * Gửi email chào mừng cho tài khoản Admin mới được Superadmin tạo
 */
async function sendAdminWelcomeEmail({ toEmail, fullName, role, adminPath, createdByName }) {
  const mailTransporter = getTransporter();
  const safeToEmail = sanitizeEmailHeader(toEmail);
  const cleanAppUrl = String(safeUrl(env.APP_URL) || env.APP_URL || "").replace(/\/+$/, "");
  const resolvedAdminPath = String(adminPath || env.ADMIN_PATH || "admin").replace(/^\/+|\/+$/g, "");
  const adminLoginUrl = `${cleanAppUrl}/${resolvedAdminPath}/login`;
  const safeSubject = sanitizeSingleLine(`[VN.ITJobs Admin] Tài khoản quản trị viên của bạn đã sẵn sàng`, 200);
  const htmlContent = buildAdminWelcomeEmailHtml({
    fullName,
    safeToEmail,
    role,
    adminLoginUrl,
    createdByName,
  });

  if (!mailTransporter) {
    logMailEvent(
      { simulated: true, type: "admin_welcome", toEmail: safeToEmail, fullName, role },
      "[MÔ PHỎNG EMAIL CHÀO MỪNG ADMIN]"
    );
    return { success: true, simulated: true };
  }

  try {
    const info = await mailTransporter.sendMail({
      from: env.SMTP_FROM,
      to: safeToEmail,
      subject: safeSubject,
      text: `Chào ${fullName || safeToEmail}, tài khoản quản trị viên VN.ITJobs của bạn đã được tạo. Đăng nhập tại: ${adminLoginUrl}`,
      html: htmlContent,
    });
    logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email chào mừng Admin");
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email chào mừng Admin");
    return { success: false, error: err.message };
  }
}

/**
 * Gửi email mời thành viên HR mới gia nhập đội ngũ tuyển dụng công ty
 */
async function sendEmployerTeamInviteEmail({ toEmail, fullName, companyName, role, invitedByName }) {
  const mailTransporter = getTransporter();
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

  if (!mailTransporter) {
    logMailEvent(
      { simulated: true, type: "employer_team_invite", toEmail: safeToEmail, companyName, role },
      "[MÔ PHỎNG EMAIL MỜI THÀNH VIÊN HR]"
    );
    return { success: true, simulated: true };
  }

  try {
    const info = await mailTransporter.sendMail({
      from: env.SMTP_FROM,
      to: safeToEmail,
      subject: safeSubject,
      text: `Chào ${fullName || safeToEmail}, bạn đã được thêm vào đội ngũ tuyển dụng của ${companyName} trên VN.ITJobs.`,
      html: htmlContent,
    });
    logMailEvent({ toEmail: safeToEmail, messageId: info.messageId }, "Đã gửi email mời thành viên HR");
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error({ err: err.message, toEmail: safeToEmail }, "Lỗi gửi email mời thành viên HR");
    return { success: false, error: err.message };
  }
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
