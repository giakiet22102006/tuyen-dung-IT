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
import { candidateCvs } from "./candidate";
import { jobPipelineStages, jobs, type SalaryCurrency, type SalaryType } from "./jobs";
import { organizations } from "./workspace";

export const TALENT_INVITE_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "expired",
  "cancelled_by_employer",
  "cancelled_by_block",
] as const;
export type TalentInviteStatus = (typeof TALENT_INVITE_STATUSES)[number];

export const APPLICATION_SOURCES = ["direct_apply", "talent_invite"] as const;
export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];

export const APPLICATION_LIFECYCLE_STATES = [
  "active",
  "hired",
  "rejected",
  "withdrawn",
  "offer_declined",
] as const;
export type ApplicationLifecycleState = (typeof APPLICATION_LIFECYCLE_STATES)[number];

export const APPLICATION_EVENT_VISIBILITIES = ["candidate_visible", "internal_only"] as const;
export type ApplicationEventVisibility = (typeof APPLICATION_EVENT_VISIBILITIES)[number];

export const AVAILABILITY_SLOT_STATUSES = ["open", "booked", "cancelled"] as const;
export type AvailabilitySlotStatus = (typeof AVAILABILITY_SLOT_STATUSES)[number];

export const INTERVIEW_LOCATION_TYPES = ["online", "offline"] as const;
export type InterviewLocationType = (typeof INTERVIEW_LOCATION_TYPES)[number];

export const INTERVIEW_ROUND_STATUSES = [
  "awaiting_slot_pick",
  "scheduled",
  "reschedule_requested",
  "completed",
  "cancelled",
  "expired",
] as const;
export type InterviewRoundStatus = (typeof INTERVIEW_ROUND_STATUSES)[number];

export const INTERVIEW_SLOT_OPTION_STATUSES = [
  "available",
  "selected",
  "taken_by_other",
  "superseded",
  "expired",
] as const;
export type InterviewSlotOptionStatus = (typeof INTERVIEW_SLOT_OPTION_STATUSES)[number];

export const SCORECARD_RECOMMENDATIONS = [
  "strong_hire",
  "hire",
  "lean_no_hire",
  "no_hire",
] as const;
export type ScorecardRecommendation = (typeof SCORECARD_RECOMMENDATIONS)[number];

export const MESSAGE_SENDER_SIDES = ["candidate", "employer"] as const;
export type MessageSenderSide = (typeof MESSAGE_SENDER_SIDES)[number];

export const OFFER_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "expired",
  "withdrawn",
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source").$type<ApplicationSource>().notNull().default("direct_apply"),
    currentStageId: uuid("current_stage_id").references(() => jobPipelineStages.id, {
      onDelete: "set null",
    }),
    lifecycleState: text("lifecycle_state")
      .$type<ApplicationLifecycleState>()
      .notNull()
      .default("active"),
    cvSourceId: uuid("cv_source_id").references(() => candidateCvs.id, {
      onDelete: "set null",
    }),
    cvVersionNo: integer("cv_version_no").notNull().default(1),
    cvSnapshotStorageKey: text("cv_snapshot_storage_key"),
    cvSnapshotFilename: text("cv_snapshot_filename"),
    cvSnapshotSha256: text("cv_snapshot_sha256"),
    cvExtractedTextSnapshot: text("cv_extracted_text_snapshot"),
    coverLetter: text("cover_letter"),
    screeningAnswersJson: jsonb("screening_answers_json").$type<Record<string, unknown> | null>(),
    knockoutFailed: boolean("knockout_failed").notNull().default(false),
    cvRetentionConsent: boolean("cv_retention_consent").notNull().default(false),
    firstViewedAt: timestamp("first_viewed_at", { withTimezone: true }),
    firstRespondedAt: timestamp("first_responded_at", { withTimezone: true }),
    rejectionReasonCode: text("rejection_reason_code"),
    rejectionNotePlain: text("rejection_note_plain"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    cvPurgedAt: timestamp("cv_purged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_applications_one_active_per_job")
      .on(t.jobId, t.candidateUserId)
      .where(sql`${t.lifecycleState} = 'active'`),
    index("idx_applications_org_state_created").on(t.organizationId, t.lifecycleState, t.createdAt),
    index("idx_applications_candidate_created").on(t.candidateUserId, t.createdAt),
    check(
      "chk_applications_source",
      sql`${t.source} IN ('direct_apply', 'talent_invite')`
    ),
    check(
      "chk_applications_lifecycle_state",
      sql`${t.lifecycleState} IN ('active', 'hired', 'rejected', 'withdrawn', 'offer_declined')`
    ),
  ]
);

