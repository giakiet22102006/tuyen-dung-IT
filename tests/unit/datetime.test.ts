import { describe, expect, it } from "vitest";
import {
  VN_TIME_ZONE,
  formatVnDate,
  formatVnDateTime,
  formatVnMonthDay,
  formatVnShortDate,
  getVnStartOfDay,
} from "@/lib/datetime";

describe("datetime (Asia/Ho_Chi_Minh)", () => {
  it("exports Asia/Ho_Chi_Minh as VN_TIME_ZONE", () => {
    expect(VN_TIME_ZONE).toBe("Asia/Ho_Chi_Minh");
  });

  it("formats Date, ISO string, and epoch ms in UTC+7 across UTC midnight boundary", () => {
    // 2026-05-09T17:05:00Z === 2026-05-10 00:05 in Asia/Ho_Chi_Minh
    const iso = "2026-05-09T17:05:00.000Z";
    const date = new Date(iso);
    const ms = date.getTime();

    expect(formatVnDate(date)).toBe("10/05/2026");
    expect(formatVnDate(iso)).toBe("10/05/2026");
    expect(formatVnDate(ms)).toBe("10/05/2026");

    // Verifies hourCycle h23 produces "00:05" rather than "24:05"
    expect(formatVnDateTime(date)).toBe("00:05 · 10/05/2026");
    expect(formatVnShortDate(date)).toBe("10/05/26");
    expect(formatVnMonthDay(date)).toBe("10/05");
  });

  it("formats daytime timestamps in UTC+7 accurately", () => {
    // 2026-12-31T08:45:00Z === 2026-12-31 15:45 in Asia/Ho_Chi_Minh
    const iso = "2026-12-31T08:45:00.000Z";
    expect(formatVnDate(iso)).toBe("31/12/2026");
    expect(formatVnDateTime(iso)).toBe("15:45 · 31/12/2026");
    expect(formatVnShortDate(iso)).toBe("31/12/26");
    expect(formatVnMonthDay(iso)).toBe("31/12");
  });

  it("handles null, undefined, empty string, and invalid dates gracefully", () => {
    for (const bad of [null, undefined, "", "not-a-date", Number.NaN]) {
      expect(formatVnDate(bad)).toBe("—");
      expect(formatVnDateTime(bad)).toBe("—");
      expect(formatVnShortDate(bad)).toBe("—");
      expect(formatVnMonthDay(bad)).toBe("—");
    }

    expect(formatVnDate(null, "")).toBe("");
    expect(formatVnDateTime("invalid", "")).toBe("");
  });

  it("computes exact Asia/Ho_Chi_Minh midnight in UTC via getVnStartOfDay", () => {
    // 16:59:59.999Z on May 9 is 23:59:59.999 VN on May 9 -> start of day is May 8 17:00:00Z
    const beforeVnMidnight = new Date("2026-05-09T16:59:59.999Z");
    expect(getVnStartOfDay(beforeVnMidnight).toISOString()).toBe("2026-05-08T17:00:00.000Z");

    // 17:00:00.000Z on May 9 is 00:00:00.000 VN on May 10 -> start of day is May 9 17:00:00Z
    const exactVnMidnight = new Date("2026-05-09T17:00:00.000Z");
    expect(getVnStartOfDay(exactVnMidnight).toISOString()).toBe("2026-05-09T17:00:00.000Z");

    // Year rollover: 2025-12-31T17:30:00Z is 2026-01-01 00:30 VN -> start of day is 2025-12-31T17:00:00Z
    const newYearVn = new Date("2025-12-31T17:30:00.000Z");
    expect(getVnStartOfDay(newYearVn).toISOString()).toBe("2025-12-31T17:00:00.000Z");
  });
});
