-- Custom migration 0000: PostgreSQL extensions and immutable Vietnamese unaccent helper
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE OR REPLACE FUNCTION public.f_unaccent_vn(text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
STRICT
AS $$
  SELECT translate(lower(public.unaccent('public.unaccent', $1)), 'đ', 'd');
$$;
