-- Covers added by the uploader (fix/link-cover-image): link recipes from sites that refuse
-- our server the photo (e.g. Serious Eats) are left without a cover; the uploader can add one.
--
-- set_recipe_cover(recipe, path)  the recipe's uploader sets its cover, only while it has none.
--   The path must be a photo in their own covers folder (covers/<their id>/<uuid>.jpg) that is
--   already uploaded to recipe-pdfs. Errors: not_signed_in, invalid_path, not_found (not theirs,
--   not ready, or it already has a cover), no_file.

CREATE FUNCTION public.set_recipe_cover(p_recipe uuid, p_path text)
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
  WHERE id = p_recipe AND uploaded_by = me AND status = 'ready' AND cover_path IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_recipe_cover(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_recipe_cover(uuid, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261205000002`):
-- DROP FUNCTION public.set_recipe_cover(uuid, text);