export const talentInvites = pgTable(
  "talent_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    candidateUserId: uuid("candidate_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    invitedByUserId: uuid("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    messagePlain: text("message_plain").notNull(),
    status: text("status").$type<TalentInviteStatus>().notNull().default("pending"),
    resultingApplicationId: uuid("resulting_application_id").references(() => applications.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_talent_invites_one_pending_per_org_candidate")
      .on(t.organizationId, t.candidateUserId)
      .where(sql`${t.status} = 'pending'`),
    index("idx_talent_invites_candidate_status").on(t.candidateUserId, t.status),
    check("chk_talent_invites_message_len", sql`char_length(${t.messagePlain}) <= 1000`),
    check(
      "chk_talent_invites_status",
      sql`${t.status} IN ('pending', 'accepted', 'declined', 'expired', 'cancelled_by_employer', 'cancelled_by_block')`
    ),
  ]
);

export const applicationEvents = pgTable(
  "application_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    visibility: text("visibility")
      .$type<ApplicationEventVisibility>()
      .notNull()
      .default("internal_only"),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    payloadJson: jsonb("payload_json").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_application_events_app_created").on(t.applicationId, t.createdAt),
    check(
      "chk_application_events_visibility",
      sql`${t.visibility} IN ('candidate_visible', 'internal_only')`
    ),
  ]
);

export const interviewRounds = pgTable(
  "interview_rounds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    stageId: uuid("stage_id").references(() => jobPipelineStages.id, { onDelete: "set null" }),
    roundNumber: integer("round_number").notNull().default(1),
    title: text("title").notNull(),
    locationType: text("location_type")
      .$type<InterviewLocationType>()
      .notNull()
      .default("online"),
    meetingLink: text("meeting_link"),
    locationAddress: text("location_address"),
    notesPlain: text("notes_plain"),
    status: text("status")
      .$type<InterviewRoundStatus>()
      .notNull()
      .default("awaiting_slot_pick"),
    scheduledStartAt: timestamp("scheduled_start_at", { withTimezone: true }),
    scheduledEndAt: timestamp("scheduled_end_at", { withTimezone: true }),
    icsUid: text("ics_uid").notNull().unique(),
    icsSequence: integer("ics_sequence").notNull().default(0),
    minNoticeHours: integer("min_notice_hours").notNull().default(4),
    invitationExpiresAt: timestamp("invitation_expires_at", { withTimezone: true }),
    reminder24hSentAt: timestamp("reminder_24h_sent_at", { withTimezone: true }),
    reminder2hSentAt: timestamp("reminder_2h_sent_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_interview_rounds_app_round").on(t.applicationId, t.roundNumber),
    check("chk_interview_rounds_location_type", sql`${t.locationType} IN ('online', 'offline')`),
    check(
      "chk_interview_rounds_status",
      sql`${t.status} IN ('awaiting_slot_pick', 'scheduled', 'reschedule_requested', 'completed', 'cancelled', 'expired')`
    ),
  ]
);

export const interviewerAvailabilitySlots = pgTable(
  "interviewer_availability_slots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    interviewerUserId: uuid("interviewer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    status: text("status").$type<AvailabilitySlotStatus>().notNull().default("open"),
    bookedByRoundId: uuid("booked_by_round_id").references(() => interviewRounds.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_interviewer_slots_user_status_start").on(
      t.interviewerUserId,
      t.status,
      t.startAt
    ),
    check("chk_interviewer_slots_end_after_start", sql`${t.endAt} > ${t.startAt}`),
    check(
      "chk_interviewer_slots_status",
      sql`${t.status} IN ('open', 'booked', 'cancelled')`
    ),
  ]
);

