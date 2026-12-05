-- Terms of use (3 Dec 2026): which version of the terms each person accepted, and when.
-- public.profiles.terms_version / terms_accepted_at: not readable by other users (profiles
-- grants SELECT on listed columns only, migration 20261121000003); read through my_terms(),
-- set through accept_terms().

ALTER TABLE public.profiles
  ADD COLUMN terms_version     text        CHECK (terms_version ~ '^\d{4}-\d{2}-\d{2}$'),
  ADD COLUMN terms_accepted_at timestamptz;

-- The terms version I accepted, or null.
CREATE FUNCTION public.my_terms()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT terms_version FROM public.profiles WHERE id = (SELECT auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.my_terms() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_terms() TO authenticated;

-- Records that I accept this version of the terms (a date, YYYY-MM-DD).
-- Errors: not_signed_in, invalid_version, no_profile.
CREATE FUNCTION public.accept_terms(p_version text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_version IS NULL OR p_version !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'invalid_version'; END IF;
  UPDATE public.profiles SET terms_version = p_version, terms_accepted_at = now() WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'no_profile'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.accept_terms(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_terms(text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261203000001`):
-- DROP FUNCTION public.accept_terms(text), public.my_terms();
-- ALTER TABLE public.profiles DROP COLUMN terms_accepted_at, DROP COLUMN terms_version;
