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

export function renderTalentInviteEmail(params: {
  candidateName: string;
  orgName: string;
  jobTitle: string;
  salarySummary?: string | null;
  messagePlain: string;
  inviteUrl: string;
  expiresAtLabel: string;
}): RenderedEmail {
  const safeCandidateName = escapeHtml(params.candidateName);
  const safeOrgName = escapeHtml(params.orgName);
  const safeJobTitle = escapeHtml(params.jobTitle);
  const safeMessage = escapeHtml(params.messagePlain).replace(/\r?\n/g, "<br />");
  const safeExpires = escapeHtml(params.expiresAtLabel);
  const cleanUrl = sanitizeEmailUrl(params.inviteUrl);
  const safeInviteUrl = escapeHtml(cleanUrl);
  const salaryBlock = params.salarySummary
    ? `<p style="margin:0 0 12px;font-size:13px;color:#059669;font-weight:600;">Mức lương: ${escapeHtml(params.salarySummary)}</p>`
    : "";

  const subject = `[VN.ITJobs] ${params.orgName} mời bạn ứng tuyển vị trí ${params.jobTitle}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">Lời mời ứng tuyển từ doanh nghiệp đã xác thực</h1>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#374151;">
      Xin chào <strong>${safeCandidateName}</strong>, <strong>${safeOrgName}</strong> quan tâm tới hồ sơ ẩn danh của bạn và gửi lời mời cho vị trí <strong>${safeJobTitle}</strong>.
    </p>
    ${salaryBlock}
    <div style="margin:16px 0;padding:14px 16px;background-color:#fafaf8;border:1px solid #e7e5e4;border-radius:8px;font-size:14px;line-height:1.6;color:#1f2937;">
      ${safeMessage}
    </div>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#4b5563;">
      Thông tin liên hệ của bạn vẫn đang được ẩn. Chỉ khi bạn chủ động đồng ý và chọn CV, nhà tuyển dụng mới thấy tên, email và số điện thoại của bạn. Lời mời hết hạn vào <strong>${safeExpires}</strong>.
    </p>
    <p style="margin:20px 0;">
      <a href="${safeInviteUrl}" style="display:inline-block;padding:12px 20px;background-color:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
        Xem lời mời &amp; phản hồi
      </a>
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN})`,
    `Xin chào ${params.candidateName},`,
    `${params.orgName} đã gửi lời mời ứng tuyển vị trí: ${params.jobTitle}`,
    ...(params.salarySummary ? [`Mức lương: ${params.salarySummary}`] : []),
    `Lời nhắn: ${params.messagePlain}`,
    `Hết hạn: ${params.expiresAtLabel}`,
    `Xem và phản hồi tại: ${cleanUrl}`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}

export function renderTalentInviteAcceptedEmail(params: {
  recruiterName: string;
  candidateName: string;
  orgName: string;
  jobTitle: string;
  workspaceUrl: string;
}): RenderedEmail {
  const safeRecruiterName = escapeHtml(params.recruiterName);
  const safeCandidateName = escapeHtml(params.candidateName);
  const safeOrgName = escapeHtml(params.orgName);
  const safeJobTitle = escapeHtml(params.jobTitle);
  const cleanUrl = sanitizeEmailUrl(params.workspaceUrl);
  const safeWorkspaceUrl = escapeHtml(cleanUrl);

  const subject = `[VN.ITJobs] ${params.candidateName} đã chấp nhận lời mời vị trí ${params.jobTitle}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">Ứng viên đã chấp nhận lời mời</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Xin chào <strong>${safeRecruiterName}</strong>, ứng viên <strong>${safeCandidateName}</strong> đã đồng ý lời mời ứng tuyển vị trí <strong>${safeJobTitle}</strong> tại <strong>${safeOrgName}</strong> và đính kèm CV chính thức.
    </p>
    <p style="margin:20px 0;">
      <a href="${safeWorkspaceUrl}" style="display:inline-block;padding:12px 20px;background-color:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
        Mở hồ sơ trong Workspace
      </a>
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN})`,
    `Xin chào ${params.recruiterName},`,
    `${params.candidateName} đã chấp nhận lời mời cho vị trí ${params.jobTitle} tại ${params.orgName}.`,
    `Xem chi tiết tại: ${cleanUrl}`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}

export function renderApplicationSubmittedEmail(params: {
  candidateName: string;
  orgName: string;
  jobTitle: string;
  cvLabel: string;
  applicationUrl: string;
}): RenderedEmail {
  const safeCandidateName = escapeHtml(params.candidateName);
  const safeOrgName = escapeHtml(params.orgName);
  const safeJobTitle = escapeHtml(params.jobTitle);
  const safeCvLabel = escapeHtml(params.cvLabel);
  const cleanUrl = sanitizeEmailUrl(params.applicationUrl);
  const safeApplicationUrl = escapeHtml(cleanUrl);

  const subject = `[VN.ITJobs] Đã nộp hồ sơ vị trí ${params.jobTitle} tại ${params.orgName}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">Hồ sơ ứng tuyển đã được tiếp nhận</h1>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#374151;">
      Xin chào <strong>${safeCandidateName}</strong>, đơn ứng tuyển của bạn cho vị trí <strong>${safeJobTitle}</strong> tại <strong>${safeOrgName}</strong> đã được gửi thành công.
    </p>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#4b5563;">
      CV đã nộp: <strong>${safeCvLabel}</strong>. Bạn có thể theo dõi tiến trình phản hồi minh bạch hoặc cập nhật CV khi hồ sơ còn ở bước <em>Đã nộp</em>.
    </p>
    <p style="margin:20px 0;">
      <a href="${safeApplicationUrl}" style="display:inline-block;padding:12px 20px;background-color:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
        Theo dõi đơn ứng tuyển
      </a>
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN})`,
    `Xin chào ${params.candidateName},`,
    `Bạn đã nộp hồ sơ thành công vị trí ${params.jobTitle} tại ${params.orgName}.`,
    `CV đã nộp: ${params.cvLabel}`,
    `Theo dõi tiến trình tại: ${cleanUrl}`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}

