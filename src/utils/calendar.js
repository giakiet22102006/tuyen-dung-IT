// src/utils/calendar.js
const crypto = require("crypto");
const { safeUrl } = require("./securityHelpers");

/**
 * Escape văn bản chuẩn RFC 5545 để chống CRLF & iCalendar Property Injection
 */
function escapeIcsText(value, { allowNewlines = false } = {}) {
  let str = String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  str = allowNewlines ? str.replace(/\n/g, "\\n") : str.replace(/\n/g, " ");
  return str
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, "");
}

/**
 * Làm sạch tham số CN và địa chỉ email trong thuộc tính ORGANIZER/ATTENDEE (chặn tách dòng hoặc phá cú pháp ;)
 */
function sanitizeIcsParam(value, fallback = "") {
  const cleaned = String(value || fallback)
    // eslint-disable-next-line no-control-regex
    .replace(/[\r\n\u0000-\u001F\u007F":;,]/g, " ")
    .trim();
  return cleaned || fallback;
}

function sanitizeIcsEmail(value, fallback = "recruitment@vn-itjobs.com") {
  const cleaned = String(value || "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\r\n\s\u0000-\u001F\u007F":;,<>]/g, "")
    .trim();
  return cleaned.includes("@") ? cleaned : fallback;
}

function padIcsNumber(n) {
  return n < 10 ? "0" + n : String(n);
}

function toIcsDate(dateValue) {
  const d = new Date(dateValue);
  return (
    d.getUTCFullYear().toString() +
    padIcsNumber(d.getUTCMonth() + 1) +
    padIcsNumber(d.getUTCDate()) +
    "T" +
    padIcsNumber(d.getUTCHours()) +
    padIcsNumber(d.getUTCMinutes()) +
    padIcsNumber(d.getUTCSeconds()) +
    "Z"
  );
}

function buildInterviewUid(applicationId, explicitUid) {
  if (explicitUid) {
    return sanitizeIcsParam(String(explicitUid), "interview@vn-itjobs.com").replace(/\s+/g, "");
  }
  if (applicationId) {
    const cleanId = sanitizeIcsParam(String(applicationId), "event").replace(/\s+/g, "");
    return `interview-${cleanId}@vn-itjobs.com`;
  }
  return `interview-${crypto.randomUUID()}@vn-itjobs.com`;
}

/**
 * Tạo nội dung file sự kiện iCalendar (.ics) chuẩn RFC 5545
 * Tương thích Google Calendar, Microsoft Outlook, Apple Calendar
 */
function generateIcsEvent({
  applicationId,
  uid: explicitUid,
  sequence = 0,
  title,
  description,
  location,
  startDate,
  durationMinutes = 60,
  organizerName,
  organizerEmail,
  attendeeName,
  attendeeEmail,
  meetingUrl,
}) {
  const start = new Date(startDate);
  const end = new Date(start.getTime() + durationMinutes * 60000);
  const now = new Date();
  const uid = buildInterviewUid(applicationId, explicitUid);
  const safeSeq = Math.max(0, parseInt(sequence, 10) || 0);

  const safeTitle = escapeIcsText(title || "Lịch phỏng vấn");
  const cleanDesc = escapeIcsText(description || "", { allowNewlines: true });
  const validMeetingUrl = safeUrl(meetingUrl);
  const fullLocation = escapeIcsText(location || validMeetingUrl || "Online");
  const safeOrganizerName = sanitizeIcsParam(organizerName, "Nhà tuyển dụng");
  const safeOrganizerEmail = sanitizeIcsEmail(organizerEmail, "recruitment@vn-itjobs.com");
  const safeAttendeeName = sanitizeIcsParam(attendeeName, "Ứng viên");
  const safeAttendeeEmail = sanitizeIcsEmail(attendeeEmail, "candidate@vn-itjobs.com");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VN.ITJobs//Recruitment Portal//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${toIcsDate(now)}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${safeTitle}`,
    `DESCRIPTION:${cleanDesc}${validMeetingUrl ? `\\nLink phỏng vấn: ${escapeIcsText(validMeetingUrl)}` : ""}`,
    `LOCATION:${fullLocation}`,
    `ORGANIZER;CN=${safeOrganizerName}:mailto:${safeOrganizerEmail}`,
    `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${safeAttendeeName}:mailto:${safeAttendeeEmail}`,
    "STATUS:CONFIRMED",
    `SEQUENCE:${safeSeq}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Nhắc lịch phỏng vấn trước 30 phút",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/**
 * Tạo nội dung file hủy sự kiện iCalendar (.ics) chuẩn RFC 5545 (METHOD:CANCEL + STATUS:CANCELLED)
 */
function generateInterviewCancelIcs({
  applicationId,
  uid: explicitUid,
  sequence = 1,
  title,
  reason,
  location,
  startDate,
  durationMinutes = 60,
  organizerName,
  organizerEmail,
  attendeeName,
  attendeeEmail,
}) {
  const start = new Date(startDate || Date.now());
  const end = new Date(start.getTime() + durationMinutes * 60000);
  const now = new Date();
  const uid = buildInterviewUid(applicationId, explicitUid);
  const safeSeq = Math.max(1, parseInt(sequence, 10) || 1);

  const safeTitle = escapeIcsText(title || "Hủy lịch phỏng vấn");
  const descText = reason
    ? `Lịch phỏng vấn đã bị hủy.\nLý do: ${reason}`
    : "Lịch phỏng vấn đã bị hủy bởi nhà tuyển dụng.";
  const safeDesc = escapeIcsText(descText, { allowNewlines: true });
  const fullLocation = escapeIcsText(location || "Online");
  const safeOrganizerName = sanitizeIcsParam(organizerName, "Nhà tuyển dụng");
  const safeOrganizerEmail = sanitizeIcsEmail(organizerEmail, "recruitment@vn-itjobs.com");
  const safeAttendeeName = sanitizeIcsParam(attendeeName, "Ứng viên");
  const safeAttendeeEmail = sanitizeIcsEmail(attendeeEmail, "candidate@vn-itjobs.com");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VN.ITJobs//Recruitment Portal//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:CANCEL",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${toIcsDate(now)}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${safeTitle}`,
    `DESCRIPTION:${safeDesc}`,
    `LOCATION:${fullLocation}`,
    `ORGANIZER;CN=${safeOrganizerName}:mailto:${safeOrganizerEmail}`,
    `ATTENDEE;ROLE=REQ-PARTICIPANT;CN=${safeAttendeeName}:mailto:${safeAttendeeEmail}`,
    "STATUS:CANCELLED",
    `SEQUENCE:${safeSeq}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

module.exports = {
  generateIcsEvent,
  generateInterviewCancelIcs,
};
