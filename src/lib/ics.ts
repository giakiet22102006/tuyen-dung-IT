export interface IcsAttendee {
  name: string;
  email: string;
}

export interface GenerateInterviewIcsInput {
  uid: string;
  sequence: number;
  method: "REQUEST" | "CANCEL";
  summary: string;
  description: string;
  location: string;
  startAt: Date;
  endAt: Date;
  organizerName: string;
  organizerEmail: string;
  attendees: readonly IcsAttendee[];
  dtStamp?: Date;
}

const ICS_MAX_LINE_OCTETS = 75;
const UTF8_ENCODER = new TextEncoder();

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Formats a Date into RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ.
 */
export function formatIcsUtcTimestamp(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = padTwo(date.getUTCMonth() + 1);
  const day = padTwo(date.getUTCDate());
  const hours = padTwo(date.getUTCHours());
  const minutes = padTwo(date.getUTCMinutes());
  const seconds = padTwo(date.getUTCSeconds());
  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

/**
 * Escapes RFC 5545 TEXT property values: `\`, `;`, `,`, and newlines.
 */
export function escapeIcsText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function sanitizeSingleLine(raw: string): string {
  return raw.replace(/[\r\n]+/g, " ").trim();
}

function escapeIcsParamValue(raw: string): string {
  return sanitizeSingleLine(raw).replace(/"/g, "'");
}

function sanitizeMailtoEmail(raw: string): string {
  return raw.replace(/[\r\n\s]+/g, "");
}

/**
 * Folds a single RFC 5545 content line so that no physical line exceeds 75 UTF-8 octets.
 * Iterates by Unicode code points so multi-byte Vietnamese UTF-8 characters are never split.
 */
export function foldIcsLine(line: string): string {
  if (UTF8_ENCODER.encode(line).length <= ICS_MAX_LINE_OCTETS) {
    return line;
  }

  const segments: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const char of line) {
    const charBytes = UTF8_ENCODER.encode(char).length;
    const maxBytes = segments.length === 0 ? ICS_MAX_LINE_OCTETS : ICS_MAX_LINE_OCTETS - 1;

    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      segments.push(current);
      current = char;
      currentBytes = charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments.join("\r\n ");
}

/**
 * Generates an RFC 5545 compliant iCalendar (.ics) document for Panel / 1-1 interviews.
 * Supports `METHOD:REQUEST` (STATUS:CONFIRMED) and `METHOD:CANCEL` (STATUS:CANCELLED).
 */
export function generateInterviewIcs(input: GenerateInterviewIcsInput): string {
  const dtStamp = input.dtStamp ?? new Date();
  const sequence = Math.max(0, Math.floor(input.sequence));
  const status = input.method === "CANCEL" ? "CANCELLED" : "CONFIRMED";

  const rawLines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VN.ITJobs//Mini-ATS 2.0//VI",
    "CALSCALE:GREGORIAN",
    `METHOD:${input.method}`,
    "BEGIN:VEVENT",
    `UID:${sanitizeSingleLine(input.uid)}`,
    `DTSTAMP:${formatIcsUtcTimestamp(dtStamp)}`,
    `DTSTART:${formatIcsUtcTimestamp(input.startAt)}`,
    `DTEND:${formatIcsUtcTimestamp(input.endAt)}`,
    `SEQUENCE:${sequence}`,
    `STATUS:${status}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    `LOCATION:${escapeIcsText(input.location)}`,
    `ORGANIZER;CN="${escapeIcsParamValue(input.organizerName)}":mailto:${sanitizeMailtoEmail(input.organizerEmail)}`,
  ];

  for (const attendee of input.attendees) {
    rawLines.push(
      `ATTENDEE;CN="${escapeIcsParamValue(attendee.name)}";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${sanitizeMailtoEmail(attendee.email)}`
    );
  }

  rawLines.push("END:VEVENT", "END:VCALENDAR");

  return `${rawLines.map(foldIcsLine).join("\r\n")}\r\n`;
}
