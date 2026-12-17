-- =============================================================================
-- VN.ITJobs v2 — Supabase Realtime Private Broadcast RLS (Production)
-- =============================================================================
-- Prerequisites on Supabase Dashboard:
--   1. Register Better Auth Custom OIDC Discovery / JWKS endpoint:
--      https://vnitjobs.me/.well-known/openid-configuration
--      (jwks_uri: https://vnitjobs.me/.well-known/jwks.json, ES256,
--       sub = user UUID, role = 'authenticated').
--   2. Apply this script on Supabase Production SQL Editor (as a privileged role
--      that owns/bypasses RLS on public.*, e.g. postgres).
--
-- Security Invariants:
--   - All 39 `public.*` tables keep `ENABLE ROW LEVEL SECURITY` with default-deny
--     for PostgREST (`anon` / `authenticated`).
--   - `private.can_subscribe_realtime_topic(text, uuid)` runs as `SECURITY DEFINER`
--     with `SET search_path = ''` so `realtime.messages` RLS can authorize private
--     broadcast subscriptions without exposing direct `SELECT` on `public.*`.
--   - Rejects NULL, unknown, banned, or soft-deleted users and banned/deleted orgs.
--   - Blocks ex-employees removed from `public.members` even if still listed in
--     `public.interview_round_interviewers`.
--   - SELECT-ONLY policy for `authenticated` clients: ZERO `INSERT` policy so
--     browsers can NEVER spoof or broadcast events directly. All events are emitted
--     server-side after PostgreSQL commit via Service Role
--     `POST /realtime/v1/api/broadcast` (`private: true`).
--   - Uses `(select auth.uid())` and `(select realtime.topic())` initPlan caching.
--   - Uses CASE regex guard before `::uuid` cast to prevent malformed topic errors.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.can_subscribe_realtime_topic(
  p_topic text,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_user_id IS NOT NULL
    AND p_topic IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users AS u
      WHERE u.id = p_user_id
        AND u.banned_at IS NULL
        AND u.deleted_at IS NULL
    )
    AND (
      CASE
        WHEN p_topic ~ '^app:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
          EXISTS (
            SELECT 1
            FROM public.applications AS a
            INNER JOIN public.organizations AS o
              ON o.id = a.organization_id
             AND o.banned_at IS NULL
             AND o.deleted_at IS NULL
            WHERE a.id = substring(p_topic from 5)::uuid
              AND (
                a.candidate_user_id = p_user_id
                OR EXISTS (
                  SELECT 1
                  FROM public.members AS m
                  WHERE m.organization_id = a.organization_id
                    AND m.user_id = p_user_id
                    AND m.role IN ('owner', 'company_admin', 'recruiter')
                )
                OR EXISTS (
                  SELECT 1
                  FROM public.members AS m
                  INNER JOIN public.job_collaborators AS jc
                    ON jc.job_id = a.job_id
                   AND jc.user_id = m.user_id
                  WHERE m.organization_id = a.organization_id
                    AND m.user_id = p_user_id
                    AND m.role = 'hiring_manager'
                )
              )
          )
        WHEN p_topic ~ '^round:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
          EXISTS (
            SELECT 1
            FROM public.interview_rounds AS ir
            INNER JOIN public.applications AS a
              ON a.id = ir.application_id
            INNER JOIN public.organizations AS o
              ON o.id = a.organization_id
             AND o.banned_at IS NULL
             AND o.deleted_at IS NULL
            WHERE ir.id = substring(p_topic from 7)::uuid
              AND (
                a.candidate_user_id = p_user_id
                OR EXISTS (
                  SELECT 1
                  FROM public.members AS m
                  WHERE m.organization_id = a.organization_id
                    AND m.user_id = p_user_id
                    AND m.role IN ('owner', 'company_admin', 'recruiter')
                )
                OR EXISTS (
                  SELECT 1
                  FROM public.members AS m
                  INNER JOIN public.job_collaborators AS jc
                    ON jc.job_id = a.job_id
                   AND jc.user_id = m.user_id
                  WHERE m.organization_id = a.organization_id
                    AND m.user_id = p_user_id
                    AND m.role = 'hiring_manager'
                )
                OR EXISTS (
                  SELECT 1
                  FROM public.interview_round_interviewers AS iri
                  INNER JOIN public.members AS m
                    ON m.organization_id = a.organization_id
                   AND m.user_id = iri.interviewer_user_id
                  WHERE iri.interview_round_id = ir.id
                    AND iri.interviewer_user_id = p_user_id
                )
              )
          )
        ELSE false
      END
    );
$$;

REVOKE ALL ON FUNCTION private.can_subscribe_realtime_topic(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.can_subscribe_realtime_topic(text, uuid) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'realtime'
      AND c.relname = 'messages'
      AND c.relrowsecurity = true
  ) THEN
    EXECUTE 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

DROP POLICY IF EXISTS "vnitjobs_realtime_select_private_channels" ON realtime.messages;

CREATE POLICY "vnitjobs_realtime_select_private_channels"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  realtime.messages.extension = 'broadcast'
  AND private.can_subscribe_realtime_topic((select realtime.topic()), (select auth.uid()))
);

-- Intentionally NO INSERT / UPDATE / DELETE policies on `realtime.messages`.
-- Default-deny blocks all client-originated broadcasts; only server Service Role publishes.
