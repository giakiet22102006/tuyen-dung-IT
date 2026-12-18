export const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

export type DateInput = Date | string | number | null | undefined;

const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

const VN_DATE_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: VN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const VN_DATE_TIME_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: VN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function toValidDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

interface VnDateParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}

function extractParts(formatter: Intl.DateTimeFormat, date: Date): VnDateParts {
  const result: VnDateParts = {
    year: "",
    month: "",
    day: "",
    hour: "00",
    minute: "00",
  };
  for (const part of formatter.formatToParts(date)) {
    if (
      part.type === "year" ||
      part.type === "month" ||
      part.type === "day" ||
      part.type === "hour" ||
      part.type === "minute"
    ) {
      result[part.type] = part.value;
    }
  }
  return result;
}

/**
 * Formats a date in Asia/Ho_Chi_Minh as `DD/MM/YYYY`.
 * Returns `fallback` (default `"—"`) for null, undefined, or invalid inputs.
 */
export function formatVnDate(value: DateInput, fallback = "—"): string {
  const date = toValidDate(value);
  if (!date) {
    return fallback;
  }
  const { day, month, year } = extractParts(VN_DATE_PARTS_FORMATTER, date);
  return `${day}/${month}/${year}`;
}

/**
 * Formats a date in Asia/Ho_Chi_Minh as `HH:mm · DD/MM/YYYY` (24-hour clock, 00–23).
 * Returns `fallback` (default `"—"`) for null, undefined, or invalid inputs.
 */
export function formatVnDateTime(value: DateInput, fallback = "—"): string {
  const date = toValidDate(value);
  if (!date) {
    return fallback;
  }
  const { hour, minute, day, month, year } = extractParts(
    VN_DATE_TIME_PARTS_FORMATTER,
    date,
  );
  return `${hour}:${minute} · ${day}/${month}/${year}`;
}

/**
 * Formats a date in Asia/Ho_Chi_Minh as compact `DD/MM/YY`.
 * Returns `fallback` (default `"—"`) for null, undefined, or invalid inputs.
 */
export function formatVnShortDate(value: DateInput, fallback = "—"): string {
  const date = toValidDate(value);
  if (!date) {
    return fallback;
  }
  const { day, month, year } = extractParts(VN_DATE_PARTS_FORMATTER, date);
  return `${day}/${month}/${year.slice(-2)}`;
}

/**
 * Formats a date in Asia/Ho_Chi_Minh as `DD/MM` (day and month only).
 * Returns `fallback` (default `"—"`) for null, undefined, or invalid inputs.
 */
export function formatVnMonthDay(value: DateInput, fallback = "—"): string {
  const date = toValidDate(value);
  if (!date) {
    return fallback;
  }
  const { day, month } = extractParts(VN_DATE_PARTS_FORMATTER, date);
  return `${day}/${month}`;
}

/**
 * Returns the exact UTC instant corresponding to 00:00:00.000 in Asia/Ho_Chi_Minh (UTC+7)
 * for the calendar day of `now`. Vietnam does not observe DST.
 */
export function getVnStartOfDay(now: Date = new Date()): Date {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const { year, month, day } = extractParts(VN_DATE_PARTS_FORMATTER, safeNow);
  const utcMidnightMs = Date.UTC(Number(year), Number(month) - 1, Number(day));
  return new Date(utcMidnightMs - VN_UTC_OFFSET_MS);
}