export const interviewRoundInterviewers = pgTable(
  "interview_round_interviewers",
  {
    interviewRoundId: uuid("interview_round_id")
      .notNull()
      .references(() => interviewRounds.id, { onDelete: "cascade" }),
    interviewerUserId: uuid("interviewer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.interviewRoundId, t.interviewerUserId] })]
);

export const interviewSlotOptions = pgTable(
  "interview_slot_options",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    interviewRoundId: uuid("interview_round_id")
      .notNull()
      .references(() => interviewRounds.id, { onDelete: "cascade" }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    status: text("status").$type<InterviewSlotOptionStatus>().notNull().default("available"),
  },
  (t) => [
    index("idx_interview_slot_options_round_status").on(t.interviewRoundId, t.status),
    check("chk_interview_slot_options_end_after_start", sql`${t.endAt} > ${t.startAt}`),
    check(
      "chk_interview_slot_options_status",
      sql`${t.status} IN ('available', 'selected', 'taken_by_other', 'superseded', 'expired')`
    ),
  ]
);

export const interviewSlotOptionLocks = pgTable(
  "interview_slot_option_locks",
  {
    slotOptionId: uuid("slot_option_id")
      .notNull()
      .references(() => interviewSlotOptions.id, { onDelete: "cascade" }),
    availabilitySlotId: uuid("availability_slot_id")
      .notNull()
      .references(() => interviewerAvailabilitySlots.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.slotOptionId, t.availabilitySlotId] })]
);

export const interviewScorecards = pgTable(
  "interview_scorecards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    interviewRoundId: uuid("interview_round_id")
      .notNull()
      .references(() => interviewRounds.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    evaluatorUserId: uuid("evaluator_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    technicalScore: integer("technical_score").notNull(),
    problemSolvingScore: integer("problem_solving_score").notNull(),
    communicationScore: integer("communication_score").notNull(),
    cultureFitScore: integer("culture_fit_score").notNull(),
    recommendation: text("recommendation").$type<ScorecardRecommendation>().notNull(),
    strengthsPlain: text("strengths_plain"),
    concernsPlain: text("concerns_plain"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_interview_scorecards_round_evaluator").on(
      t.interviewRoundId,
      t.evaluatorUserId
    ),
    check("chk_scorecard_technical", sql`${t.technicalScore} BETWEEN 1 AND 5`),
    check("chk_scorecard_problem_solving", sql`${t.problemSolvingScore} BETWEEN 1 AND 5`),
    check("chk_scorecard_communication", sql`${t.communicationScore} BETWEEN 1 AND 5`),
    check("chk_scorecard_culture_fit", sql`${t.cultureFitScore} BETWEEN 1 AND 5`),
    check(
      "chk_scorecard_recommendation",
      sql`${t.recommendation} IN ('strong_hire', 'hire', 'lean_no_hire', 'no_hire')`
    ),
  ]
);

export const applicationMessages = pgTable(
  "application_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    senderUserId: uuid("sender_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    senderSide: text("sender_side").$type<MessageSenderSide>().notNull(),
    bodyPlain: text("body_plain").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_application_messages_app_created").on(t.applicationId, t.createdAt),
    check("chk_application_messages_body_len", sql`char_length(${t.bodyPlain}) <= 2000`),
    check(
      "chk_application_messages_sender_side",
      sql`${t.senderSide} IN ('candidate', 'employer')`
    ),
  ]
);

export const offers = pgTable(
  "offers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    salaryAmount: bigint("salary_amount", { mode: "number" }).notNull(),
    salaryCurrency: text("salary_currency").$type<SalaryCurrency>().notNull().default("VND"),
    salaryType: text("salary_type").$type<SalaryType>().notNull().default("gross"),
    startDate: timestamp("start_date", { withTimezone: true }),
    benefitsSummaryPlain: text("benefits_summary_plain"),
    notesPlain: text("notes_plain"),
    status: text("status").$type<OfferStatus>().notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    candidateResponseNote: text("candidate_response_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_offers_one_pending_per_application")
      .on(t.applicationId)
      .where(sql`${t.status} = 'pending'`),
    index("idx_offers_application_status").on(t.applicationId, t.status),
    check(
      "chk_offers_status",
      sql`${t.status} IN ('pending', 'accepted', 'declined', 'expired', 'withdrawn')`
    ),
  ]
);
