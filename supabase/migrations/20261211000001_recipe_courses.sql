-- Recipe courses (docs/adr/0018, 11 Dec 2026): one course per recipe (starters, mains, sides, desserts,
-- baked goods, breakfast, soups, drinks, sauces, other). parse-recipe sets it from Gemini's reply, the
-- backfill-courses Edge Function sets it for older recipes (service role), and the recipe's owner or an
-- admin can change it with set_recipe_course(). Recipes has no client UPDATE policy, so that function
-- is the only way a person changes it. A recipe without a course (older, not yet backfilled) is NULL.

ALTER TABLE public.recipes
  ADD COLUMN course text
  CHECK (course IS NULL OR course IN ('Starters', 'Mains', 'Sides', 'Desserts', 'Baked goods', 'Breakfast', 'Soups', 'Drinks', 'Sauces', 'Other'));

CREATE FUNCTION public.set_recipe_course(p_recipe uuid, p_course text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := (SELECT auth.uid());
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '28000'; END IF;
  IF p_course IS NOT NULL AND p_course NOT IN ('Starters', 'Mains', 'Sides', 'Desserts', 'Baked goods', 'Breakfast', 'Soups', 'Drinks', 'Sauces', 'Other') THEN
    RAISE EXCEPTION 'invalid_course' USING ERRCODE = '22023';
  END IF;
  UPDATE public.recipes r SET course = p_course
  WHERE r.id = p_recipe
    AND (r.uploaded_by = me OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = me AND u.is_admin));
  IF NOT FOUND THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_recipe_course(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_recipe_course(uuid, text) TO authenticated;

-- Rollback (by hand):
-- DROP FUNCTION public.set_recipe_course(uuid, text);
-- ALTER TABLE public.recipes DROP COLUMN course;
