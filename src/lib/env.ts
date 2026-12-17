import { z } from "zod";
import { APP_URL_DEFAULT, DEFAULT_CV_BUCKET, DEFAULT_USD_TO_VND_RATE } from "@/lib/constants";

const emptyToUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.preprocess(
    (value) => (value === "" || value === undefined ? APP_URL_DEFAULT : value),
    z.url()
  ),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2"),
  DATABASE_DIRECT_URL: z
    .string()
    .min(1)
    .default("postgresql://postgres:postgres@127.0.0.1:5432/vn_itjobs_v2"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .default("dev-only-replace-with-at-least-32-character-random-secret"),
  BETTER_AUTH_URL: z.preprocess(
    (value) => (value === "" || value === undefined ? "http://localhost:3000" : value),
    z.url()
  ),
  GOOGLE_CLIENT_ID: emptyToUndefined(z.string().min(1)),
  GOOGLE_CLIENT_SECRET: emptyToUndefined(z.string().min(1)),
  UPSTASH_REDIS_REST_URL: emptyToUndefined(z.url()),
  UPSTASH_REDIS_REST_TOKEN: emptyToUndefined(z.string().min(1)),
  RESEND_API_KEY: emptyToUndefined(z.string().min(1)),
  MAIL_FROM: z.preprocess(
    (value) => (value === "" || value === undefined ? "VN.ITJobs <no-reply@vnitjobs.me>" : value),
    z.string().min(3)
  ),
  CRON_SECRET: emptyToUndefined(z.string().min(16)),
  GEMINI_API_KEY: emptyToUndefined(z.string().min(1)),
  SUPABASE_URL: emptyToUndefined(z.url()),
  SUPABASE_SERVICE_ROLE_KEY: emptyToUndefined(z.string().min(1)),
  SUPABASE_CV_BUCKET: z.preprocess(
    (value) => (value === "" || value === undefined ? DEFAULT_CV_BUCKET : value),
    z.string().min(1)
  ),
  LOCAL_CV_STORAGE_DIR: emptyToUndefined(z.string().min(1)),
  USD_TO_VND_RATE: z.preprocess(
    (value) => (value === "" || value === undefined ? DEFAULT_USD_TO_VND_RATE : value),
    z.coerce.number().finite().positive()
  ),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.preprocess(
    (value) => (value === "" || value === undefined ? APP_URL_DEFAULT : value),
    z.url()
  ),
  NEXT_PUBLIC_SUPABASE_URL: emptyToUndefined(z.url()),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: emptyToUndefined(z.string().min(1)),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type ClientEnv = z.infer<typeof clientEnvSchema>;

export function getServerEnv(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  return serverEnvSchema.parse(source);
}

export function getClientEnv(
  source: Pick<
    NodeJS.ProcessEnv,
    "NEXT_PUBLIC_APP_URL" | "NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_ANON_KEY"
  > = {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }
): ClientEnv {
  return clientEnvSchema.parse(source);
}
