-- Recipe editing, step (b) of ADR 0015: the uploader edits their own recipe and replaces it.
--
-- public.recipes.edited_at / edited_by   when and by whom a recipe was last edited (null = as parsed);
--                                        Reparse (step e) will warn when these are set
-- save_recipe_edit(recipe, name, prep, cook, ingredients)
--   Only the recipe's uploader, only a ready recipe. Replaces the name, prep and cook minutes and
--   the whole ingredient list (in the order given). ingredients is a JSON array of
--   { id?, name, quantity?, unit?, preparation?, canonical_name? }: a row whose id is one of this
--   recipe's ingredients and whose name is unchanged keeps its canonical_name (the search /
--   shopping name parse-recipe chose); a new or renamed row takes the canonical_name sent
--   (src/lib/recipeEdit.js canonicalGuess) or its lower-cased name. Limits match
--   src/lib/recipeEdit.js EDIT_LIMITS. Errors: not_signed_in, not_found, invalid_name,
--   invalid_time, invalid_ingredients.
-- Nothing else changes: steps, nutrition (re-estimated in step d), swaps, shares, comments and
-- cooked counts stay on the recipe. Copies for other people come in step (c).

ALTER TABLE public.recipes
  ADD COLUMN edited_at timestamptz,
  ADD COLUMN edited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE FUNCTION public.save_recipe_edit(
  p_recipe uuid, p_name text, p_prep integer, p_cook integer, p_ingredients jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me    uuid := auth.uid();
  nm    text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  n     integer;
  bad   integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE id = p_recipe AND uploaded_by = me AND status = 'ready') THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  IF char_length(nm) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF (p_prep IS NOT NULL AND p_prep NOT BETWEEN 0 AND 1440) OR (p_cook IS NOT NULL AND p_cook NOT BETWEEN 0 AND 1440) THEN
    RAISE EXCEPTION 'invalid_time';
  END IF;
  IF p_ingredients IS NULL OR jsonb_typeof(p_ingredients) <> 'array' THEN RAISE EXCEPTION 'invalid_ingredients'; END IF;
  n := jsonb_array_length(p_ingredients);
  IF n NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_ingredients'; END IF;

  SELECT count(*) INTO bad
  FROM jsonb_array_elements(p_ingredients) e(x)
  WHERE jsonb_typeof(e.x) <> 'object'
     OR char_length(btrim(coalesce(e.x->>'name', ''))) NOT BETWEEN 1 AND 120
     OR char_length(coalesce(e.x->>'unit', '')) > 20
     OR char_length(coalesce(e.x->>'preparation', '')) > 120
     OR char_length(coalesce(e.x->>'canonical_name', '')) > 120
     OR (e.x ? 'quantity' AND jsonb_typeof(e.x->'quantity') NOT IN ('number', 'null'))
     OR (jsonb_typeof(e.x->'quantity') = 'number' AND (e.x->>'quantity')::numeric NOT BETWEEN 0 AND 100000);
  IF bad > 0 THEN RAISE EXCEPTION 'invalid_ingredients'; END IF;

  -- One statement: the old rows are still visible for keeping canonical names while they are
  -- deleted (all parts of a statement see the same snapshot).
  WITH incoming AS (
    SELECT e.ord::integer AS display_order,
           btrim(e.x->>'name') AS name,
           CASE WHEN jsonb_typeof(e.x->'quantity') = 'number' THEN (e.x->>'quantity')::numeric END AS quantity,
           nullif(btrim(coalesce(e.x->>'unit', '')), '') AS unit,
           nullif(btrim(coalesce(e.x->>'preparation', '')), '') AS preparation,
           coalesce(
             (SELECT o.canonical_name FROM public.ingredients o
               WHERE o.recipe_id = p_recipe AND o.id::text = e.x->>'id' AND o.name = btrim(e.x->>'name')),
             nullif(lower(btrim(coalesce(e.x->>'canonical_name', ''))), ''),
             lower(btrim(e.x->>'name'))
           ) AS canonical_name
    FROM jsonb_array_elements(p_ingredients) WITH ORDINALITY e(x, ord)
  ), removed AS (
    DELETE FROM public.ingredients WHERE recipe_id = p_recipe RETURNING 1
  )
  INSERT INTO public.ingredients (recipe_id, name, quantity, unit, preparation, display_order, canonical_name)
  SELECT p_recipe, i.name, i.quantity, i.unit, i.preparation, i.display_order, i.canonical_name
  FROM incoming i ORDER BY i.display_order;

  UPDATE public.recipes
  SET name = nm, prep_time_minutes = p_prep, cook_time_minutes = p_cook, edited_at = now(), edited_by = me
  WHERE id = p_recipe;
  RETURN p_recipe;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261206000003`):
-- DROP FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb);
-- ALTER TABLE public.recipes DROP COLUMN edited_by, DROP COLUMN edited_at;
