// src/services/mail/emailTemplates.js
const env = require("../../config/env");
const { escapeHtml } = require("../../utils/securityHelpers");

const APP_BASE_URL = String(env.APP_URL || "").replace(/\/+$/, "");
const DEFAULT_FOOTER_HTML = "© 2026 VN.ITJobs. Mọi quyền được bảo lưu.";

/**
 * Shared branded wrapper for standard VN.ITJobs transactional emails.
 */
function renderBrandedEmailLayout({
  maxWidth = 600,
  borderColor = "#E0E0E0",
  headerTitleSize = 24,
  headerTitleExtraStyle = " letter-spacing: 1px;",
  subtitle = "Cổng thông tin việc làm IT hàng đầu Việt Nam",
  subtitleColor = "#A6A6A6",
  subtitleSize = 13,
  subtitleExtraStyle = "",
  bodyPadding = "28px 24px",
  bodyHtml,
  footerBg = "#F7F7F7",
  footerPadding = "16px",
  footerColor = "#888888",
  footerSize = 12,
  footerHtml = DEFAULT_FOOTER_HTML,
}) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: ${maxWidth}px; margin: 0 auto; border: 1px solid ${borderColor}; border-radius: 8px; overflow: hidden; background-color: #ffffff;">
      <div style="background-color: #000071; padding: 24px; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: ${headerTitleSize}px; font-weight: bold;${headerTitleExtraStyle}">VN.ITJobs</h1>
        <p style="color: ${subtitleColor}; margin: 6px 0 0; font-size: ${subtitleSize}px;${subtitleExtraStyle}">${subtitle}</p>
      </div>
      <div style="padding: ${bodyPadding}; background-color: #ffffff;">
        ${bodyHtml}
      </div>
      <div style="background-color: ${footerBg}; padding: ${footerPadding}; text-align: center; color: ${footerColor}; font-size: ${footerSize}px;">
        ${footerHtml}
      </div>
    </div>
  `;
}

/**
 * Shared card layout for security-sensitive notifications (login alerts, admin 2FA).
 */
function renderSecurityEmailLayout({ headerHtml, subtitle, bodyHtml, footerText }) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #E5E7EB; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 24px;">
        ${headerHtml}
        <p style="color: #6B7280; font-size: 14px; margin-top: 4px;">${subtitle}</p>
      </div>
      ${bodyHtml}
      <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 24px 0;" />
      <p style="color: #9CA3AF; font-size: 12px; text-align: center; margin: 0;">
        ${footerText}
      </p>
    </div>
  `;
}

/**
 * Convert plain multiline text into escaped HTML paragraphs / line breaks.
 */
function formatMultilineParagraphs(text, textColor = "#333333") {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) =>
      line.trim()
        ? `<p style="margin: 0 0 10px 0; line-height: 1.6; color: ${textColor};">${escapeHtml(line)}</p>`
        : `<br/>`
    )
    .join("");
}

function buildOtpEmailHtml({ roleName, safeToEmail, safeOtpCode }) {
  const bodyHtml = `
    <h2 style="color: #121212; font-size: 18px; margin-top: 0;">Yêu cầu đặt lại mật khẩu (${escapeHtml(roleName)})</h2>
    <p style="color: #555555; font-size: 14px; line-height: 1.6;">
      Chào bạn, chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản liên kết với địa chỉ email: <strong>${escapeHtml(safeToEmail)}</strong>.
    </p>
    <p style="color: #555555; font-size: 14px; line-height: 1.6;">
      Dưới đây là mã xác thực OTP của bạn:
    </p>
    <div style="text-align: center; margin: 28px 0;">
      <span style="display: inline-block; background-color: #F0F7FF; border: 2px dashed #0088FF; color: #000071; font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 14px 28px; border-radius: 8px;">
        ${escapeHtml(safeOtpCode)}
      </span>
    </div>
    <p style="color: #777777; font-size: 13px; line-height: 1.5;">
      ⏱️ Mã OTP này có hiệu lực trong vòng <strong>10 phút</strong>. Vì lý do an toàn, vui lòng <strong>không chia sẻ</strong> mã này cho bất kỳ ai.
    </p>
    <p style="color: #999999; font-size: 12px; margin-top: 24px; border-top: 1px solid #EEEEEE; padding-top: 16px;">
      Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này. Tài khoản của bạn vẫn an toàn.
    </p>
  `;

  return renderBrandedEmailLayout({
    maxWidth: 580,
    headerTitleSize: 26,
    subtitleSize: 14,
    bodyPadding: "30px",
    bodyHtml,
  });
}

