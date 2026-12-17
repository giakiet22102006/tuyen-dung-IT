import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins/email-otp";
import { jwt } from "better-auth/plugins/jwt";
import { organization } from "better-auth/plugins/organization";
import { twoFactor } from "better-auth/plugins/two-factor";
import { db, schema } from "@/db";
import { ac, orgRoles } from "@/features/auth/permissions";
import { renderOrgInviteEmail, renderOtpEmail } from "@/lib/email-templates";
import { getServerEnv } from "@/lib/env";
import { sendEmail } from "@/lib/mail";
import { createBetterAuthSecondaryStorage, getRedisClient } from "@/lib/redis";

const env = getServerEnv();

interface MemoryCounter {
  count: number;
  expiresAt: number | null;
}

/**
 * Adapts src/lib/redis.ts SecondaryStorage to Better Auth 1.7's full contract
 * (adding getAndDelete and fixed-window increment for distributed rate limiting).
 */
function buildAuthSecondaryStorage() {
  const base = createBetterAuthSecondaryStorage();
  const localCounters = new Map<string, MemoryCounter>();

  return {
    get: (key: string) => base.get(key),
    set: (key: string, value: string, ttl?: number) => base.set(key, value, ttl),
    delete: (key: string) => base.delete(key),
    async getAndDelete(key: string): Promise<string | null> {
      const redis = getRedisClient();
      if (redis) {
        const value = await redis.getdel<string>(key);
        return value ?? null;
      }
      const value = await base.get(key);
      if (value !== null) {
        await base.delete(key);
      }
      return value;
    },
    async increment(key: string, ttl: number): Promise<number> {
      const redis = getRedisClient();
      if (redis) {
        const count = await redis.incr(key);
        if (count === 1 && ttl > 0) {
          await redis.expire(key, Math.ceil(ttl));
        }
        return count;
      }

      const now = Date.now();
      const existing = localCounters.get(key);
      if (!existing || (existing.expiresAt !== null && existing.expiresAt <= now)) {
        const expiresAt = ttl > 0 ? now + ttl * 1000 : null;
        localCounters.set(key, { count: 1, expiresAt });
        return 1;
      }

      existing.count += 1;
      return existing.count;
    },
  };
}

const OTP_PURPOSE_LABELS: Record<string, string> = {
  "sign-in": "Đăng nhập tài khoản VN.ITJobs",
  "email-verification": "Xác thực địa chỉ email",
  "forget-password": "Đặt lại mật khẩu",
  "change-email": "Xác nhận đổi địa chỉ email",
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Chủ sở hữu (Owner)",
  company_admin: "Quản trị công ty (Company Admin)",
  recruiter: "HR Recruiter",
  hiring_manager: "Hiring Manager / Interviewer",
};

const socialProviders =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
        },
      }
    : undefined;

export const auth = betterAuth({
  appName: "VN.ITJobs",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    usePlural: true,
    // Better Auth's usePlural: true appends "s" to "jwks" -> "jwkss"; alias it back to schema.jwks
    schema: {
      ...schema,
      jwkss: schema.jwks,
    },
  }),
  advanced: {
    database: {
      // Mandatory for Supabase Realtime auth.uid() UUID compatibility
      generateId: "uuid",
    },
  },
  user: {
    fields: {
      // Drizzle adapter indexes table columns by JS property name (avatarUrl -> avatar_url)
      image: "avatarUrl",
    },
    additionalFields: {
      phone: {
        type: "string",
        required: false,
      },
      platformRole: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
      bannedAt: {
        type: "date",
        required: false,
        input: false,
      },
      banReason: {
        type: "string",
        required: false,
        input: false,
      },
      deletedAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  secondaryStorage: buildAuthSecondaryStorage(),
  rateLimit: {
    storage: "secondary-storage",
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  socialProviders,
  plugins: [
    emailOTP({
      async sendVerificationOTP({ email, otp, type }) {
        const rendered = renderOtpEmail({
          otp,
          purpose: OTP_PURPOSE_LABELS[type] ?? "Xác thực tài khoản VN.ITJobs",
          expiresMinutes: 5,
        });
        // Always await email delivery on Vercel Serverless (no fire-and-forget)
        await sendEmail({
          to: email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
      },
    }),
    twoFactor({
      issuer: "VN.ITJobs",
    }),
    organization({
      ac,
      roles: orgRoles,
      schema: {
        organization: {
          fields: {
            logo: "logoUrl",
          },
        },
        invitation: {
          fields: {
            inviterId: "invitedBy",
          },
        },
      },
      async sendInvitationEmail(data) {
        const acceptUrl = `${env.APP_URL.replace(/\/$/, "")}/workspace/invitations/${data.id}`;
        const rendered = renderOrgInviteEmail({
          orgName: data.organization.name,
          inviterName: data.inviter.user.name,
          roleLabel: ROLE_LABELS[data.role] ?? data.role,
          acceptUrl,
        });
        await sendEmail({
          to: data.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
      },
    }),
    jwt({
      jwks: {
        keyPairConfig: {
          alg: "ES256",
        },
      },
      jwt: {
        expirationTime: "15m",
        definePayload: ({ user }) => {
          const platformRole =
            typeof (user as Record<string, unknown>).platformRole === "string"
              ? ((user as Record<string, unknown>).platformRole as string)
              : "user";
          return {
            sub: user.id,
            role: "authenticated",
            platform_role: platformRole,
          };
        },
      },
      schema: {
        jwks: {
          modelName: "jwks",
        },
      },
    }),
    // nextCookies() MUST remain the final plugin so Set-Cookie headers propagate in Next.js Server Actions
    nextCookies(),
  ],
});

export type AuthInstance = typeof auth;
export type AuthSession = typeof auth.$Infer.Session;
