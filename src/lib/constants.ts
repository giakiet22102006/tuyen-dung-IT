export const APP_DOMAIN = "vnitjobs.me" as const;
export const APP_URL_DEFAULT = "https://vnitjobs.me" as const;

export const MAX_CV_SIZE_BYTES = 4 * 1024 * 1024;
export const MAX_CV_COUNT_PER_CANDIDATE = 5;
export const MAX_CV_EXTRACTED_TEXT_BYTES = 30 * 1024;

export const PROFILE_COMPLETENESS_HIGH_TIER = 60;
export const APPLY_LIMIT_HIGH_24H = 10;
export const APPLY_LIMIT_HIGH_7D = 30;
export const APPLY_LIMIT_LOW_24H = 3;

export const PDPL_POLICY_VERSION = "2026-01-pdpl-v1" as const;
export const CV_SIGNED_URL_TTL_SECONDS = 120;
export const DEFAULT_CV_BUCKET = "private-cvs" as const;
export const MAX_ACTIVE_JOB_ALERTS_PER_EMAIL = 5;

export const FREE_ACTIVE_JOB_LIMIT = 5;
export const FREE_MONTHLY_PUBLISH_CAP = 10;
export const DAILY_TALENT_INVITE_CAP = 10;

export const COOLDOWN_DAYS = 30;
export const TALENT_INVITE_EXPIRY_DAYS = 14;

export const DEFAULT_USD_TO_VND_RATE = 25_500;
export const SEO_INDEX_MIN_JOBS = 3;
export const JOB_ROLE_EDIT_LOCK_HOURS = 48;
export const SITEMAP_JOBS_PAGE_SIZE = 1_000;

export const TRUST_METRICS_MIN_SAMPLE = 5;
export const TRUST_METRICS_WINDOW_DAYS = 90;
export const TRUST_METRICS_RESPONSE_SLA_DAYS = 14;

export const FREE_WEBMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.com.vn",
  "ymail.com",
  "outlook.com",
  "outlook.com.vn",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "aol.com",
  "gmx.com",
  "mail.com",
  "yandex.com",
  "tutanota.com",
  "fastmail.com",
]);