function buildRegistrationOtpEmailHtml({ roleName, safeToEmail, safeOtpCode }) {
  const bodyHtml = `
    <h2 style="color: #121212; font-size: 18px; margin-top: 0;">Xác thực kích hoạt tài khoản (${escapeHtml(roleName)})</h2>
    <p style="color: #555555; font-size: 14px; line-height: 1.6;">
      Chào mừng bạn đến với <strong>VN.ITJobs</strong>! Cảm ơn bạn đã đăng ký tài khoản với email: <strong>${escapeHtml(safeToEmail)}</strong>.
    </p>
    <p style="color: #555555; font-size: 14px; line-height: 1.6;">
      Để xác thực bạn là chủ sở hữu hợp pháp của hòm thư này và kích hoạt tài khoản, vui lòng sử dụng mã xác thực OTP sau:
    </p>
    <div style="text-align: center; margin: 28px 0;">
      <span style="display: inline-block; background-color: #EBF8FF; border: 2px dashed #0088FF; color: #000071; font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 14px 28px; border-radius: 8px;">
        ${escapeHtml(safeOtpCode)}
      </span>
    </div>
    <p style="color: #777777; font-size: 13px; line-height: 1.5;">
      ⏱️ Mã OTP này có hiệu lực trong vòng <strong>10 phút</strong>. Nếu bạn không tạo tài khoản này, vui lòng bỏ qua email này.
    </p>
  `;

  return renderBrandedEmailLayout({
    maxWidth: 580,
    headerTitleSize: 26,
    subtitleSize: 14,
    bodyPadding: "30px",
    bodyHtml,
  });
}

function buildInterviewInvitationEmailHtml({
  jobTitle,
  candidateName,
  companyName,
  interviewDate,
  location,
  safeReplyTo,
  contactPhone,
  content,
}) {
  const escJobTitle = escapeHtml(jobTitle || "");
  const escCandidateName = escapeHtml(candidateName || "");
  const escCompanyName = escapeHtml(companyName || "");
  const escInterviewDate = escapeHtml(interviewDate || "");
  const escLocation = escapeHtml(location || "");
  const escReplyTo = escapeHtml(safeReplyTo);
  const escContactPhone = escapeHtml(contactPhone || "");
  const mailtoSubject = encodeURIComponent(`Re: [Phản hồi phỏng vấn] ${jobTitle || ""} - ${candidateName || ""}`);
  const formattedContent = formatMultilineParagraphs(content, "#333333");

  const bodyHtml = `
    <div style="display: inline-block; background-color: #E8F5E9; color: #2E7D32; font-size: 12px; font-weight: bold; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
      🎉 HỒ SƠ ĐÃ ĐƯỢC DUYỆT PHÙ HỢP
    </div>
    <h2 style="color: #121212; font-size: 19px; margin: 0 0 16px 0;">Thư Mời Phỏng Vấn: ${escJobTitle}</h2>
    <p style="color: #555555; font-size: 14px; line-height: 1.5; margin-bottom: 20px;">
      Kính gửi bạn <strong>${escCandidateName}</strong>,<br/>
      Công ty <strong>${escCompanyName}</strong> đã xem xét hồ sơ ứng tuyển của bạn trên VN.ITJobs và trân trọng gửi lời mời tham dự buổi phỏng vấn.
    </p>

    <!-- Chi tiết lịch hẹn -->
    <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; padding: 16px; margin-bottom: 24px;">
      <h3 style="margin: 0 0 12px 0; font-size: 14px; color: #1E293B; text-transform: uppercase; letter-spacing: 0.5px;">THÔNG TIN PHỎNG VẤN</h3>
      ${escInterviewDate ? `<div style="margin-bottom: 8px; font-size: 14px; color: #334155;"><strong>⏱️ Thời gian:</strong> ${escInterviewDate}</div>` : ""}
      ${escLocation ? `<div style="margin-bottom: 8px; font-size: 14px; color: #334155;"><strong>📍 Hình thức / Địa điểm:</strong> ${escLocation}</div>` : ""}
      ${escReplyTo ? `<div style="margin-bottom: 8px; font-size: 14px; color: #334155;"><strong>📧 Email Nhà tuyển dụng:</strong> <a href="mailto:${encodeURIComponent(safeReplyTo)}" style="color: #0088FF; text-decoration: none;">${escReplyTo}</a></div>` : ""}
      ${escContactPhone ? `<div style="margin-bottom: 4px; font-size: 14px; color: #334155;"><strong>📞 Số điện thoại liên hệ:</strong> ${escContactPhone}</div>` : ""}
    </div>

    <!-- Lời nhắn từ NTD -->
    <div style="background-color: #ffffff; border-left: 4px solid #0088FF; padding: 12px 16px; margin-bottom: 24px;">
      <h4 style="margin: 0 0 10px 0; font-size: 13px; color: #0088FF; text-transform: uppercase;">Lời nhắn từ Nhà tuyển dụng:</h4>
      ${formattedContent}
    </div>

    <div style="text-align: center; margin: 28px 0 10px;">
      <a href="mailto:${encodeURIComponent(safeReplyTo)}?subject=${mailtoSubject}" style="display: inline-block; background-color: #0088FF; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
        ✉️ Trả Lời Email Nhà Tuyển Dụng
      </a>
    </div>
    <p style="text-align: center; font-size: 12px; color: #888888; margin-top: 8px;">
      Bạn có thể bấm trả lời trực tiếp email này hoặc gọi hotline của nhà tuyển dụng.
    </p>
  `;

  return renderBrandedEmailLayout({
    bodyHtml,
    footerHtml: `Thư mời được gửi từ <strong>${escCompanyName}</strong> thông qua cổng tuyển dụng <strong>VN.ITJobs</strong>.<br/>${DEFAULT_FOOTER_HTML}`,
  });
}

