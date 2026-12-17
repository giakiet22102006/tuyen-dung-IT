import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  DAILY_TALENT_INVITE_CAP,
  FREE_ACTIVE_JOB_LIMIT,
  FREE_MONTHLY_PUBLISH_CAP,
} from "@/lib/constants";
import { users } from "./auth";

export const COMPANY_MODELS = ["product", "outsourcing", "startup", "enterprise"] as const;
export type CompanyModel = (typeof COMPANY_MODELS)[number];

export const COMPANY_SIZES = ["1_49", "50_149", "150_499", "500_999", "1000_plus"] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const ORG_VERIFICATION_STATUSES = [
  "unverified",
  "pending",
  "verified",
  "rejected",
  "suspended",
] as const;
export type OrgVerificationStatus = (typeof ORG_VERIFICATION_STATUSES)[number];

export const ORG_ROLES = ["owner", "company_admin", "recruiter", "hiring_manager"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const INVITATION_STATUSES = ["pending", "accepted", "expired", "revoked"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    previousNames: text("previous_names")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    logoUrl: text("logo_url"),
    metadata: text("metadata"),
    websiteUrl: text("website_url"),
    citySlug: text("city_slug"),
    address: text("address"),
    googleMapsUrl: text("google_maps_url"),
    companyModel: text("company_model").$type<CompanyModel>(),
    companySize: text("company_size").$type<CompanySize>(),
    workingTime: text("working_time"),
    overtimePolicy: text("overtime_policy"),
    descriptionHtml: text("description_html"),
    verificationStatus: text("verification_status")
      .$type<OrgVerificationStatus>()
      .notNull()
      .default("unverified"),
    taxCode: text("tax_code"),
    verifiedEmailDomains: text("verified_email_domains")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedByUserId: uuid("verified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    freeActiveJobLimit: integer("free_active_job_limit")
      .notNull()
      .default(FREE_ACTIVE_JOB_LIMIT),
    freeMonthlyPublishCap: integer("free_monthly_publish_cap")
      .notNull()
      .default(FREE_MONTHLY_PUBLISH_CAP),
    dailyTalentInviteCap: integer("daily_talent_invite_cap")
      .notNull()
      .default(DAILY_TALENT_INVITE_CAP),
    bannedAt: timestamp("banned_at", { withTimezone: true }),
    banReason: text("ban_reason"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "chk_organizations_verification_status",
      sql`${t.verificationStatus} IN ('unverified', 'pending', 'verified', 'rejected', 'suspended')`
    ),
    check("chk_organizations_free_active_job_limit", sql`${t.freeActiveJobLimit} >= 0`),
    check("chk_organizations_free_monthly_publish_cap", sql`${t.freeMonthlyPublishCap} >= 0`),
    check("chk_organizations_daily_talent_invite_cap", sql`${t.dailyTalentInviteCap} >= 0`),
    index("idx_organizations_verification_status").on(t.verificationStatus),
  ]
);

export const members = pgTable(
  "members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<OrgRole>().notNull(),
    workEmail: text("work_email"),
    workEmailDomain: text("work_email_domain"),
    workEmailVerifiedAt: timestamp("work_email_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_members_organization_user").on(t.organizationId, t.userId),
    index("idx_members_user_id").on(t.userId),
    check(
      "chk_members_role",
      sql`${t.role} IN ('owner', 'company_admin', 'recruiter', 'hiring_manager')`
    ),
  ]
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").$type<OrgRole>().notNull(),
    tokenHash: text("token_hash"),
    status: text("status").$type<InvitationStatus>().notNull().default("pending"),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_invitations_organization_id").on(t.organizationId),
    index("idx_invitations_email").on(t.email),
    check(
      "chk_invitations_status",
      sql`${t.status} IN ('pending', 'accepted', 'expired', 'revoked')`
    ),
  ]
);

export const companyTrustMetrics = pgTable("company_trust_metrics", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  totalApps90d: integer("total_apps_90d").notNull().default(0),
  respondedApps14d90d: integer("responded_apps_14d_90d").notNull().default(0),
  responseRate90d: numeric("response_rate_90d", { precision: 5, scale: 2 }),
  medianResponseHours90d: numeric("median_response_hours_90d", { precision: 6, scale: 1 }),
  sampleQualified: boolean("sample_qualified").notNull().default(false),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});
