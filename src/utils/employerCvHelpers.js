// src/utils/employerCvHelpers.js
const { generateIcsEvent } = require("./calendar");
const { safeUrl } = require("./securityHelpers");

const VN_TIMEZONE = "Asia/Ho_Chi_Minh";
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Danh tính người thao tác: Chuyên viên (teamMember) đang đăng nhập hoặc Chủ công ty.
 * Không bao giờ tin `req.body.author` để tránh giả mạo người ghi chú / người gửi thư.
 */
function getActorIdentity(req) {
  const member = req.user && req.user.currentMember;
  const companyName = (req.user && req.user.companyName) || "Nhà tuyển dụng";
  if (member) {
    return {
      name: member.fullName || "HR Recruiter",
      email: member.email || req.user.email || "",
      displayName: `${member.fullName || "HR Recruiter"} (${companyName})`,
      isMember: true,
      companyName,
    };
  }
  return {
    name: companyName,
    email: (req.user && req.user.email) || "",
    displayName: companyName,
    isMember: false,
    companyName,
  };
}

/**
 * Parse ngày/giờ phỏng vấn theo múi giờ Việt Nam (+07:00), độc lập với TZ của server (Vercel = UTC).
 * Trả về null nếu sai định dạng hoặc ngày không tồn tại (VD: 2026-02-31 bị JS tự cuộn sang tháng 3).
 */
function parseVietnamDateTime(dateStr, timeStr) {
  if (typeof dateStr !== "string" || typeof timeStr !== "string") return null;
  const d = dateStr.trim();
  const t = timeStr.trim();
  if (!DATE_REGEX.test(d) || !TIME_REGEX.test(t)) return null;
  const [hh, mm] = t.split(":");
  const result = new Date(`${d}T${hh}:${mm}:00+07:00`);
  if (Number.isNaN(result.getTime())) return null;
  // Round-trip: ngày theo giờ VN phải trùng khớp chuỗi nhập vào
  const vnDate = new Date(result.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
  if (vnDate !== d) return null;
  return result;
}

/**
 * Tách Date thành { date: "YYYY-MM-DD", time: "HH:mm" } theo giờ Việt Nam (dùng pre-fill form)
 */
function toVietnamParts(dateValue) {
  if (!dateValue) return { date: "", time: "" };
  const dt = new Date(dateValue);
  if (Number.isNaN(dt.getTime())) return { date: "", time: "" };
  const iso = new Date(dt.getTime() + VN_OFFSET_MS).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

function formatVietnamDateTime(dateValue) {
  return new Date(dateValue).toLocaleString("vi-VN", { timeZone: VN_TIMEZONE });
}

function resolveInterviewLocation(isOnline, cleanMeetingLink, locationAddress) {
  if (isOnline) {
    return cleanMeetingLink ? `Google Meet / Zoom: ${cleanMeetingLink}` : "Online Meeting";
  }
  return locationAddress || "Văn phòng công ty";
}

/**
 * Sinh nội dung iCalendar (.ics) cho lịch phỏng vấn đã lưu (dùng chung cho email & nút tải trực tiếp)
 */
function buildInterviewIcs(application, actor) {
  const schedule = application.interviewSchedule || {};
  const jobTitle = application.jobId && application.jobId.title ? application.jobId.title : "Vị trí tuyển dụng";
  const isOnline = schedule.locationType === "online";
  const cleanMeetingLink = isOnline ? safeUrl(schedule.meetingLink) : "";
  const finalLocation = resolveInterviewLocation(isOnline, cleanMeetingLink, schedule.locationAddress);

  return generateIcsEvent({
    title: `Phỏng vấn vị trí ${jobTitle} - ${actor.companyName}`,
    description: `Buổi phỏng vấn giữa ${actor.companyName} và ứng viên ${application.fullName}.\nNgười phỏng vấn: ${schedule.interviewers || actor.name}\nGhi chú: ${schedule.notes || "Đúng giờ và chuẩn bị CV"}`,
    location: finalLocation,
    startDate: schedule.scheduledAt,
    durationMinutes: schedule.durationMinutes || 60,
    organizerName: actor.displayName,
    organizerEmail: actor.email,
    attendeeName: application.fullName,
    attendeeEmail: application.email,
    meetingUrl: cleanMeetingLink,
  });
}

module.exports = {
  getActorIdentity,
  parseVietnamDateTime,
  toVietnamParts,
  formatVietnamDateTime,
  buildInterviewIcs,
};