function buildRejectionEmailHtml({ jobTitle, candidateName, companyName, reason, note }) {
  const escJobTitle = escapeHtml(jobTitle || "");
  const escCandidateName = escapeHtml(candidateName || "");
  const escCompanyName = escapeHtml(companyName || "");
  const escReason = escapeHtml(reason);
  const formattedNote = note ? formatMultilineParagraphs(note, "#475569") : "";

  const bodyHtml = `
    <div style="display: inline-block; background-color: #FEE2E2; color: #991B1B; font-size: 12px; font-weight: bold; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
      📋 THÔNG BÁO KẾT QUẢ ỨNG TUYỂN
    </div>
    <h2 style="color: #121212; font-size: 19px; margin: 0 0 16px 0;">Kết Quả Ứng Tuyển: ${escJobTitle}</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 20px;">
      Kính gửi bạn <strong>${escCandidateName}</strong>,<br/>
      Lời đầu tiên, Ban Tuyển dụng công ty <strong>${escCompanyName}</strong> chân thành cảm ơn bạn đã quan tâm và dành thời gian gửi hồ sơ ứng tuyển cho vị trí <strong>${escJobTitle}</strong>.
    </p>

    <!-- Lý do từ chối -->
    <div style="background-color: #FFF5F5; border-left: 4px solid #EF4444; border-radius: 4px; padding: 14px 16px; margin-bottom: 20px;">
      <h4 style="margin: 0 0 8px 0; font-size: 13px; color: #991B1B; text-transform: uppercase; letter-spacing: 0.5px;">Phản hồi từ Nhà tuyển dụng:</h4>
      <div style="font-size: 14px; color: #7F1D1D; font-weight: 600; margin-bottom: ${note ? "8px" : "0"};">
        • Lý do: ${escReason}
      </div>
      ${formattedNote ? `<div style="font-size: 13px; color: #475569; font-style: italic; border-top: 1px dashed #FECACA; padding-top: 8px; margin-top: 8px;">${formattedNote}</div>` : ""}
    </div>

    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 20px;">
      Mặc dù rất tiếc vì chưa thể đồng hành cùng bạn ở vị trí này tại thời điểm hiện tại, chúng tôi xin phép được lưu lại hồ sơ của bạn trong hệ thống cơ sở dữ liệu nhân tài. Khi có cơ hội và dự án mới phù hợp hơn với định hướng của bạn, chúng tôi sẽ chủ động liên hệ lại.
    </p>

    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 24px;">
      Chúc bạn luôn dồi dào sức khỏe, may mắn và sớm tìm được cơ hội nghề nghiệp ưng ý trên con đường sự nghiệp!
    </p>

    <div style="text-align: center; margin: 24px 0 10px;">
      <a href="${escapeHtml(APP_BASE_URL)}/search" style="display: inline-block; background-color: #0088FF; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
        🔍 Khám Phá Các Cơ Hội IT Khác
      </a>
    </div>
  `;

  return renderBrandedEmailLayout({
    bodyHtml,
    footerHtml: `Thông báo được gửi từ <strong>${escCompanyName}</strong> thông qua cổng tuyển dụng <strong>VN.ITJobs</strong>.<br/>${DEFAULT_FOOTER_HTML}`,
  });
}

function buildJobAlertEmailHtml({
  safeTitle,
  companyName,
  salaryDisplay,
  cityDisplay,
  positionDisplay,
  jobUrl,
  unsubUrl,
}) {
  const bodyHtml = `
    <p style="color: #334155; font-size: 14px; margin-top: 0;">
      Xin chào! Chúng tôi vừa tìm thấy một vị trí công việc mới phù hợp với cài đặt thông báo của bạn:
    </p>

    <div style="background-color: #F8FAFC; border: 1px solid #CBD5E1; border-left: 4px solid #0088FF; border-radius: 6px; padding: 18px; margin: 20px 0;">
      <h2 style="font-size: 17px; font-weight: bold; margin: 0 0 8px; color: #000071;">
        <a href="${escapeHtml(jobUrl)}" style="color: #000071; text-decoration: none;">${escapeHtml(safeTitle)}</a>
      </h2>
      <div style="font-size: 14px; color: #475569; font-weight: 600; margin-bottom: 6px;">
        🏢 ${escapeHtml(companyName || "Công ty công nghệ hàng đầu")}
      </div>
      <div style="font-size: 14px; color: #EA1E30; font-weight: bold; margin-bottom: 8px;">
        💰 Mức lương: ${escapeHtml(salaryDisplay)}
      </div>
      <div style="font-size: 13px; color: #64748B;">
        📍 Khu vực: ${escapeHtml(cityDisplay)} • Cấp bậc: ${escapeHtml(positionDisplay)}
      </div>
    </div>

    <div style="text-align: center; margin: 24px 0 16px;">
      <a href="${escapeHtml(jobUrl)}" style="display: inline-block; background-color: #0088FF; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-size: 14px;">
        👉 Xem Chi Tiết & Ứng Tuyển Ngay
      </a>
    </div>

    <p style="color: #94A3B8; font-size: 12px; margin-top: 24px; border-top: 1px solid #E2E8F0; padding-top: 14px; text-align: center;">
      Bạn nhận được email này vì đã đăng ký thông báo việc làm trên VN.ITJobs.<br/>
      Nếu không muốn nhận thông báo này nữa, bạn có thể <a href="${escapeHtml(unsubUrl)}" style="color: #0088FF; text-decoration: underline;">hủy đăng ký tại đây</a> bất kỳ lúc nào.
    </p>
  `;

  return renderBrandedEmailLayout({
    borderColor: "#E2E8F0",
    headerTitleExtraStyle: "",
    subtitle: "Thông Báo Việc Làm Mới Dành Cho Bạn 🔔",
    subtitleColor: "#9FDB7C",
    subtitleExtraStyle: " font-weight: 600;",
    bodyPadding: "24px",
    bodyHtml,
    footerBg: "#F1F5F9",
    footerPadding: "14px",
    footerColor: "#64748B",
    footerSize: 11,
    footerHtml: "© 2026 VN.ITJobs. Nền tảng tuyển dụng IT hàng đầu Việt Nam.",
  });
}

