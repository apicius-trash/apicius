-- Recipe editing, step (c) of ADR 0015: private copies.
--
-- public.recipes.is_copy / copied_from
--   A copy is someone's edited version of a recipe. It has no files of its own (no PDF, cover,
--   page photos or page images; the app shows the original's through copied_from) and no
--   ingredient fingerprint (duplicate checks ignore it). copied_from always points at the recipe
--   that holds the files (a copy of a copy points at the same original) and becomes null when the
--   original is deleted; the copy stays (ADR 0015 point 6).
-- Who reads what (ADR 0015 point 4): every recipe that is not a copy, plus copies made by you or
--   someone in your household, plus copies shared with you (recipe_shares). Ingredients, step
--   images, swaps and public comments follow their recipe (their read policies now ask whether
--   the recipe is readable).
-- save_recipe_edit(recipe, name, prep, cook, ingredients, mode)  replaces the step (b) version:
--   mode 'replace' — only the recipe's uploader (also for their own copies), as before;
--   mode 'copy'    — anyone who can read the recipe; makes a new private copy with the edits and
--                    returns its id. The copy starts with the original's steps, servings, cuisine,
--                    nutrition and source link; shares, comments, cooked counts and swaps start empty.
--   Errors: not_signed_in, not_found, not_yours, invalid_mode, invalid_name, invalid_time,
--   invalid_ingredients (and the 20-an-hour upload limit, which counts copies).

ALTER TABLE public.recipes
  ADD COLUMN is_copy boolean NOT NULL DEFAULT false,
  ADD COLUMN copied_from uuid REFERENCES public.recipes(id) ON DELETE SET NULL;
CREATE INDEX recipes_copied_from_idx ON public.recipes (copied_from) WHERE copied_from IS NOT NULL;

ALTER TABLE public.recipes DROP CONSTRAINT recipes_has_source;
ALTER TABLE public.recipes ADD CONSTRAINT recipes_has_source
  CHECK (is_copy OR storage_path IS NOT NULL OR source_url IS NOT NULL OR cardinality(page_photos) > 0);
ALTER TABLE public.recipes ADD CONSTRAINT recipes_copy_has_no_files
  CHECK (NOT is_copy OR (storage_path IS NULL AND cover_path IS NULL AND cardinality(page_photos) = 0
                         AND cardinality(page_images) = 0 AND ingredient_fingerprint IS NULL));
ALTER TABLE public.recipes ADD CONSTRAINT recipes_only_copies_have_original
  CHECK (copied_from IS NULL OR is_copy);

-- Whether I may read a copy owned by p_owner (I made it, my household did, or it was shared with me).
CREATE FUNCTION private.can_read_copy(p_recipe uuid, p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND (
    p_owner = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.household_members a JOIN public.household_members b ON b.household_id = a.household_id
               WHERE a.user_id = (SELECT auth.uid()) AND b.user_id = p_owner)
    OR EXISTS (SELECT 1 FROM public.recipe_shares s WHERE s.recipe_id = p_recipe AND s.to_user = (SELECT auth.uid()))
  )
$$;
REVOKE EXECUTE ON FUNCTION private.can_read_copy(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_copy(uuid, uuid) TO authenticated;

DROP POLICY "authenticated users can read all recipes" ON public.recipes;
CREATE POLICY "signed-in users read recipes, and copies they may see"
  ON public.recipes FOR SELECT TO authenticated
  USING (NOT is_copy OR private.can_read_copy(id, uploaded_by));

-- Things that belong to a recipe follow it: the EXISTS runs under the recipes policy above.
DROP POLICY "authenticated users can read all ingredients" ON public.ingredients;
CREATE POLICY "signed-in users read ingredients of recipes they may see"
  ON public.ingredients FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = ingredients.recipe_id));

DROP POLICY "authenticated users can read all recipe step images" ON public.recipe_step_images;
CREATE POLICY "signed-in users read step images of recipes they may see"
  ON public.recipe_step_images FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_step_images.recipe_id));

DROP POLICY "signed-in users can read recipe swaps" ON public.recipe_swaps;
CREATE POLICY "signed-in users read swaps of recipes they may see"
  ON public.recipe_swaps FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_swaps.recipe_id));

DROP POLICY "signed-in users can read recipe comments" ON public.recipe_comments;
CREATE POLICY "signed-in users read comments on recipes they may see"
  ON public.recipe_comments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_comments.recipe_id));

DROP FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb);

CREATE FUNCTION public.save_recipe_edit(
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
     OR (jsonb_typeof(e.x->'quantity') = 'number' AND (e.x->>'quantity')::numeric NOT BETWEEN 0 AND 100000);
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
  INSERT INTO public.ingredients (recipe_id, name, quantity, unit, preparation, display_order, canonical_name)
  SELECT target, i.name, i.quantity, i.unit, i.preparation, i.display_order, i.canonical_name
  FROM incoming i ORDER BY i.display_order;

  UPDATE public.recipes
  SET name = nm, prep_time_minutes = p_prep, cook_time_minutes = p_cook, edited_at = now(), edited_by = me
  WHERE id = target;
  RETURN target;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261206000004`):
-- Delete copies first: DELETE FROM public.recipes WHERE is_copy;
-- DROP FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text); then recreate the
--   5-argument version from 20261206000003;
-- restore the four read policies with USING (true) and their old names (recipes, ingredients,
--   recipe_step_images, recipe_swaps, recipe_comments);
-- DROP FUNCTION private.can_read_copy(uuid, uuid);
-- ALTER TABLE public.recipes DROP CONSTRAINT recipes_only_copies_have_original, DROP CONSTRAINT recipes_copy_has_no_files,
--   DROP CONSTRAINT recipes_has_source; re-add recipes_has_source without is_copy (20261129000001);
-- ALTER TABLE public.recipes DROP COLUMN copied_from, DROP COLUMN is_copy;
