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
  buildRejectionEmailHtml,
  buildJobAlertEmailHtml,
  buildJobAlertDigestEmailHtml,
  buildSecurityAlertEmailHtml,
  buildAdmin2faOtpEmailHtml,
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

function attachInterviewCalendar(mailOptions, icsContent) {
  if (!icsContent) return;
  mailOptions.attachments = [
    {
      filename: "interview-invitation.ics",
      content: icsContent,
      contentType: "text/calendar; charset=utf-8; method=REQUEST",
    },
  ];
  mailOptions.icalEvent = {
    filename: "interview-invitation.ics",
    method: "REQUEST",
    content: icsContent,
  };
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

module.exports = {
  sendOtpEmail,
  sendRegistrationOtpEmail,
  sendInterviewInvitationEmail,
  sendRejectionEmail,
  sendJobAlertEmail,
  sendJobAlertDigestEmail,
  sendSecurityAlertEmail,
  sendAdmin2faOtpEmail,
};