function renderDigestJobCard(item) {
  const title = escapeHtml(item.title || "Việc làm IT mới");
  const company = escapeHtml(item.companyName || "Công ty công nghệ hàng đầu");
  const salary = escapeHtml(item.salaryDisplay || "Thương lượng");
  const city = escapeHtml(item.cityDisplay || "Toàn quốc");
  const position = escapeHtml(item.positionDisplay || "Tất cả cấp bậc");
  const url = escapeHtml(item.jobUrl || `${APP_BASE_URL}/search`);

  return `
    <div style="background-color: #F8FAFC; border: 1px solid #CBD5E1; border-left: 4px solid #0088FF; border-radius: 6px; padding: 14px 16px; margin-bottom: 12px;">
      <h3 style="font-size: 15px; font-weight: bold; margin: 0 0 6px; color: #000071;">
        <a href="${url}" style="color: #000071; text-decoration: none;">${title}</a>
      </h3>
      <div style="font-size: 13px; color: #475569; font-weight: 600; margin-bottom: 4px;">
        🏢 ${company}
      </div>
      <div style="font-size: 13px; color: #EA1E30; font-weight: bold; margin-bottom: 4px;">
        💰 ${salary}
      </div>
      <div style="font-size: 12px; color: #64748B;">
        📍 ${city} • ${position}
      </div>
    </div>
  `;
}

function buildJobAlertDigestEmailHtml({ jobs = [], frequency = "daily", alert = {}, unsubUrl = "" }) {
  const safeJobs = Array.isArray(jobs) ? jobs : [];
  const freqLabel = frequency === "weekly" ? "hàng tuần" : "hàng ngày";
  const keywordHint = alert && alert.keyword ? ` cho từ khóa <strong>${escapeHtml(alert.keyword)}</strong>` : "";
  const cardsHtml = safeJobs.map(renderDigestJobCard).join("");
  const searchUrl = `${APP_BASE_URL}/search`;

  const bodyHtml = `
    <p style="color: #334155; font-size: 14px; margin-top: 0; line-height: 1.6;">
      Xin chào! Dưới đây là bản tổng hợp ${escapeHtml(freqLabel)} gồm <strong>${safeJobs.length} việc làm IT mới</strong> phù hợp với tiêu chí của bạn${keywordHint}:
    </p>

    <div style="margin: 18px 0;">
      ${cardsHtml}
    </div>

    <div style="text-align: center; margin: 24px 0 16px;">
      <a href="${escapeHtml(searchUrl)}" style="display: inline-block; background-color: #0088FF; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 26px; border-radius: 6px; font-size: 14px;">
        🔍 Xem Thêm Việc Làm IT Trên VN.ITJobs
      </a>
    </div>

    <p style="color: #94A3B8; font-size: 12px; margin-top: 24px; border-top: 1px solid #E2E8F0; padding-top: 14px; text-align: center;">
      Bạn nhận được bản tin tổng hợp ${escapeHtml(freqLabel)} này vì đã đăng ký Job Alert trên VN.ITJobs.<br/>
      Nếu không muốn nhận thông báo này nữa, bạn có thể <a href="${escapeHtml(unsubUrl)}" style="color: #0088FF; text-decoration: underline;">hủy đăng ký tại đây</a> bất kỳ lúc nào.
    </p>
  `;

  return renderBrandedEmailLayout({
    borderColor: "#E2E8F0",
    headerTitleExtraStyle: "",
    subtitle: `Tổng Hợp Việc Làm IT Mới (${frequency === "weekly" ? "Hàng Tuần" : "Hàng Ngày"}) 🔔`,
    subtitleColor: "#9FDB7C",
    subtitleExtraStyle: " font-weight: 600;",
    bodyPadding: "24px",
    bodyHtml,
    footerBg: "#F1F5F9",
    footerPadding: "14px",
    footerColor: "#64748B",
    footerSize: 11,
    footerHtml: "© 2026 VN.ITJobs. Nền tảng tuyển dụng IT hàng đầu Việt Nam.",
  });
}

