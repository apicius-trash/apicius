-- Editing recipe steps (docs/adr/0028, step c).
--
-- recipes.step_photo_ids: for a COPY, which of the original's step photo rows (recipe_step_images.id) each of
--   its steps shows: a jsonb array with one uuid or null per step. NULL on originals (they use the photo rows'
--   step_index) and on a copy whose original was deleted (it loses its step photos, like its cover). A copy
--   holds no file paths (ADR 0015), so the storage rules do not change. Ids do not change when the original's
--   steps are reordered, so copies keep their photos.
-- private.step_photo_ids_by_index(original, step count): an original's photos by step number as such a list,
--   under the page's fail-safe (every step has a photo, or it is a link recipe); NULL otherwise.
-- Existing copies get their list filled in below, from the original's photos as they are today.
-- save_recipe_edit gains p_steps (default NULL = steps untouched): [{ text, photo }], 1 to 40 steps of 1 to 1500
--   characters, a photo being the id of one of the original's step photo rows. For an original replaced by its
--   uploader the kept photo rows move to their steps' new numbers and the rest are deleted (their files stay in
--   storage); for a copy, or a replaced copy, the list above is stored. When the steps' text changes on a replace,
--   the recipe's saved swap options are deleted (picks that used one return to the original through the foreign
--   key). The old six-argument function is dropped (a second overload would make rpc calls ambiguous).
--   No new table and no policy change.

ALTER TABLE public.recipes
  ADD COLUMN step_photo_ids jsonb
  CHECK (step_photo_ids IS NULL OR jsonb_typeof(step_photo_ids) = 'array');

CREATE FUNCTION private.step_photo_ids_by_index(p_original uuid, p_count integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_original IS NULL OR p_count IS NULL OR p_count < 1 THEN NULL
    WHEN coalesce((SELECT r.source_url IS NOT NULL FROM public.recipes r WHERE r.id = p_original), false)
      OR (SELECT count(*) = p_count AND count(DISTINCT step_index) = p_count AND min(step_index) = 0 AND max(step_index) = p_count - 1
          FROM public.recipe_step_images WHERE recipe_id = p_original)
    THEN (SELECT jsonb_agg((SELECT i.id FROM public.recipe_step_images i WHERE i.recipe_id = p_original AND i.step_index = g - 1) ORDER BY g)
          FROM generate_series(1, p_count) g)
  END
$$;
REVOKE EXECUTE ON FUNCTION private.step_photo_ids_by_index(uuid, integer) FROM PUBLIC, anon, authenticated;

UPDATE public.recipes c
SET step_photo_ids = private.step_photo_ids_by_index(c.copied_from, jsonb_array_length(c.steps))
WHERE c.is_copy AND c.copied_from IS NOT NULL AND c.step_photo_ids IS NULL
  AND jsonb_typeof(c.steps) = 'array' AND jsonb_array_length(c.steps) > 0;

DROP FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text);

