-- =============================================================================
-- VN.ITJobs v2 — Supabase Realtime Private Broadcast RLS (Production)
-- =============================================================================
-- Prerequisites on Supabase Dashboard:
--   1. Register Better Auth Custom OIDC JWKS endpoint:
--      https://vnitjobs.me/.well-known/jwks.json (ES256, sub = user UUID, role = 'authenticated').
--   2. Apply this script on Supabase Production SQL Editor (runs on `realtime.messages`).
--
-- Security Invariants:
--   - ENABLE ROW LEVEL SECURITY on `realtime.messages`.
--   - SELECT-ONLY policy for `authenticated` clients: ZERO `INSERT` policy so browsers
--     can NEVER spoof or broadcast events directly. All events are emitted server-side
--     after PostgreSQL commit via Service Role `POST /realtime/v1/api/broadcast` (`private: true`).
--   - Uses `(select auth.uid())` and `(select realtime.topic())` initPlan caching.
--   - Uses CASE regex guard before `::uuid` cast to prevent malformed topic cast errors.
-- =============================================================================

ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vnitjobs_realtime_select_private_channels" ON realtime.messages;

CREATE POLICY "vnitjobs_realtime_select_private_channels"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  realtime.messages.extension = 'broadcast'
  AND (
    CASE
      WHEN (select realtime.topic()) ~ '^app:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
        EXISTS (
          SELECT 1
          FROM public.applications a
          WHERE a.id = substring((select realtime.topic()) from 5)::uuid
            AND (
              a.candidate_user_id = (select auth.uid())
              OR EXISTS (
                SELECT 1
                FROM public.members m
                WHERE m.organization_id = a.organization_id
                  AND m.user_id = (select auth.uid())
                  AND m.role IN ('owner', 'company_admin', 'recruiter')
              )
              OR EXISTS (
                SELECT 1
                FROM public.members m
                INNER JOIN public.job_collaborators jc
                  ON jc.job_id = a.job_id
                 AND jc.user_id = m.user_id
                WHERE m.organization_id = a.organization_id
                  AND m.user_id = (select auth.uid())
                  AND m.role = 'hiring_manager'
              )
            )
        )
      WHEN (select realtime.topic()) ~ '^round:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
        EXISTS (
          SELECT 1
          FROM public.interview_rounds ir
          INNER JOIN public.applications a
            ON a.id = ir.application_id
          WHERE ir.id = substring((select realtime.topic()) from 7)::uuid
            AND (
              a.candidate_user_id = (select auth.uid())
              OR EXISTS (
                SELECT 1
                FROM public.members m
                WHERE m.organization_id = a.organization_id
                  AND m.user_id = (select auth.uid())
                  AND m.role IN ('owner', 'company_admin', 'recruiter')
              )
              OR EXISTS (
                SELECT 1
                FROM public.members m
                INNER JOIN public.job_collaborators jc
                  ON jc.job_id = a.job_id
                 AND jc.user_id = m.user_id
                WHERE m.organization_id = a.organization_id
                  AND m.user_id = (select auth.uid())
                  AND m.role = 'hiring_manager'
              )
              OR EXISTS (
                SELECT 1
                FROM public.interview_round_interviewers iri
                WHERE iri.interview_round_id = ir.id
                  AND iri.interviewer_user_id = (select auth.uid())
              )
            )
        )
      ELSE false
    END
  )
);

-- Intentionally NO INSERT / UPDATE / DELETE policies on `realtime.messages`.
-- Default-deny blocks all client-originated broadcasts; only server Service Role publishes.