function buildSecurityAlertEmailHtml({ fullName, safeToEmail, roleTitle, formattedTime, ip, userAgent }) {
  const escName = escapeHtml(fullName || safeToEmail);
  const escIp = escapeHtml(String(ip || "Không xác định").slice(0, 100));
  const escUa = escapeHtml(String(userAgent || "Không xác định").slice(0, 300));

  const bodyHtml = `
    <div style="background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 14px 18px; border-radius: 4px; margin-bottom: 20px;">
      <h3 style="color: #92400E; margin: 0 0 6px 0; font-size: 16px;">⚠️ Cảnh báo bảo mật: Phát hiện đăng nhập từ thiết bị mới</h3>
      <p style="color: #78350F; margin: 0; font-size: 13px;">Phiên làm việc trên các thiết bị cũ đã tự động bị vô hiệu hóa để bảo vệ an toàn cho tài khoản của bạn.</p>
    </div>
    <p style="color: #374151; font-size: 14px; line-height: 1.6;">
      Xin chào <strong>${escName}</strong>,
    </p>
    <p style="color: #374151; font-size: 14px; line-height: 1.6;">
      Tài khoản ${escapeHtml(roleTitle)} của bạn trên hệ thống <strong>VN.ITJobs</strong> vừa được đăng nhập thành công với thông tin sau:
    </p>
    <div style="background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 6px; padding: 16px; margin: 18px 0; font-size: 13.5px; line-height: 1.8;">
      <div>⏰ <strong>Thời gian:</strong> ${escapeHtml(formattedTime)} (Giờ Việt Nam)</div>
      <div>🌐 <strong>Địa chỉ IP:</strong> <code style="background-color: #E5E7EB; padding: 2px 6px; border-radius: 4px;">${escIp}</code></div>
      <div>💻 <strong>Thiết bị / Trình duyệt:</strong> ${escUa}</div>
    </div>
    <p style="color: #EF4444; font-size: 13.5px; font-weight: bold; line-height: 1.6;">
      Nếu đây KHÔNG PHẢI là bạn, rất có thể mật khẩu tài khoản của bạn đã bị lộ. Vui lòng đăng nhập lại và thực hiện ĐỔI MẬT KHẨU ngay lập tức để bảo vệ tài khoản!
    </p>
  `;

  return renderSecurityEmailLayout({
    headerHtml: `<h2 style="color: #000065; margin: 0; font-size: 24px;">VN.<span style="color: #0088FF;">ITJobs</span></h2>`,
    subtitle: "Nền tảng tuyển dụng IT hàng đầu Việt Nam",
    bodyHtml,
    footerText: "Email này được gửi tự động từ hệ thống bảo mật VN.ITJobs. Vui lòng không trả lời email này.",
  });
}

function buildAdmin2faOtpEmailHtml({ adminName, safeToEmail, safeOtpCode }) {
  const escAdminName = escapeHtml(adminName || safeToEmail);

  const bodyHtml = `
    <p style="color: #374151; font-size: 15px; line-height: 1.6;">
      Xin chào Quản trị viên <strong>${escAdminName}</strong>,
    </p>
    <p style="color: #374151; font-size: 14px; line-height: 1.6;">
      Bạn vừa yêu cầu đăng nhập vào Bảng điều khiển Quản trị viên <strong>VN.ITJobs</strong>. Dưới đây là mã xác thực 2 bước (2FA) của bạn:
    </p>
    <div style="text-align: center; margin: 28px 0;">
      <span style="display: inline-block; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #000065; background-color: #EEF2FF; border: 2px dashed #6366F1; padding: 12px 28px; border-radius: 8px;">
        ${escapeHtml(safeOtpCode)}
      </span>
    </div>
    <div style="background-color: #FEF2F2; border-left: 4px solid #EF4444; padding: 12px 16px; border-radius: 4px; font-size: 13px; color: #991B1B; margin-bottom: 18px;">
      ⚠️ <strong>Lưu ý bảo mật tối cao:</strong> Mã xác thực có hiệu lực trong vòng <strong>5 phút</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai. Nếu bạn không yêu cầu đăng nhập, vui lòng đổi mật khẩu ngay lập tức.
    </div>
  `;

  return renderSecurityEmailLayout({
    headerHtml: `<h2 style="color: #000065; margin: 0; font-size: 24px;">VN.<span style="color: #0088FF;">ITJobs</span> <span style="font-size: 13px; background-color: #0088FF; color: white; padding: 2px 8px; border-radius: 4px;">ADMIN</span></h2>`,
    subtitle: "Hệ thống Quản trị viên An toàn Cấp cao",
    bodyHtml,
    footerText: "Email này được gửi tự động từ hệ thống bảo mật Admin VN.ITJobs.",
  });
}

