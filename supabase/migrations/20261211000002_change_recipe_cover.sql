-- Change or remove a cover (fix/cover-remove-change, 11 Dec 2026). Until now the uploader could only
-- add a cover while a recipe had none, and never change or remove it.
--
-- set_recipe_cover(recipe, path)   now also replaces an existing cover (same path rules as before).
-- remove_recipe_cover(recipe)      the uploader takes the cover off a ready recipe, back to no cover.
-- The app deletes the old file from storage afterwards when it was in the uploader's own covers folder.
-- Errors: not_signed_in, invalid_path, no_file, not_found (not theirs or not ready).

CREATE OR REPLACE FUNCTION public.set_recipe_cover(p_recipe uuid, p_path text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_path IS NULL OR p_path !~ ('^covers/' || me::text || '/[0-9a-f-]{36}\.jpg$') THEN
    RAISE EXCEPTION 'invalid_path';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'recipe-pdfs' AND o.name = p_path) THEN
    RAISE EXCEPTION 'no_file';
  END IF;
  UPDATE public.recipes SET cover_path = p_path
  WHERE id = p_recipe AND uploaded_by = me AND status = 'ready';
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
END;
$$;

CREATE FUNCTION public.remove_recipe_cover(p_recipe uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  UPDATE public.recipes SET cover_path = NULL
  WHERE id = p_recipe AND uploaded_by = me AND status = 'ready';
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.remove_recipe_cover(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_recipe_cover(uuid) TO authenticated;

-- Rollback (by hand): DROP FUNCTION public.remove_recipe_cover(uuid); then recreate set_recipe_cover
-- from 20261205000002 (it only sets a cover while cover_path IS NULL).
