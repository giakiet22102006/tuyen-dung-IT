CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jwks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_key" text NOT NULL,
	"private_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"alg" text,
	"crv" text
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" uuid NOT NULL,
	"active_organization_id" uuid,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "two_factors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" uuid NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"failed_verification_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"avatar_url" text,
	"phone" text,
	"platform_role" text DEFAULT 'user' NOT NULL,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"banned_at" timestamp with time zone,
	"ban_reason" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "chk_users_platform_role" CHECK ("users"."platform_role" IN ('user', 'admin', 'superadmin'))
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_trust_metrics" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"total_apps_90d" integer DEFAULT 0 NOT NULL,
	"responded_apps_14d_90d" integer DEFAULT 0 NOT NULL,
	"response_rate_90d" numeric(5, 2),
	"median_response_hours_90d" numeric(6, 1),
	"sample_qualified" boolean DEFAULT false NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"invited_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_invitations_status" CHECK ("invitations"."status" IN ('pending', 'accepted', 'expired', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"work_email" text,
	"work_email_domain" text,
	"work_email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_members_role" CHECK ("members"."role" IN ('owner', 'company_admin', 'recruiter', 'hiring_manager'))
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"previous_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"logo_url" text,
	"metadata" text,
	"website_url" text,
	"city_slug" text,
	"address" text,
	"google_maps_url" text,
	"company_model" text,
	"company_size" text,
	"working_time" text,
	"overtime_policy" text,
	"description_html" text,
	"verification_status" text DEFAULT 'unverified' NOT NULL,
	"tax_code" text,
	"verified_email_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"verified_at" timestamp with time zone,
	"verified_by_user_id" uuid,
	"free_active_job_limit" integer DEFAULT 5 NOT NULL,
	"free_monthly_publish_cap" integer DEFAULT 10 NOT NULL,
	"daily_talent_invite_cap" integer DEFAULT 10 NOT NULL,
	"banned_at" timestamp with time zone,
	"ban_reason" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug"),
	CONSTRAINT "chk_organizations_verification_status" CHECK ("organizations"."verification_status" IN ('unverified', 'pending', 'verified', 'rejected', 'suspended')),
	CONSTRAINT "chk_organizations_free_active_job_limit" CHECK ("organizations"."free_active_job_limit" >= 0),
	CONSTRAINT "chk_organizations_free_monthly_publish_cap" CHECK ("organizations"."free_monthly_publish_cap" >= 0),
	CONSTRAINT "chk_organizations_daily_talent_invite_cap" CHECK ("organizations"."daily_talent_invite_cap" >= 0)
);
--> statement-breakpoint
CREATE TABLE "job_collaborators" (
	"job_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "job_collaborators_job_id_user_id_pk" PRIMARY KEY("job_id","user_id"),
	CONSTRAINT "chk_job_collaborators_role" CHECK ("job_collaborators"."role" IN ('hiring_manager', 'interviewer', 'lead_recruiter'))
);
--> statement-breakpoint
CREATE TABLE "job_pipeline_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"name" text NOT NULL,
	"stage_type" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_system_locked" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chk_job_pipeline_stages_stage_type" CHECK ("job_pipeline_stages"."stage_type" IN ('applied', 'screening', 'interview', 'offer', 'hired', 'rejected', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "job_screening_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"question_text" text NOT NULL,
	"answer_type" text NOT NULL,
	"options_json" jsonb,
	"is_required" boolean DEFAULT true NOT NULL,
	"is_knockout" boolean DEFAULT false NOT NULL,
	"knockout_expected_answer" text,
	CONSTRAINT "chk_job_screening_questions_answer_type" CHECK ("job_screening_questions"."answer_type" IN ('yes_no', 'single_choice', 'short_text', 'number'))
);
--> statement-breakpoint
CREATE TABLE "job_skills" (
	"job_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"requirement_type" text DEFAULT 'must_have' NOT NULL,
	CONSTRAINT "job_skills_job_id_skill_id_pk" PRIMARY KEY("job_id","skill_id"),
	CONSTRAINT "chk_job_skills_requirement_type" CHECK ("job_skills"."requirement_type" IN ('must_have', 'nice_to_have'))
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"level" text NOT NULL,
	"working_form" text NOT NULL,
	"city_slug" text NOT NULL,
	"address" text,
	"salary_currency" text DEFAULT 'VND' NOT NULL,
	"salary_type" text DEFAULT 'gross' NOT NULL,
	"salary_min" bigint,
	"salary_max" bigint,
	"is_negotiable" boolean DEFAULT false NOT NULL,
	"salary_min_vnd_gross_equiv" bigint,
	"salary_max_vnd_gross_equiv" bigint,
	"benefits" text[] DEFAULT '{}'::text[] NOT NULL,
	"description_html" text NOT NULL,
	"headcount" integer DEFAULT 1 NOT NULL,
	"hired_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"paused_by_employer" boolean DEFAULT false NOT NULL,
	"moderation_reason" text,
	"published_at" timestamp with time zone,
	"first_published_at" timestamp with time zone,
	"deadline_at" timestamp with time zone,
	"views_count" integer DEFAULT 0 NOT NULL,
	"content_hash" text,
	"search_text_norm" text GENERATED ALWAYS AS (public.f_unaccent_vn(coalesce(title, '') || ' ' || coalesce(city_slug, '') || ' ' || coalesce(address, ''))) STORED,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', public.f_unaccent_vn(coalesce(title, '') || ' ' || coalesce(city_slug, '') || ' ' || coalesce(address, '')))) STORED,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_slug_unique" UNIQUE("slug"),
	CONSTRAINT "chk_jobs_headcount_gte_1" CHECK ("jobs"."headcount" >= 1),
	CONSTRAINT "chk_jobs_hired_count_gte_0" CHECK ("jobs"."hired_count" >= 0),
	CONSTRAINT "chk_jobs_status" CHECK ("jobs"."status" IN ('draft', 'pending_moderation', 'published', 'paused', 'closed_filled', 'closed_expired', 'closed_manual', 'rejected_moderation'))
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"canonical_slug" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_featured_seo" boolean DEFAULT false NOT NULL,
	"jobs_count_cached" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "skills_canonical_slug_unique" UNIQUE("canonical_slug"),
	CONSTRAINT "chk_skills_category" CHECK ("skills"."category" IN ('language', 'framework', 'database', 'cloud_devops', 'ai_data', 'mobile', 'qa', 'architecture', 'other'))
);
--> statement-breakpoint
CREATE TABLE "candidate_blocked_companies" (
	"candidate_user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_blocked_companies_candidate_user_id_organization_id_pk" PRIMARY KEY("candidate_user_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "candidate_blocked_domains" (
	"candidate_user_id" uuid NOT NULL,
	"email_domain" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_blocked_domains_candidate_user_id_email_domain_pk" PRIMARY KEY("candidate_user_id","email_domain")
);
--> statement-breakpoint
CREATE TABLE "candidate_cvs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_user_id" uuid NOT NULL,
	"label" text NOT NULL,
	"source" text DEFAULT 'uploaded_pdf' NOT NULL,
	"storage_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sha256_hash" text NOT NULL,
	"extracted_text" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_candidate_cvs_source" CHECK ("candidate_cvs"."source" IN ('uploaded_pdf', 'generated_profile'))
);
--> statement-breakpoint
CREATE TABLE "candidate_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"headline" text,
	"level" text,
	"years_of_experience" integer,
	"bio" text,
	"github_url" text,
	"linkedin_url" text,
	"portfolio_url" text,
	"open_to_work" boolean DEFAULT false NOT NULL,
	"expected_salary_vnd_gross" bigint,
	"preferred_city_slug" text,
	"preferred_working_form" text,
	"notice_period" text,
	"skills_json" jsonb,
	"work_experience_json" jsonb,
	"projects_json" jsonb,
	"education_json" jsonb,
	"certificates_json" jsonb,
	"languages_json" jsonb,
	"profile_completeness_score" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_follows" (
	"candidate_user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_follows_candidate_user_id_organization_id_pk" PRIMARY KEY("candidate_user_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "data_consent_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"consent_type" text NOT NULL,
	"target_entity_id" uuid,
	"policy_version" text NOT NULL,
	"granted" boolean NOT NULL,
	"ip_hash" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_data_consent_logs_consent_type" CHECK ("data_consent_logs"."consent_type" IN ('account_tos', 'application_cv_processing', 'talent_pool_visibility', 'talent_invite_accept', 'rejected_cv_retention', 'ai_cv_processing'))
);
--> statement-breakpoint
CREATE TABLE "job_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"email" text NOT NULL,
	"filters_json" jsonb NOT NULL,
	"frequency" text DEFAULT 'daily' NOT NULL,
	"unsubscribe_token_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_alerts_unsubscribe_token_hash_unique" UNIQUE("unsubscribe_token_hash"),
	CONSTRAINT "chk_job_alerts_frequency" CHECK ("job_alerts"."frequency" IN ('daily', 'weekly'))
);
--> statement-breakpoint
CREATE TABLE "saved_jobs" (
	"candidate_user_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_jobs_candidate_user_id_job_id_pk" PRIMARY KEY("candidate_user_id","job_id")
);
--> statement-breakpoint
CREATE TABLE "application_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"visibility" text DEFAULT 'internal_only' NOT NULL,
	"actor_user_id" uuid,
	"payload_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_application_events_visibility" CHECK ("application_events"."visibility" IN ('candidate_visible', 'internal_only'))
);
--> statement-breakpoint
CREATE TABLE "application_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"sender_user_id" uuid NOT NULL,
	"sender_side" text NOT NULL,
	"body_plain" text NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_application_messages_body_len" CHECK (char_length("application_messages"."body_plain") <= 2000),
	CONSTRAINT "chk_application_messages_sender_side" CHECK ("application_messages"."sender_side" IN ('candidate', 'employer'))
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"candidate_user_id" uuid NOT NULL,
	"source" text DEFAULT 'direct_apply' NOT NULL,
	"current_stage_id" uuid,
	"lifecycle_state" text DEFAULT 'active' NOT NULL,
	"cv_source_id" uuid,
	"cv_version_no" integer DEFAULT 1 NOT NULL,
	"cv_snapshot_storage_key" text,
	"cv_snapshot_filename" text,
	"cv_snapshot_sha256" text,
	"cv_extracted_text_snapshot" text,
	"cover_letter" text,
	"screening_answers_json" jsonb,
	"knockout_failed" boolean DEFAULT false NOT NULL,
	"cv_retention_consent" boolean DEFAULT false NOT NULL,
	"first_viewed_at" timestamp with time zone,
	"first_responded_at" timestamp with time zone,
	"rejection_reason_code" text,
	"rejection_note_plain" text,
	"closed_at" timestamp with time zone,
	"cv_purged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_applications_source" CHECK ("applications"."source" IN ('direct_apply', 'talent_invite')),
	CONSTRAINT "chk_applications_lifecycle_state" CHECK ("applications"."lifecycle_state" IN ('active', 'hired', 'rejected', 'withdrawn', 'offer_declined'))
);
--> statement-breakpoint
CREATE TABLE "interview_round_interviewers" (
	"interview_round_id" uuid NOT NULL,
	"interviewer_user_id" uuid NOT NULL,
	CONSTRAINT "interview_round_interviewers_interview_round_id_interviewer_user_id_pk" PRIMARY KEY("interview_round_id","interviewer_user_id")
);
--> statement-breakpoint
CREATE TABLE "interview_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"stage_id" uuid,
	"round_number" integer DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"location_type" text DEFAULT 'online' NOT NULL,
	"meeting_link" text,
	"location_address" text,
	"notes_plain" text,
	"status" text DEFAULT 'awaiting_slot_pick' NOT NULL,
	"scheduled_start_at" timestamp with time zone,
	"scheduled_end_at" timestamp with time zone,
	"ics_uid" text NOT NULL,
	"ics_sequence" integer DEFAULT 0 NOT NULL,
	"min_notice_hours" integer DEFAULT 4 NOT NULL,
	"invitation_expires_at" timestamp with time zone,
	"reminder_24h_sent_at" timestamp with time zone,
	"reminder_2h_sent_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interview_rounds_ics_uid_unique" UNIQUE("ics_uid"),
	CONSTRAINT "chk_interview_rounds_location_type" CHECK ("interview_rounds"."location_type" IN ('online', 'offline')),
	CONSTRAINT "chk_interview_rounds_status" CHECK ("interview_rounds"."status" IN ('awaiting_slot_pick', 'scheduled', 'reschedule_requested', 'completed', 'cancelled', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "interview_scorecards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_round_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"evaluator_user_id" uuid NOT NULL,
	"technical_score" integer NOT NULL,
	"problem_solving_score" integer NOT NULL,
	"communication_score" integer NOT NULL,
	"culture_fit_score" integer NOT NULL,
	"recommendation" text NOT NULL,
	"strengths_plain" text,
	"concerns_plain" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_scorecard_technical" CHECK ("interview_scorecards"."technical_score" BETWEEN 1 AND 5),
	CONSTRAINT "chk_scorecard_problem_solving" CHECK ("interview_scorecards"."problem_solving_score" BETWEEN 1 AND 5),
	CONSTRAINT "chk_scorecard_communication" CHECK ("interview_scorecards"."communication_score" BETWEEN 1 AND 5),
	CONSTRAINT "chk_scorecard_culture_fit" CHECK ("interview_scorecards"."culture_fit_score" BETWEEN 1 AND 5),
	CONSTRAINT "chk_scorecard_recommendation" CHECK ("interview_scorecards"."recommendation" IN ('strong_hire', 'hire', 'lean_no_hire', 'no_hire'))
);
--> statement-breakpoint
CREATE TABLE "interview_slot_option_locks" (
	"slot_option_id" uuid NOT NULL,
	"availability_slot_id" uuid NOT NULL,
	CONSTRAINT "interview_slot_option_locks_slot_option_id_availability_slot_id_pk" PRIMARY KEY("slot_option_id","availability_slot_id")
);
--> statement-breakpoint
CREATE TABLE "interview_slot_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_round_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	CONSTRAINT "chk_interview_slot_options_end_after_start" CHECK ("interview_slot_options"."end_at" > "interview_slot_options"."start_at"),
	CONSTRAINT "chk_interview_slot_options_status" CHECK ("interview_slot_options"."status" IN ('available', 'selected', 'taken_by_other', 'superseded', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "interviewer_availability_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"interviewer_user_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"booked_by_round_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_interviewer_slots_end_after_start" CHECK ("interviewer_availability_slots"."end_at" > "interviewer_availability_slots"."start_at"),
	CONSTRAINT "chk_interviewer_slots_status" CHECK ("interviewer_availability_slots"."status" IN ('open', 'booked', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"salary_amount" bigint NOT NULL,
	"salary_currency" text DEFAULT 'VND' NOT NULL,
	"salary_type" text DEFAULT 'gross' NOT NULL,
	"start_date" timestamp with time zone,
	"benefits_summary_plain" text,
	"notes_plain" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"responded_at" timestamp with time zone,
	"candidate_response_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_offers_status" CHECK ("offers"."status" IN ('pending', 'accepted', 'declined', 'expired', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "talent_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"candidate_user_id" uuid NOT NULL,
	"invited_by_user_id" uuid,
	"message_plain" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"resulting_application_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_talent_invites_message_len" CHECK (char_length("talent_invites"."message_plain") <= 1000),
	CONSTRAINT "chk_talent_invites_status" CHECK ("talent_invites"."status" IN ('pending', 'accepted', 'declined', 'expired', 'cancelled_by_employer', 'cancelled_by_block'))
);
--> statement-breakpoint
CREATE TABLE "ai_analysis_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"analysis_type" text NOT NULL,
	"cache_key" text NOT NULL,
	"cv_sha256" text,
	"job_id" uuid,
	"job_content_hash" text,
	"application_id" uuid,
	"cv_version_no" integer,
	"model_name" text NOT NULL,
	"result_json" jsonb NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_analysis_cache_cache_key_unique" UNIQUE("cache_key"),
	CONSTRAINT "chk_ai_analysis_cache_type" CHECK ("ai_analysis_cache"."analysis_type" IN ('jd_cv_fit', 'screening_summary', 'interview_kit', 'jd_linter', 'scam_moderation'))
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"organization_id" uuid,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid,
	"ip_hash" text,
	"user_agent" text,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body_plain" text NOT NULL,
	"action_url" text,
	"payload_json" jsonb,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports_feedbacks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_user_id" uuid,
	"reporter_email" text,
	"type" text NOT NULL,
	"target_type" text,
	"target_id" uuid,
	"description_plain" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_by_user_id" uuid,
	"resolution_note_plain" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_reports_feedbacks_type" CHECK ("reports_feedbacks"."type" IN ('scam_job', 'spam_company', 'abuse_message', 'bug_report', 'feature_feedback')),
	CONSTRAINT "chk_reports_feedbacks_status" CHECK ("reports_feedbacks"."status" IN ('open', 'in_review', 'resolved', 'dismissed'))
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factors" ADD CONSTRAINT "two_factors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_trust_metrics" ADD CONSTRAINT "company_trust_metrics_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_collaborators" ADD CONSTRAINT "job_collaborators_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_collaborators" ADD CONSTRAINT "job_collaborators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_pipeline_stages" ADD CONSTRAINT "job_pipeline_stages_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_screening_questions" ADD CONSTRAINT "job_screening_questions_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_skills" ADD CONSTRAINT "job_skills_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_skills" ADD CONSTRAINT "job_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_blocked_companies" ADD CONSTRAINT "candidate_blocked_companies_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_blocked_companies" ADD CONSTRAINT "candidate_blocked_companies_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_blocked_domains" ADD CONSTRAINT "candidate_blocked_domains_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_cvs" ADD CONSTRAINT "candidate_cvs_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_profiles" ADD CONSTRAINT "candidate_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_follows" ADD CONSTRAINT "company_follows_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_follows" ADD CONSTRAINT "company_follows_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_consent_logs" ADD CONSTRAINT "data_consent_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_alerts" ADD CONSTRAINT "job_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_jobs" ADD CONSTRAINT "saved_jobs_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_jobs" ADD CONSTRAINT "saved_jobs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_messages" ADD CONSTRAINT "application_messages_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_messages" ADD CONSTRAINT "application_messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_current_stage_id_job_pipeline_stages_id_fk" FOREIGN KEY ("current_stage_id") REFERENCES "public"."job_pipeline_stages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cv_source_id_candidate_cvs_id_fk" FOREIGN KEY ("cv_source_id") REFERENCES "public"."candidate_cvs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_round_interviewers" ADD CONSTRAINT "interview_round_interviewers_interview_round_id_interview_rounds_id_fk" FOREIGN KEY ("interview_round_id") REFERENCES "public"."interview_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_round_interviewers" ADD CONSTRAINT "interview_round_interviewers_interviewer_user_id_users_id_fk" FOREIGN KEY ("interviewer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_rounds" ADD CONSTRAINT "interview_rounds_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_rounds" ADD CONSTRAINT "interview_rounds_stage_id_job_pipeline_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."job_pipeline_stages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_rounds" ADD CONSTRAINT "interview_rounds_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scorecards" ADD CONSTRAINT "interview_scorecards_interview_round_id_interview_rounds_id_fk" FOREIGN KEY ("interview_round_id") REFERENCES "public"."interview_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scorecards" ADD CONSTRAINT "interview_scorecards_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_scorecards" ADD CONSTRAINT "interview_scorecards_evaluator_user_id_users_id_fk" FOREIGN KEY ("evaluator_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slot_option_locks" ADD CONSTRAINT "interview_slot_option_locks_slot_option_id_interview_slot_options_id_fk" FOREIGN KEY ("slot_option_id") REFERENCES "public"."interview_slot_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slot_option_locks" ADD CONSTRAINT "interview_slot_option_locks_availability_slot_id_interviewer_availability_slots_id_fk" FOREIGN KEY ("availability_slot_id") REFERENCES "public"."interviewer_availability_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_slot_options" ADD CONSTRAINT "interview_slot_options_interview_round_id_interview_rounds_id_fk" FOREIGN KEY ("interview_round_id") REFERENCES "public"."interview_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviewer_availability_slots" ADD CONSTRAINT "interviewer_availability_slots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviewer_availability_slots" ADD CONSTRAINT "interviewer_availability_slots_interviewer_user_id_users_id_fk" FOREIGN KEY ("interviewer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviewer_availability_slots" ADD CONSTRAINT "interviewer_availability_slots_booked_by_round_id_interview_rounds_id_fk" FOREIGN KEY ("booked_by_round_id") REFERENCES "public"."interview_rounds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_invites" ADD CONSTRAINT "talent_invites_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_invites" ADD CONSTRAINT "talent_invites_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_invites" ADD CONSTRAINT "talent_invites_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_invites" ADD CONSTRAINT "talent_invites_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_invites" ADD CONSTRAINT "talent_invites_resulting_application_id_applications_id_fk" FOREIGN KEY ("resulting_application_id") REFERENCES "public"."applications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_analysis_cache" ADD CONSTRAINT "ai_analysis_cache_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_analysis_cache" ADD CONSTRAINT "ai_analysis_cache_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports_feedbacks" ADD CONSTRAINT "reports_feedbacks_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports_feedbacks" ADD CONSTRAINT "reports_feedbacks_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_accounts_user_id" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_sessions_user_id" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_two_factors_user_id" ON "two_factors" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_two_factors_secret" ON "two_factors" USING btree ("secret");--> statement-breakpoint
CREATE INDEX "idx_verifications_identifier" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "idx_invitations_organization_id" ON "invitations" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_invitations_email" ON "invitations" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_members_organization_user" ON "members" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_members_user_id" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_organizations_verification_status" ON "organizations" USING btree ("verification_status");--> statement-breakpoint
CREATE INDEX "idx_job_collaborators_user_id" ON "job_collaborators" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_job_pipeline_stages_job_sort" ON "job_pipeline_stages" USING btree ("job_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_job_screening_questions_job_sort" ON "job_screening_questions" USING btree ("job_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_job_skills_skill_req_job" ON "job_skills" USING btree ("skill_id","requirement_type","job_id");--> statement-breakpoint
CREATE INDEX "idx_jobs_active_filter" ON "jobs" USING btree ("status","working_form","city_slug","level","published_at" DESC NULLS LAST) WHERE "jobs"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_jobs_published_salary" ON "jobs" USING btree ("salary_max_vnd_gross_equiv" DESC NULLS LAST) WHERE "jobs"."status" = 'published';--> statement-breakpoint
CREATE INDEX "idx_jobs_org_first_published" ON "jobs" USING btree ("organization_id","first_published_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_skills_category" ON "skills" USING btree ("category");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_candidate_cvs_one_default_per_user" ON "candidate_cvs" USING btree ("candidate_user_id") WHERE "candidate_cvs"."is_default" = true;--> statement-breakpoint
CREATE INDEX "idx_candidate_cvs_user_id" ON "candidate_cvs" USING btree ("candidate_user_id");--> statement-breakpoint
CREATE INDEX "idx_data_consent_logs_user_type" ON "data_consent_logs" USING btree ("user_id","consent_type","created_at");--> statement-breakpoint
CREATE INDEX "idx_job_alerts_active_frequency" ON "job_alerts" USING btree ("is_active","frequency");--> statement-breakpoint
CREATE INDEX "idx_application_events_app_created" ON "application_events" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_application_messages_app_created" ON "application_messages" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_applications_one_active_per_job" ON "applications" USING btree ("job_id","candidate_user_id") WHERE "applications"."lifecycle_state" = 'active';--> statement-breakpoint
CREATE INDEX "idx_applications_org_state_created" ON "applications" USING btree ("organization_id","lifecycle_state","created_at");--> statement-breakpoint
CREATE INDEX "idx_applications_candidate_created" ON "applications" USING btree ("candidate_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_interview_rounds_app_round" ON "interview_rounds" USING btree ("application_id","round_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_interview_scorecards_round_evaluator" ON "interview_scorecards" USING btree ("interview_round_id","evaluator_user_id");--> statement-breakpoint
CREATE INDEX "idx_interview_slot_options_round_status" ON "interview_slot_options" USING btree ("interview_round_id","status");--> statement-breakpoint
CREATE INDEX "idx_interviewer_slots_user_status_start" ON "interviewer_availability_slots" USING btree ("interviewer_user_id","status","start_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_offers_one_pending_per_application" ON "offers" USING btree ("application_id") WHERE "offers"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_offers_application_status" ON "offers" USING btree ("application_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_talent_invites_one_pending_per_org_candidate" ON "talent_invites" USING btree ("organization_id","candidate_user_id") WHERE "talent_invites"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_talent_invites_candidate_status" ON "talent_invites" USING btree ("candidate_user_id","status");--> statement-breakpoint
CREATE INDEX "idx_ai_cache_fit_lookup" ON "ai_analysis_cache" USING btree ("cv_sha256","job_id","job_content_hash");--> statement-breakpoint
CREATE INDEX "idx_ai_cache_app_lookup" ON "ai_analysis_cache" USING btree ("application_id","cv_version_no");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_org_created" ON "audit_logs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_actor_created" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_notifications_user_read_created" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "idx_reports_feedbacks_status_created" ON "reports_feedbacks" USING btree ("status","created_at");