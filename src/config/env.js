require("dotenv").config({ quiet: true });
const { z } = require("zod");

const requiredEnv = (name) =>
  z.string({
    error: (iss) =>
      iss.input === undefined
        ? `${name} là biến môi trường bắt buộc`
        : `${name} phải là chuỗi hợp lệ`,
  });

const WEAK_SECRET_MARKERS = [
  "docker_local_dev_",
  "change_me",
  "changeme",
  "your_secret",
  "test_secret",
];

const envSchema = z
  .object({
    PORT: z.coerce.number().default(3000),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    TRUST_PROXY: z
      .string()
      .default("false")
      .transform((v) => v === "true" || v === "1"),
    MONGODB_URI: requiredEnv("MONGODB_URI").min(1, "MONGODB_URI không được để trống"),
    COOKIE_SECRET: requiredEnv("COOKIE_SECRET").min(32, "COOKIE_SECRET phải có ít nhất 32 ký tự"),
    JWT_SECRET: requiredEnv("JWT_SECRET").min(32, "JWT_SECRET phải có ít nhất 32 ký tự"),
    ADMIN_JWT_SECRET: requiredEnv("ADMIN_JWT_SECRET").min(32, "ADMIN_JWT_SECRET phải có ít nhất 32 ký tự"),
    ADMIN_PATH: z.string().default("admin").transform((v) => (v || "admin").replace(/^\/+|\/+$/g, "") || "admin"),
    EMPLOYER_REQUIRE_APPROVAL: z
      .string()
      .default("true")
      .transform((v) => v === "true" || v === "1"),
    STORAGE_DRIVER: z.enum(["local", "cloudinary"]).default("local"),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    SMTP_HOST: z.string().default("smtp.gmail.com"),
    SMTP_PORT: z.coerce.number().default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().default("VN.ITJobs <noreply@vnitjobs.vn>"),
    GEMINI_API_KEY: z.string().transform((v) => (v ? v.replace(/[\uFEFF\u200B-\u200D\s]/g, "") : v)).optional(),
    GEMINI_MODEL: z
      .string()
      .default("gemini-3.5-flash-lite")
      .transform((v) => (v ? v.replace(/[\uFEFF\u200B-\u200D\s]/g, "") : "")),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CALLBACK_URL: z.string().optional(),
    APP_URL: z.string().url().default("https://vnitjobs.me"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    SENTRY_DSN: z.string().optional(),
    UPSTASH_REDIS_REST_URL: z.string().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
    KV_REST_API_URL: z.string().optional(),
    KV_REST_API_TOKEN: z.string().optional(),
    CRON_SECRET: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.STORAGE_DRIVER === "cloudinary") {
      for (const cloudKey of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
        if (!String(data[cloudKey] || "").trim()) {
          ctx.addIssue({
            code: "custom",
            path: [cloudKey],
            message: `${cloudKey} là bắt buộc khi STORAGE_DRIVER=cloudinary`,
          });
        }
      }
    }

    if (data.NODE_ENV !== "production") return;
    for (const secretKey of ["COOKIE_SECRET", "JWT_SECRET", "ADMIN_JWT_SECRET"]) {
      const normalized = String(data[secretKey] || "").toLowerCase();
      const matchedMarker = WEAK_SECRET_MARKERS.find((marker) => normalized.includes(marker));
      if (matchedMarker) {
        ctx.addIssue({
          code: "custom",
          path: [secretKey],
          message: `${secretKey} không được chứa giá trị mẫu yếu ('${matchedMarker}') trong môi trường production`,
        });
      }
    }
  });

const validateEnv = (rawEnv) => envSchema.safeParse(rawEnv);

const parsed = validateEnv(process.env);

if (!parsed.success) {
  console.error("❌ Lỗi cấu hình biến môi trường (.env):");
  console.error(z.treeifyError(parsed.error));
  process.exit(1);
}

const exportedEnv = parsed.data;
Object.defineProperties(exportedEnv, {
  envSchema: { value: envSchema, enumerable: false },
  validateEnv: { value: validateEnv, enumerable: false },
  WEAK_SECRET_MARKERS: { value: WEAK_SECRET_MARKERS, enumerable: false },
});

module.exports = exportedEnv;