function buildInterviewCancelledEmailHtml({
  jobTitle,
  candidateName,
  companyName,
  interviewDate,
  location,
  cancelReason,
  safeReplyTo,
}) {
  const escJobTitle = escapeHtml(jobTitle || "");
  const escCandidateName = escapeHtml(candidateName || "");
  const escCompanyName = escapeHtml(companyName || "");
  const escInterviewDate = escapeHtml(interviewDate || "");
  const escLocation = escapeHtml(location || "");
  const escReplyTo = escapeHtml(safeReplyTo || "");
  const formattedReason = formatMultilineParagraphs(cancelReason || "Nhà tuyển dụng đã hủy lịch hẹn.", "#7F1D1D");

  const bodyHtml = `
    <div style="display: inline-block; background-color: #FEE2E2; color: #991B1B; font-size: 12px; font-weight: bold; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
      ⚠️ THÔNG BÁO HỦY LỊCH PHỎNG VẤN
    </div>
    <h2 style="color: #121212; font-size: 19px; margin: 0 0 16px 0;">Hủy Lịch Phỏng Vấn: ${escJobTitle}</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 18px;">
      Kính gửi bạn <strong>${escCandidateName}</strong>,<br/>
      Công ty <strong>${escCompanyName}</strong> xin thông báo lịch phỏng vấn trước đó của bạn cho vị trí <strong>${escJobTitle}</strong> đã được hủy.
    </p>
    <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; padding: 14px 16px; margin-bottom: 18px;">
      ${escInterviewDate ? `<div style="margin-bottom: 6px; font-size: 14px; color: #334155;"><strong>⏱️ Thời gian cũ:</strong> ${escInterviewDate}</div>` : ""}
      ${escLocation ? `<div style="margin-bottom: 6px; font-size: 14px; color: #334155;"><strong>📍 Hình thức / Địa điểm:</strong> ${escLocation}</div>` : ""}
      ${escReplyTo ? `<div style="font-size: 14px; color: #334155;"><strong>📧 Liên hệ HR:</strong> <a href="mailto:${encodeURIComponent(safeReplyTo)}" style="color: #0088FF; text-decoration: none;">${escReplyTo}</a></div>` : ""}
    </div>
    <div style="background-color: #FFF5F5; border-left: 4px solid #EF4444; border-radius: 4px; padding: 14px 16px; margin-bottom: 20px;">
      <h4 style="margin: 0 0 8px 0; font-size: 13px; color: #991B1B; text-transform: uppercase;">Lý do hủy lịch:</h4>
      ${formattedReason}
    </div>
    <p style="color: #64748B; font-size: 13px; line-height: 1.5; margin-bottom: 20px;">
      File lịch hủy (.ics) được đính kèm để cập nhật tự động trên Google Calendar / Outlook của bạn.
    </p>
    <div style="text-align: center; margin: 22px 0 8px;">
      <a href="${escapeHtml(APP_BASE_URL)}/candidate/applied-jobs" style="display: inline-block; background-color: #0088FF; color: #ffffff; font-weight: bold; text-decoration: none; padding: 11px 22px; border-radius: 6px; font-size: 14px;">
        Xem Hồ Sơ Ứng Tuyển
      </a>
    </div>
  `;

  return renderBrandedEmailLayout({
    bodyHtml,
    footerHtml: `Thông báo được gửi từ <strong>${escCompanyName}</strong> thông qua cổng tuyển dụng <strong>VN.ITJobs</strong>.<br/>${DEFAULT_FOOTER_HTML}`,
  });
}

function buildOfferLetterEmailHtml({
  jobTitle,
  candidateName,
  companyName,
  salary,
  onboardingDate,
  note,
  safeReplyTo,
}) {
  const escJobTitle = escapeHtml(jobTitle || "");
  const escCandidateName = escapeHtml(candidateName || "");
  const escCompanyName = escapeHtml(companyName || "");
  const escSalary = escapeHtml(salary || "");
  const escOnboardingDate = escapeHtml(onboardingDate || "");
  const escReplyTo = escapeHtml(safeReplyTo || "");
  const formattedNote = note ? formatMultilineParagraphs(note, "#334155") : "";

  const bodyHtml = `
    <div style="display: inline-block; background-color: #EEF2FF; color: #3730A3; font-size: 12px; font-weight: bold; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
      🎉 THƯ ĐỀ NGHỊ TUYỂN DỤNG (JOB OFFER)
    </div>
    <h2 style="color: #121212; font-size: 19px; margin: 0 0 16px 0;">Chúc Mừng! Đề Nghị Tuyển Dụng: ${escJobTitle}</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 18px;">
      Kính gửi bạn <strong>${escCandidateName}</strong>,<br/>
      Công ty <strong>${escCompanyName}</strong> trân trọng gửi tới bạn Thư Đề Nghị Tuyển Dụng (Offer) cho vị trí <strong>${escJobTitle}</strong>.
    </p>
    <div style="background-color: #F8FAFC; border: 1px solid #C7D2FE; border-left: 4px solid #4F46E5; border-radius: 6px; padding: 16px; margin-bottom: 20px;">
      <h3 style="margin: 0 0 10px 0; font-size: 13px; color: #312E81; text-transform: uppercase;">Chi tiết đề nghị (Offer)</h3>
      ${escSalary ? `<div style="margin-bottom: 8px; font-size: 14px; color: #1E293B;"><strong>💰 Mức lương đề nghị:</strong> ${escSalary}</div>` : ""}
      ${escOnboardingDate ? `<div style="margin-bottom: 8px; font-size: 14px; color: #1E293B;"><strong>📅 Ngày nhận việc dự kiến:</strong> ${escOnboardingDate}</div>` : ""}
      ${escReplyTo ? `<div style="margin-bottom: 4px; font-size: 14px; color: #1E293B;"><strong>📧 Email HR liên hệ:</strong> <a href="mailto:${encodeURIComponent(safeReplyTo)}" style="color: #0088FF; text-decoration: none;">${escReplyTo}</a></div>` : ""}
    </div>
    ${
      formattedNote
        ? `<div style="background-color: #ffffff; border-left: 4px solid #0088FF; padding: 12px 16px; margin-bottom: 20px;">
            <h4 style="margin: 0 0 8px 0; font-size: 13px; color: #0088FF; text-transform: uppercase;">Ghi chú &amp; phúc lợi đi kèm:</h4>
            ${formattedNote}
          </div>`
        : ""
    }
    <div style="text-align: center; margin: 24px 0 8px;">
      <a href="${escapeHtml(APP_BASE_URL)}/candidate/applied-jobs" style="display: inline-block; background-color: #4F46E5; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
        Phản Hồi Đề Nghị (Chấp Nhận / Từ Chối)
      </a>
    </div>
  `;

  return renderBrandedEmailLayout({
    bodyHtml,
    footerHtml: `Đề nghị tuyển dụng được gửi từ <strong>${escCompanyName}</strong> thông qua <strong>VN.ITJobs</strong>.<br/>${DEFAULT_FOOTER_HTML}`,
  });
}