CREATE FUNCTION public.save_recipe_edit(
  p_recipe uuid, p_name text, p_prep integer, p_cook integer, p_ingredients jsonb, p_mode text DEFAULT 'replace',
  p_steps jsonb DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me     uuid := auth.uid();
  nm     text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  src    public.recipes;
  target uuid;
  n      integer;
  bad    integer;
  m      integer;
  root   uuid := NULL;     -- whose step photos the steps may use: the original (an original is its own root)
  new_steps  jsonb := NULL;
  new_photos jsonb := NULL;
  ids_value  jsonb := NULL; -- a copy's step_photo_ids to store, when set_ids
  set_ids    boolean := false;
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

  -- Steps (docs/adr/0028): [{ text, photo }], 1 to 40 steps of 1 to 1500 characters, each photo (the id of one
  -- of the original's step photo rows) used by at most one step. A photo id that is not the original's is ignored.
  root := CASE WHEN src.is_copy THEN src.copied_from ELSE src.id END;
  IF p_steps IS NOT NULL THEN
    IF jsonb_typeof(p_steps) <> 'array' THEN RAISE EXCEPTION 'invalid_steps'; END IF;
    m := jsonb_array_length(p_steps);
    IF m NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'invalid_steps'; END IF;
    SELECT count(*) INTO bad
    FROM jsonb_array_elements(p_steps) e(x)
    WHERE jsonb_typeof(e.x) <> 'object'
       OR jsonb_typeof(e.x->'text') IS DISTINCT FROM 'string'
       OR char_length(btrim(regexp_replace(e.x->>'text', '\s+', ' ', 'g'))) NOT BETWEEN 1 AND 1500
       OR (e.x ? 'photo' AND jsonb_typeof(e.x->'photo') NOT IN ('string', 'null'))
       OR (jsonb_typeof(e.x->'photo') = 'string' AND (e.x->>'photo') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
    IF bad > 0 THEN RAISE EXCEPTION 'invalid_steps'; END IF;
    SELECT count(*) - count(DISTINCT lower(e.x->>'photo')) INTO bad
    FROM jsonb_array_elements(p_steps) e(x) WHERE jsonb_typeof(e.x->'photo') = 'string';
    IF bad > 0 THEN RAISE EXCEPTION 'invalid_steps'; END IF;

    SELECT jsonb_agg(btrim(regexp_replace(e.x->>'text', '\s+', ' ', 'g')) ORDER BY e.ord),
           jsonb_agg(CASE WHEN i.id IS NOT NULL THEN to_jsonb(i.id) ELSE 'null'::jsonb END ORDER BY e.ord)
      INTO new_steps, new_photos
    FROM jsonb_array_elements(p_steps) WITH ORDINALITY e(x, ord)
    LEFT JOIN public.recipe_step_images i ON i.recipe_id = root AND i.id::text = lower(e.x->>'photo');
  END IF;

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

  -- Step photos and swaps follow the steps (ADR 0028 points 4, 5 and 7).
  IF p_steps IS NOT NULL AND p_mode = 'replace' AND NOT src.is_copy THEN
    -- An original: each kept photo row moves to its step's new number; rows no step names are deleted.
    UPDATE public.recipe_step_images SET step_index = step_index + 1000 WHERE recipe_id = target;
    DELETE FROM public.recipe_step_images i
    WHERE i.recipe_id = target
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(new_photos) t(v) WHERE t.v = i.id::text);
    UPDATE public.recipe_step_images i SET step_index = t.ord::integer - 1
    FROM jsonb_array_elements_text(new_photos) WITH ORDINALITY t(v, ord)
    WHERE i.recipe_id = target AND t.v = i.id::text;
  ELSIF p_steps IS NOT NULL THEN
    -- A copy holds no files: it keeps the list of the original's photos its steps show.
    ids_value := new_photos;
    set_ids := true;
  ELSIF p_mode = 'copy' AND NOT src.is_copy THEN
    -- A new copy of an original whose steps were not sent: its steps are the original's, photo for photo.
    ids_value := private.step_photo_ids_by_index(src.id, CASE WHEN jsonb_typeof(src.steps) = 'array' THEN jsonb_array_length(src.steps) END);
    set_ids := true;
  END IF;
  -- Edited steps no longer match the saved swap options, which hold steps rewritten from the old ones.
  IF p_steps IS NOT NULL AND p_mode = 'replace' AND jsonb_typeof(src.steps) = 'array' AND new_steps IS DISTINCT FROM (
    SELECT jsonb_agg(btrim(regexp_replace(t.s, '\s+', ' ', 'g')) ORDER BY t.o)
    FROM jsonb_array_elements_text(src.steps) WITH ORDINALITY t(s, o)
  ) THEN
    DELETE FROM public.recipe_swaps WHERE recipe_id = target;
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
      steps = coalesce(new_steps, steps),
      step_photo_ids = CASE WHEN set_ids THEN ids_value ELSE step_photo_ids END,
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

REVOKE EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text, jsonb) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261216000001`):
--   DROP FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text, jsonb);
--   re-run the CREATE FUNCTION public.save_recipe_edit(...) from 20261215000002_edit_keeps_weights.sql, then
--   REVOKE EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text) FROM PUBLIC, anon;
--   GRANT EXECUTE ON FUNCTION public.save_recipe_edit(uuid, text, integer, integer, jsonb, text) TO authenticated;
--   DROP FUNCTION private.step_photo_ids_by_index(uuid, integer);
--   ALTER TABLE public.recipes DROP COLUMN step_photo_ids;
