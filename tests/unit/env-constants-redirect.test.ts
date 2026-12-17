import { describe, expect, it } from "vitest";
import {
  APP_DOMAIN,
  COOLDOWN_DAYS,
  DAILY_TALENT_INVITE_CAP,
  FREE_ACTIVE_JOB_LIMIT,
  FREE_MONTHLY_PUBLISH_CAP,
  FREE_WEBMAIL_DOMAINS,
  MAX_CV_SIZE_BYTES,
  TALENT_INVITE_EXPIRY_DAYS,
} from "@/lib/constants";
import { t } from "@/lib/i18n";
import { sanitizeNextPath } from "@/lib/safe-redirect";

describe("core constants, i18n, and safe redirect", () => {
  it("locks Phase 1 Free Beta quotas and upload limits", () => {
    expect(APP_DOMAIN).toBe("vnitjobs.me");
    expect(MAX_CV_SIZE_BYTES).toBe(4 * 1024 * 1024);
    expect(FREE_ACTIVE_JOB_LIMIT).toBe(5);
    expect(FREE_MONTHLY_PUBLISH_CAP).toBe(10);
    expect(DAILY_TALENT_INVITE_CAP).toBe(10);
    expect(COOLDOWN_DAYS).toBe(30);
    expect(TALENT_INVITE_EXPIRY_DAYS).toBe(14);
    expect(FREE_WEBMAIL_DOMAINS.has("gmail.com")).toBe(true);
    expect(FREE_WEBMAIL_DOMAINS.has("yahoo.com")).toBe(true);
    expect(FREE_WEBMAIL_DOMAINS.has("outlook.com")).toBe(true);
  });

  it("blocks protocol-relative, external, and backslash open redirects", () => {
    expect(sanitizeNextPath("/workspace/fpt-software")).toBe("/workspace/fpt-software");
    expect(sanitizeNextPath("/search?q=nodejs&page=2")).toBe("/search?q=nodejs&page=2");
    expect(sanitizeNextPath("//evil.com/phish")).toBe("/");
    expect(sanitizeNextPath("https://evil.com")).toBe("/");
    expect(sanitizeNextPath("http://evil.com/login")).toBe("/");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/");
    expect(sanitizeNextPath("/foo\r\nbar")).toBe("/");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeNextPath(undefined, "/candidate")).toBe("/candidate");
    expect(sanitizeNextPath(null, "/candidate")).toBe("/candidate");
  });

  it("interpolates Vietnamese UI strings from vi.json", () => {
    expect(t("common.brand")).toBe("VN.ITJobs");
    expect(t("common.welcome", { name: "Kiệt" })).toBe("Xin chào, Kiệt");
  });
});
