-- Custom migration 0002: GiST exclusion constraint, GIN search indexes, verified-domain trigger, and RLS on all 39 public tables

-- 1. Anti-double-booking GiST exclusion constraint for interviewer availability slots
ALTER TABLE public.interviewer_availability_slots
  ADD CONSTRAINT excl_no_overlapping_interviewer_slots
  EXCLUDE USING gist (
    interviewer_user_id WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  )
  WHERE (status IN ('open', 'booked'));

--> statement-breakpoint

-- 2. GIN search indexes for Vietnamese FTS and trigram fuzzy matching on jobs
DO $$
DECLARE
  v_trgm_schema text;
BEGIN
  SELECT n.nspname
  INTO v_trgm_schema
  FROM pg_catalog.pg_extension AS e
  JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace
  WHERE e.extname = 'pg_trgm';

  IF v_trgm_schema IS NULL THEN
    RAISE EXCEPTION 'Required extension "pg_trgm" is not installed';
  END IF;

  EXECUTE format(
    'CREATE INDEX IF NOT EXISTS idx_jobs_search_text_norm_trgm ON public.jobs USING gin (search_text_norm %I.gin_trgm_ops)',
    v_trgm_schema
  );
END;
$$;

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_jobs_search_vector
  ON public.jobs USING gin (search_vector);

--> statement-breakpoint

-- 3. Atomic verified-domain uniqueness guard across active (deleted_at IS NULL) organizations
CREATE OR REPLACE FUNCTION public.enforce_unique_verified_domains()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  d text;
  conflict_org_id uuid;
BEGIN
  IF NEW.deleted_at IS NOT NULL
     OR NEW.verified_email_domains IS NULL
     OR cardinality(NEW.verified_email_domains) = 0 THEN
    RETURN NEW;
  END IF;

  -- Acquire advisory locks in deterministic ascending order to prevent deadlocks
  FOR d IN
    SELECT DISTINCT lower(btrim(raw_domain)) AS domain_norm
    FROM unnest(NEW.verified_email_domains) AS raw_domain
    WHERE btrim(raw_domain) <> ''
    ORDER BY domain_norm ASC
  LOOP
    PERFORM pg_advisory_xact_lock(hashtext(d));

    SELECT o.id
      INTO conflict_org_id
    FROM public.organizations AS o
    WHERE o.id <> NEW.id
      AND o.deleted_at IS NULL
      AND EXISTS (
        SELECT 1
        FROM unnest(o.verified_email_domains) AS existing_domain
        WHERE lower(btrim(existing_domain)) = d
      )
    LIMIT 1;

    IF conflict_org_id IS NOT NULL THEN
      RAISE EXCEPTION 'Verified email domain "%" is already claimed by active organization %',
        d, conflict_org_id
        USING ERRCODE = '23505',
              CONSTRAINT = 'trg_organizations_unique_verified_domains';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_organizations_unique_verified_domains ON public.organizations;

--> statement-breakpoint

CREATE TRIGGER trg_organizations_unique_verified_domains
  BEFORE INSERT OR UPDATE OF verified_email_domains, deleted_at
  ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_unique_verified_domains();

--> statement-breakpoint

-- 4. Defense-in-depth: enable RLS (default-deny for PostgREST anon/authenticated) on all 39 public tables
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;
