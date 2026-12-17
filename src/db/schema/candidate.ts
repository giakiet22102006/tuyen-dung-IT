import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { type JobLevel, jobs, type WorkingForm } from "./jobs";
import { organizations } from "./workspace";

export const CV_SOURCES = ["uploaded_pdf", "generated_profile"] as const;
export type CvSource = (typeof CV_SOURCES)[number];

export const JOB_ALERT_FREQUENCIES = ["daily", "weekly"] as const;
export type JobAlertFrequency = (typeof JOB_ALERT_FREQUENCIES)[number];

export const DATA_CONSENT_TYPES = [
  "account_tos",
  "application_cv_processing",
  "talent_pool_visibility",
  "talent_invite_accept",
  "rejected_cv_retention",
  "ai_cv_processing",
] as const;
export type DataConsentType = (typeof DATA_CONSENT_TYPES)[number];

export const candidateProfiles = pgTable("candidate_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  headline: text("headline"),
  level: text("level").$type<JobLevel>(),
  yearsOfExperience: integer("years_of_experience"),
  bio: text("bio"),
  githubUrl: text("github_url"),
  linkedinUrl: text("linkedin_url"),
  portfolioUrl: text("portfolio_url"),
  openToWork: boolean("open_to_work").notNull().default(false),
  expectedSalaryVndGross: bigint("expected_salary_vnd_gross", { mode: "number" }),
  preferredCitySlug: text("preferred_city_slug"),
  preferredWorkingForm: text("preferred_working_form").$type<WorkingForm>(),
  noticePeriod: text("notice_period"),
  skillsJson: jsonb("skills_json").$type<Record<string, unknown>[] | null>(),
  workExperienceJson: jsonb("work_experience_json").$type<Record<string, unknown>[] | null>(),
  projectsJson: jsonb("projects_json").$type<Record<string, unknown>[] | null>(),
  educationJson: jsonb("education_json").$type<Record<string, unknown>[] | null>(),
  certificatesJson: jsonb("certificates_json").$type<Record<string, unknown>[] | null>(),
  languagesJson: jsonb("languages_json").$type<Record<string, unknown>[] | null>(),
  profileCompletenessScore: integer("profile_completeness_score").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const candidateCvs = pgTable(
  "candidate_cvs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    source: text("source").$type<CvSource>().notNull().default("uploaded_pdf"),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    extractedText: text("extracted_text"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_candidate_cvs_one_default_per_user")
      .on(t.candidateUserId)
      .where(sql`${t.isDefault} = true`),
    index("idx_candidate_cvs_user_id").on(t.candidateUserId),
    check(
      "chk_candidate_cvs_source",
      sql`${t.source} IN ('uploaded_pdf', 'generated_profile')`
    ),
  ]
);

export const candidateBlockedCompanies = pgTable(
  "candidate_blocked_companies",
  {
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.candidateUserId, t.organizationId] })]
);

export const candidateBlockedDomains = pgTable(
  "candidate_blocked_domains",
  {
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emailDomain: text("email_domain").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.candidateUserId, t.emailDomain] })]
);

export const savedJobs = pgTable(
  "saved_jobs",
  {
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.candidateUserId, t.jobId] })]
);

export const companyFollows = pgTable(
  "company_follows",
  {
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.candidateUserId, t.organizationId] })]
);

export const jobAlerts = pgTable(
  "job_alerts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    filtersJson: jsonb("filters_json").$type<Record<string, unknown>>().notNull(),
    frequency: text("frequency").$type<JobAlertFrequency>().notNull().default("daily"),
    unsubscribeTokenHash: text("unsubscribe_token_hash").notNull().unique(),
    isActive: boolean("is_active").notNull().default(true),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_job_alerts_active_frequency").on(t.isActive, t.frequency),
    check("chk_job_alerts_frequency", sql`${t.frequency} IN ('daily', 'weekly')`),
  ]
);

export const dataConsentLogs = pgTable(
  "data_consent_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    consentType: text("consent_type").$type<DataConsentType>().notNull(),
    targetEntityId: uuid("target_entity_id"),
    policyVersion: text("policy_version").notNull(),
    granted: boolean("granted").notNull(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_data_consent_logs_user_type").on(t.userId, t.consentType, t.createdAt),
    check(
      "chk_data_consent_logs_consent_type",
      sql`${t.consentType} IN ('account_tos', 'application_cv_processing', 'talent_pool_visibility', 'talent_invite_accept', 'rejected_cv_retention', 'ai_cv_processing')`
    ),
  ]
);