const EMPLOYER_STATUS_META = {
  approved: {
    badgeBg: "#E8F5E9",
    badgeColor: "#2E7D32",
    badgeText: "✅ TÀI KHOẢN ĐÃ ĐƯỢC PHÊ DUYỆT",
    heading: "Chào mừng doanh nghiệp gia nhập VN.ITJobs!",
    intro: "Hồ sơ đăng ký Nhà tuyển dụng của doanh nghiệp đã được Quản trị viên phê duyệt thành công. Bạn có thể đăng tin tuyển dụng và tìm kiếm nhân tài IT ngay bây giờ.",
    ctaLabel: "Đăng Nhập & Đăng Tin Tuyển Dụng",
    ctaPath: "/employer/login",
    ctaBg: "#059669",
  },
  rejected: {
    badgeBg: "#FEF3C7",
    badgeColor: "#92400E",
    badgeText: "⚠️ TỪ CHỐI PHÊ DUYỆT ĐĂNG KÝ",
    heading: "Thông báo về yêu cầu đăng ký Nhà tuyển dụng",
    intro: "Rất tiếc, yêu cầu đăng ký tài khoản Nhà tuyển dụng của công ty bạn chưa được phê duyệt tại thời điểm này.",
    ctaLabel: "Liên Hệ Hỗ Trợ VN.ITJobs",
    ctaPath: "/",
    ctaBg: "#0088FF",
  },
  banned: {
    badgeBg: "#FEE2E2",
    badgeColor: "#991B1B",
    badgeText: "⛔ TÀI KHOẢN TẠM BỊ KHÓA",
    heading: "Thông báo khóa tài khoản Nhà tuyển dụng",
    intro: "Tài khoản Nhà tuyển dụng của công ty bạn hiện đã bị tạm khóa bởi Quản trị viên hệ thống. Các tin tuyển dụng đang hoạt động cũng đã được tạm ẩn.",
    ctaLabel: "Truy Cập VN.ITJobs",
    ctaPath: "/",
    ctaBg: "#DC2626",
  },
};

function buildEmployerStatusEmailHtml({ companyName, status, reason }) {
  const escCompanyName = escapeHtml(companyName || "Quý doanh nghiệp");
  const meta = EMPLOYER_STATUS_META[status] || EMPLOYER_STATUS_META.banned;
  const formattedReason = reason ? formatMultilineParagraphs(reason, "#7F1D1D") : "";

  const bodyHtml = `
    <div style="display: inline-block; background-color: ${meta.badgeBg}; color: ${meta.badgeColor}; font-size: 12px; font-weight: bold; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
      ${meta.badgeText}
    </div>
    <h2 style="color: #121212; font-size: 19px; margin: 0 0 14px 0;">${meta.heading}</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 16px;">
      Kính gửi <strong>${escCompanyName}</strong>,<br/>
      ${meta.intro}
    </p>
    ${
      formattedReason
        ? `<div style="background-color: #FFF5F5; border-left: 4px solid #EF4444; border-radius: 4px; padding: 14px 16px; margin-bottom: 20px;">
            <h4 style="margin: 0 0 8px 0; font-size: 13px; color: #991B1B; text-transform: uppercase;">Lý do từ Quản trị viên:</h4>
            ${formattedReason}
          </div>`
        : ""
    }
    <div style="text-align: center; margin: 22px 0 8px;">
      <a href="${escapeHtml(APP_BASE_URL)}${meta.ctaPath}" style="display: inline-block; background-color: ${meta.ctaBg}; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
        ${meta.ctaLabel}
      </a>
    </div>
  `;

  return renderBrandedEmailLayout({
    bodyHtml,
    footerHtml: `Email thông báo tự động từ Ban Quản trị <strong>VN.ITJobs</strong>.<br/>${DEFAULT_FOOTER_HTML}`,
  });
}

