-- Migration 0003: Expand ai_analysis_cache types for v2.7-B (zero-downtime NOT VALID + VALIDATE)
ALTER TABLE public.ai_analysis_cache
  DROP CONSTRAINT IF EXISTS chk_ai_analysis_cache_type;

--> statement-breakpoint

ALTER TABLE public.ai_analysis_cache
  ADD CONSTRAINT chk_ai_analysis_cache_type
  CHECK (
    analysis_type IN (
      'jd_cv_fit',
      'screening_summary',
      'interview_kit',
      'jd_linter',
      'scam_moderation',
      'cv_profile_autofill',
      'interview_prep'
    )
  ) NOT VALID;

--> statement-breakpoint

ALTER TABLE public.ai_analysis_cache
  VALIDATE CONSTRAINT chk_ai_analysis_cache_type;

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_ai_cache_autofill_key
  ON public.ai_analysis_cache (cache_key text_pattern_ops)
  WHERE analysis_type = 'cv_profile_autofill';