export function renderApplicationWithdrawnEmail(params: {
  recipientName: string;
  candidateName: string;
  orgName: string;
  jobTitle: string;
  reason?: string | null;
  detailUrl: string;
}): RenderedEmail {
  const safeRecipientName = escapeHtml(params.recipientName);
  const safeCandidateName = escapeHtml(params.candidateName);
  const safeOrgName = escapeHtml(params.orgName);
  const safeJobTitle = escapeHtml(params.jobTitle);
  const cleanUrl = sanitizeEmailUrl(params.detailUrl);
  const safeDetailUrl = escapeHtml(cleanUrl);
  const reasonBlock = params.reason
    ? `<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#4b5563;">Lý do: <strong>${escapeHtml(params.reason)}</strong></p>`
    : "";

  const subject = `[VN.ITJobs] Cập nhật rút hồ sơ vị trí ${params.jobTitle}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">Đơn ứng tuyển đã được rút</h1>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#374151;">
      Xin chào <strong>${safeRecipientName}</strong>, đơn ứng tuyển của <strong>${safeCandidateName}</strong> cho vị trí <strong>${safeJobTitle}</strong> tại <strong>${safeOrgName}</strong> đã chuyển sang trạng thái <strong>Đã rút</strong>.
    </p>
    ${reasonBlock}
    <p style="margin:20px 0;">
      <a href="${safeDetailUrl}" style="display:inline-block;padding:12px 20px;background-color:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
        Xem chi tiết đơn
      </a>
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN})`,
    `Xin chào ${params.recipientName},`,
    `Đơn ứng tuyển của ${params.candidateName} cho vị trí ${params.jobTitle} tại ${params.orgName} đã được rút.`,
    ...(params.reason ? [`Lý do: ${params.reason}`] : []),
    `Xem chi tiết tại: ${cleanUrl}`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}

export interface JobAlertDigestItem {
  title: string;
  orgName: string;
  salarySummary: string;
  locationLabel: string;
  url: string;
}

export function renderJobAlertDigestEmail(params: {
  frequencyLabel: string;
  filterSummary: string;
  jobs: readonly JobAlertDigestItem[];
  unsubscribeUrl: string;
}): RenderedEmail {
  const safeFreq = escapeHtml(params.frequencyLabel);
  const safeFilter = escapeHtml(params.filterSummary);
  const cleanUnsub = sanitizeEmailUrl(params.unsubscribeUrl);
  const safeUnsub = escapeHtml(cleanUnsub);

  const itemsHtml = params.jobs
    .map((job) => {
      const safeTitle = escapeHtml(job.title);
      const safeOrg = escapeHtml(job.orgName);
      const safeSalary = escapeHtml(job.salarySummary);
      const safeLocation = escapeHtml(job.locationLabel);
      const safeJobUrl = escapeHtml(sanitizeEmailUrl(job.url));
      return `<li style="margin:0 0 12px;padding:12px 14px;border:1px solid #e7e5e4;border-radius:8px;list-style:none;">
        <a href="${safeJobUrl}" style="font-size:15px;font-weight:600;color:#1d4ed8;text-decoration:none;">${safeTitle}</a>
        <div style="margin-top:4px;font-size:13px;color:#374151;">${safeOrg} · ${safeLocation}</div>
        <div style="margin-top:4px;font-size:13px;font-weight:600;color:#059669;">${safeSalary}</div>
      </li>`;
    })
    .join("");

  const subject = `[VN.ITJobs] ${params.jobs.length} việc làm IT mới phù hợp (${params.frequencyLabel})`;
  const bodyHtml = `
    <h1 style="margin:0 0 10px;font-size:20px;color:#111827;">Thông báo việc làm IT (${safeFreq})</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">
      Bộ lọc đã lưu: <strong>${safeFilter}</strong>
    </p>
    <ul style="margin:0 0 16px;padding:0;">${itemsHtml}</ul>
    <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#6b7280;">
      Không muốn nhận thông báo này nữa? <a href="${safeUnsub}" style="color:#1d4ed8;">Hủy đăng ký Job Alert</a>.
    </p>`;

  const text = [
    `VN.ITJobs (${APP_DOMAIN}) — Thông báo việc làm IT (${params.frequencyLabel})`,
    `Bộ lọc: ${params.filterSummary}`,
    ...params.jobs.map(
      (job) =>
        `- ${job.title} | ${job.orgName} (${job.locationLabel}) | ${job.salarySummary} -> ${sanitizeEmailUrl(job.url)}`
    ),
    `Hủy đăng ký: ${cleanUnsub}`,
  ].join("\n");

  return {
    subject,
    html: wrapEditorialLayout(subject, bodyHtml),
    text,
  };
}