function buildAdminWelcomeEmailHtml({ fullName, safeToEmail, role, adminLoginUrl, createdByName }) {
  const escName = escapeHtml(fullName || safeToEmail);
  const escRole = escapeHtml(role === "superadmin" ? "Super Admin" : "Quản trị viên (Admin)");
  const escCreator = escapeHtml(createdByName || "Super Admin");
  const escLoginUrl = escapeHtml(adminLoginUrl || `${APP_BASE_URL}/admin/login`);

  const bodyHtml = `
    <p style="color: #374151; font-size: 15px; line-height: 1.6;">
      Xin chào <strong>${escName}</strong>,
    </p>
    <p style="color: #374151; font-size: 14px; line-height: 1.6;">
      Tài khoản quản trị viên của bạn trên hệ thống <strong>VN.ITJobs</strong> vừa được tạo bởi <strong>${escCreator}</strong>.
    </p>
    <div style="background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 6px; padding: 16px; margin: 18px 0; font-size: 13.5px; line-height: 1.8;">
      <div>📧 <strong>Email đăng nhập:</strong> ${escapeHtml(safeToEmail)}</div>
      <div>🛡️ <strong>Vai trò:</strong> ${escRole}</div>
      <div>🔐 <strong>Mật khẩu khởi tạo:</strong> Được bàn giao trực tiếp qua kênh nội bộ bởi Super Admin.</div>
    </div>
    <div style="text-align: center; margin: 22px 0;">
      <a href="${escLoginUrl}" style="display: inline-block; background-color: #000065; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
        Đăng Nhập Bảng Điều Khiển Admin
      </a>
    </div>
    <p style="color: #6B7280; font-size: 12.5px; line-height: 1.5;">
      Vì lý do bảo mật, vui lòng đổi mật khẩu ngay sau lần đăng nhập đầu tiên.
    </p>
  `;

  return renderSecurityEmailLayout({
    headerHtml: `<h2 style="color: #000065; margin: 0; font-size: 24px;">VN.<span style="color: #0088FF;">ITJobs</span> <span style="font-size: 13px; background-color: #0088FF; color: white; padding: 2px 8px; border-radius: 4px;">ADMIN</span></h2>`,
    subtitle: "Chào mừng Quản trị viên mới",
    bodyHtml,
    footerText: "Email này được gửi tự động từ hệ thống quản trị VN.ITJobs.",
  });
}

function buildEmployerTeamInviteEmailHtml({ fullName, safeToEmail, companyName, role, invitedByName }) {
  const escName = escapeHtml(fullName || safeToEmail);
  const escCompany = escapeHtml(companyName || "Doanh nghiệp");
  const escInviter = escapeHtml(invitedByName || companyName || "Quản trị viên công ty");
  const roleLabel = role === "admin" ? "Quản trị viên nhóm (HR Admin)" : "Chuyên viên tuyển dụng (Recruiter)";

  const bodyHtml = `
    <div style="display: inline-block; background-color: #EFF6FF; color: #1D4ED8; font-size: 12px; font-weight: bold; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
      🤝 LỜI MỜI THAM GIA ĐỘI NGŨ HR
    </div>
    <h2 style="color: #121212; font-size: 19px; margin: 0 0 14px 0;">Bạn đã được thêm vào đội ngũ tuyển dụng của ${escCompany}</h2>
    <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 16px;">
      Xin chào <strong>${escName}</strong>,<br/>
      <strong>${escInviter}</strong> đã khởi tạo tài khoản thành viên HR cho bạn trên cổng tuyển dụng <strong>VN.ITJobs</strong>.
    </p>
    <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; padding: 16px; margin-bottom: 20px; font-size: 14px; line-height: 1.8;">
      <div>🏢 <strong>Công ty:</strong> ${escCompany}</div>
      <div>📧 <strong>Email đăng nhập:</strong> ${escapeHtml(safeToEmail)}</div>
      <div>👤 <strong>Vai trò:</strong> ${escapeHtml(roleLabel)}</div>
    </div>
    <p style="color: #64748B; font-size: 13px; line-height: 1.5; margin-bottom: 20px;">
      Vui lòng sử dụng mật khẩu khởi tạo do Quản trị viên công ty cung cấp để đăng nhập và đổi mật khẩu cá nhân ngay sau khi vào hệ thống.
    </p>
    <div style="text-align: center; margin: 22px 0 8px;">
      <a href="${escapeHtml(APP_BASE_URL)}/employer/login" style="display: inline-block; background-color: #0088FF; color: #ffffff; font-weight: bold; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px;">
        Đăng Nhập Cổng Nhà Tuyển Dụng
      </a>
    </div>
  `;

  return renderBrandedEmailLayout({
    bodyHtml,
    footerHtml: `Lời mời được gửi thay mặt <strong>${escCompany}</strong> qua <strong>VN.ITJobs</strong>.<br/>${DEFAULT_FOOTER_HTML}`,
  });
}

module.exports = {
  renderBrandedEmailLayout,
  renderSecurityEmailLayout,
  formatMultilineParagraphs,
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
};
