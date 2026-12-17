import { APP_DOMAIN } from "@/lib/constants";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Single-escape contract for plain-text values interpolated into HTML templates.
 * Call once at render time; never pass already-escaped HTML into escapeHtml().
 */
export function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

function sanitizeEmailUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    (trimmed.startsWith("/") && !trimmed.startsWith("//"))
  ) {
    return trimmed;
  }
  return `https://${APP_DOMAIN}`;
}

function wrapEditorialLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#fafaf8;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e7e5e4;border-radius:12px;">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid #e7e5e4;">
        <strong style="font-size:16px;color:#1d4ed8;letter-spacing:-0.01em;">VN.ITJobs</strong>
        <span style="font-size:12px;color:#6b7280;margin-left:8px;">${APP_DOMAIN}</span>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;border-top:1px solid #e7e5e4;font-size:12px;color:#6b7280;">
        Email tự động từ <strong>VN.ITJobs</strong> (${APP_DOMAIN}). Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderOtpEmail(params: {
  otp: string;
  purpose: string;
  expiresMinutes: number;
}): RenderedEmail {
  const safeOtp = escapeHtml(params.otp);
  const safePurpose = escapeHtml(params.purpose);
  const expires = Math.max(1, Math.floor(params.expiresMinutes));

  const subject = `[VN.ITJobs] Mã xác thực OTP: ${params.otp}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">Mã xác thực của bạn</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Mục đích: <strong>${safePurpose}</strong>
    </p>
    <div style="margin:20px 0;padding:16px;background-color:#fafaf8;border:1px solid #e7e5e4;border-radius:8px;text-align:center;">
      <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#1d4ed8;">${safeOtp}</span>
    </div>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#4b5563;">
      Mã có hiệu lực trong <strong>${expires} phút</strong>. Tuyệt đối không chia sẻ mã này với bất kỳ ai.
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN})`,
    `Mục đích: ${params.purpose}`,
    `Mã OTP của bạn: ${params.otp}`,
    `Mã có hiệu lực trong ${expires} phút.`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}

export function renderOrgInviteEmail(params: {
  orgName: string;
  inviterName: string;
  roleLabel: string;
  acceptUrl: string;
}): RenderedEmail {
  const safeOrgName = escapeHtml(params.orgName);
  const safeInviterName = escapeHtml(params.inviterName);
  const safeRoleLabel = escapeHtml(params.roleLabel);
  const cleanUrl = sanitizeEmailUrl(params.acceptUrl);
  const safeAcceptUrl = escapeHtml(cleanUrl);

  const subject = `[VN.ITJobs] Lời mời tham gia workspace ${params.orgName}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">Lời mời tham gia Workspace</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      <strong>${safeInviterName}</strong> đã mời bạn tham gia workspace của <strong>${safeOrgName}</strong> trên <strong>VN.ITJobs</strong> với vai trò <strong>${safeRoleLabel}</strong>.
    </p>
    <p style="margin:24px 0;">
      <a href="${safeAcceptUrl}" style="display:inline-block;padding:12px 20px;background-color:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
        Chấp nhận lời mời
      </a>
    </p>
    <p style="margin:0;font-size:12px;line-height:1.6;color:#6b7280;word-break:break-all;">
      Hoặc mở liên kết: ${safeAcceptUrl}
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN})`,
    `${params.inviterName} đã mời bạn tham gia workspace của ${params.orgName} với vai trò ${params.roleLabel}.`,
    `Chấp nhận lời mời tại: ${cleanUrl}`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}
