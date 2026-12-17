import { describe, expect, it } from "vitest";
import {
  APP_DOMAIN,
  COOLDOWN_DAYS,
  DAILY_TALENT_INVITE_CAP,
  DEV_DEFAULT_BETTER_AUTH_SECRET,
  FREE_ACTIVE_JOB_LIMIT,
  FREE_MONTHLY_PUBLISH_CAP,
  FREE_WEBMAIL_DOMAINS,
  MAX_CV_SIZE_BYTES,
  TALENT_INVITE_EXPIRY_DAYS,
} from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import { t } from "@/lib/i18n";
import { sanitizeNextPath } from "@/lib/safe-redirect";

const VALID_PROD_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  APP_URL: "https://vnitjobs.me",
  BETTER_AUTH_URL: "https://vnitjobs.me",
  BETTER_AUTH_SECRET: "prod-super-strong-unique-secret-at-least-32-chars",
  DATABASE_URL:
    "postgresql://postgres:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres",
  DATABASE_DIRECT_URL: "postgresql://postgres:secret@db.example.supabase.co:5432/postgres",
};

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

describe("getServerEnv production fail-fast & pool configuration", () => {
  it("accepts a valid production configuration", () => {
    const env = getServerEnv(VALID_PROD_ENV);
    expect(env.NODE_ENV).toBe("production");
    expect(env.APP_URL).toBe("https://vnitjobs.me");
    expect(env.DATABASE_POOL_MAX).toBeUndefined();
  });

  it("rejects DEV_DEFAULT_BETTER_AUTH_SECRET in production runtime", () => {
    expect(() =>
      getServerEnv({
        ...VALID_PROD_ENV,
        BETTER_AUTH_SECRET: DEV_DEFAULT_BETTER_AUTH_SECRET,
      })
    ).toThrow(/BETTER_AUTH_SECRET/i);

    // Also rejects when BETTER_AUTH_SECRET is omitted (falls back to dev default)
    const withoutSecret = { ...VALID_PROD_ENV };
    delete withoutSecret.BETTER_AUTH_SECRET;
    expect(() => getServerEnv(withoutSecret)).toThrow(/BETTER_AUTH_SECRET/i);
  });

  it("rejects localhost/127.0.0.1 URLs in production runtime unless ALLOW_LOCAL_PROD_SMOKE=true", () => {
    expect(() =>
      getServerEnv({
        ...VALID_PROD_ENV,
        APP_URL: "http://localhost:3000",
      })
    ).toThrow(/APP_URL/);

    expect(() =>
      getServerEnv({
        ...VALID_PROD_ENV,
        BETTER_AUTH_URL: "http://127.0.0.1:3000",
      })
    ).toThrow(/BETTER_AUTH_URL/);

    expect(() =>
      getServerEnv({
        ...VALID_PROD_ENV,
        DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2",
      })
    ).toThrow(/DATABASE_URL/);

    // Allowed for local prod smoke runs when ALLOW_LOCAL_PROD_SMOKE=true (with unique secret)
    const smokeEnv = getServerEnv({
      ...VALID_PROD_ENV,
      APP_URL: "http://localhost:3000",
      BETTER_AUTH_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2",
      ALLOW_LOCAL_PROD_SMOKE: "true",
    });
    expect(smokeEnv.ALLOW_LOCAL_PROD_SMOKE).toBe("true");

    // Still rejects DEV_DEFAULT_BETTER_AUTH_SECRET even when ALLOW_LOCAL_PROD_SMOKE=true
    expect(() =>
      getServerEnv({
        ...VALID_PROD_ENV,
        BETTER_AUTH_SECRET: DEV_DEFAULT_BETTER_AUTH_SECRET,
        ALLOW_LOCAL_PROD_SMOKE: "true",
      })
    ).toThrow(/BETTER_AUTH_SECRET/i);
  });

  it("exempts Next.js production build phase from runtime fail-fast checks", () => {
    const buildEnv = getServerEnv({
      NODE_ENV: "production",
      NEXT_PHASE: "phase-production-build",
      APP_URL: "http://localhost:3000",
      BETTER_AUTH_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2",
      BETTER_AUTH_SECRET: DEV_DEFAULT_BETTER_AUTH_SECRET,
    });
    expect(buildEnv.NODE_ENV).toBe("production");
    expect(buildEnv.BETTER_AUTH_SECRET).toBe(DEV_DEFAULT_BETTER_AUTH_SECRET);
  });

  it("validates optional DATABASE_POOL_MAX coerced integer in [1..50]", () => {
    expect(getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "" }).DATABASE_POOL_MAX).toBe(
      undefined
    );
    expect(getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "1" }).DATABASE_POOL_MAX).toBe(1);
    expect(getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "8" }).DATABASE_POOL_MAX).toBe(8);
    expect(getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "50" }).DATABASE_POOL_MAX).toBe(50);

    expect(() => getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "0" })).toThrow();
    expect(() => getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "51" })).toThrow();
    expect(() => getServerEnv({ ...VALID_PROD_ENV, DATABASE_POOL_MAX: "3.5" })).toThrow();
  });
});
