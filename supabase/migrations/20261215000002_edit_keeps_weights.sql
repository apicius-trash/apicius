-- Editing keeps ingredient weights (docs/adr/0026 point 10, step f).
-- save_recipe_edit rewrites every ingredient row, so it used to drop weight_g. The edit form now sends each
-- line's weight (src/lib/recipeEdit.js keepWeights: kept or scaled when only the amount changed, null when the
-- name or unit changed or the line is new) and this stores it, between 0.1 and 50,000 g or null.
-- When a line with an amount has no weight after the edit, recipes.weights_estimated_at is cleared so the
-- admin backfill-ingredient-weights can estimate it (it only fills empty weights). Same signature as before,
-- so grants stay; no new table and no policy change.

CREATE OR REPLACE FUNCTION public.save_recipe_edit(
  p_recipe uuid, p_name text, p_prep integer, p_cook integer, p_ingredients jsonb, p_mode text DEFAULT 'replace'
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me     uuid := auth.uid();
  nm     text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  src    public.recipes;
  target uuid;
  n      integer;
  bad    integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT * INTO src FROM public.recipes WHERE id = p_recipe AND status = 'ready';
  IF NOT FOUND OR (src.is_copy AND NOT private.can_read_copy(src.id, src.uploaded_by)) THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('replace', 'copy') THEN RAISE EXCEPTION 'invalid_mode'; END IF;
  IF p_mode = 'replace' AND src.uploaded_by IS DISTINCT FROM me THEN RAISE EXCEPTION 'not_yours'; END IF;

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
     OR (jsonb_typeof(e.x->'quantity') = 'number' AND (e.x->>'quantity')::numeric NOT BETWEEN 0 AND 100000)
     OR (e.x ? 'weight_g' AND jsonb_typeof(e.x->'weight_g') NOT IN ('number', 'null'))
     OR (jsonb_typeof(e.x->'weight_g') = 'number' AND (e.x->>'weight_g')::numeric NOT BETWEEN 0.1 AND 50000);
  IF bad > 0 THEN RAISE EXCEPTION 'invalid_ingredients'; END IF;

  IF p_mode = 'copy' THEN
    target := gen_random_uuid();
    -- Every column of the original, then the copy's own values (so new recipe columns are copied too).
    INSERT INTO public.recipes
    SELECT (jsonb_populate_record(NULL::public.recipes, to_jsonb(src) || jsonb_build_object(
      'id', target, 'uploaded_by', me, 'created_at', now(), 'status', 'ready',
      'storage_path', NULL, 'cover_path', NULL, 'page_photos', '[]'::jsonb, 'page_images', '[]'::jsonb,
      'content_hash', NULL, 'ingredient_fingerprint', NULL,
      'is_copy', true, 'copied_from', CASE WHEN src.is_copy THEN src.copied_from ELSE src.id END
    ))).*;
  ELSE
    target := p_recipe;
  END IF;

  -- One statement: the source's old rows are still visible for keeping canonical names while the
  -- target's rows are replaced (all parts of a statement see the same snapshot).
  WITH incoming AS (
    SELECT e.ord::integer AS display_order,
           btrim(e.x->>'name') AS name,
           CASE WHEN jsonb_typeof(e.x->'quantity') = 'number' THEN (e.x->>'quantity')::numeric END AS quantity,
           nullif(btrim(coalesce(e.x->>'unit', '')), '') AS unit,
           nullif(btrim(coalesce(e.x->>'preparation', '')), '') AS preparation,
           CASE WHEN jsonb_typeof(e.x->'weight_g') = 'number' THEN round((e.x->>'weight_g')::numeric, 1) END AS weight_g,
           coalesce(
             (SELECT o.canonical_name FROM public.ingredients o
               WHERE o.recipe_id = p_recipe AND o.id::text = e.x->>'id' AND o.name = btrim(e.x->>'name')),
             nullif(lower(btrim(coalesce(e.x->>'canonical_name', ''))), ''),
             lower(btrim(e.x->>'name'))
           ) AS canonical_name
    FROM jsonb_array_elements(p_ingredients) WITH ORDINALITY e(x, ord)
  ), removed AS (
    DELETE FROM public.ingredients WHERE recipe_id = target RETURNING 1
  )
  INSERT INTO public.ingredients (recipe_id, name, quantity, unit, preparation, display_order, canonical_name, weight_g)
  SELECT target, i.name, i.quantity, i.unit, i.preparation, i.display_order, i.canonical_name, i.weight_g
  FROM incoming i ORDER BY i.display_order;

  UPDATE public.recipes
  SET name = nm, prep_time_minutes = p_prep, cook_time_minutes = p_cook, edited_at = now(), edited_by = me,
      -- A line that lost its weight (renamed, new unit, new line) lets the admin backfill fill it in again.
      weights_estimated_at = CASE WHEN EXISTS (
        SELECT 1 FROM public.ingredients w
        WHERE w.recipe_id = target AND w.weight_g IS NULL AND w.quantity IS NOT NULL
          AND lower(btrim(coalesce(w.unit, ''))) !~ '^(g|kg|oz|lb|lbs|grams?|kilograms?|ounces?|pounds?)$'
      ) THEN NULL ELSE weights_estimated_at END
  WHERE id = target;
  RETURN target;
END;
$$;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261215000002`):
-- re-run the CREATE FUNCTION public.save_recipe_edit(...) from 20261206000004_recipe_copies.sql as CREATE OR REPLACE.
