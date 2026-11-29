-- Cookbook photos, phase C3 (docs/adr/0013 point 5): the uploader can correct the book title
-- and page Gemini read. Recipes have no UPDATE policy for users (only parse-recipe writes),
-- so the change goes through this function, which checks it is the caller's own cookbook
-- recipe. Empty values clear the field. Errors are short codes: not_signed_in, not_found,
-- invalid_title, invalid_page.

CREATE FUNCTION public.set_cookbook_source(p_recipe uuid, p_title text, p_page text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  t text := nullif(regexp_replace(btrim(coalesce(p_title, '')), '\s+', ' ', 'g'), '');
  pg text := nullif(btrim(coalesce(p_page, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF t IS NOT NULL AND char_length(t) > 120 THEN RAISE EXCEPTION 'invalid_title'; END IF;
  IF pg IS NOT NULL AND (char_length(pg) > 10 OR pg !~* '^[0-9ivxlcdm]{1,6}([–-][0-9ivxlcdm]{1,6})?$') THEN
    RAISE EXCEPTION 'invalid_page';
  END IF;
  UPDATE public.recipes SET cookbook_title = t, cookbook_page = pg
  WHERE id = p_recipe AND uploaded_by = auth.uid() AND cardinality(page_photos) > 0;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_cookbook_source(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_cookbook_source(uuid, text, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261129000002`):
-- DROP FUNCTION public.set_cookbook_source(uuid, text, text);
