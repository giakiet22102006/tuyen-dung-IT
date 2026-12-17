-- Custom migration 0000: PostgreSQL extensions and immutable Vietnamese unaccent helper
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

--> statement-breakpoint

DO $$
DECLARE
  v_unaccent_schema text;
BEGIN
  SELECT n.nspname
  INTO v_unaccent_schema
  FROM pg_catalog.pg_extension AS e
  JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace
  WHERE e.extname = 'unaccent';

  IF v_unaccent_schema IS NULL THEN
    RAISE EXCEPTION 'Required extension "unaccent" is not installed';
  END IF;

  EXECUTE format(
    $fn$
    CREATE OR REPLACE FUNCTION public.f_unaccent_vn(text)
    RETURNS text
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
    STRICT
    AS $body$
      SELECT translate(lower(%I.unaccent('%I.unaccent'::regdictionary, $1)), 'đ', 'd');
    $body$;
    $fn$,
    v_unaccent_schema,
    v_unaccent_schema
  );
END;
$$;
