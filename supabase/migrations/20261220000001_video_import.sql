-- Recipes from an uploaded cooking video (docs/adr/0036), step (c): the tables and rules.
--
-- public.recipes.from_video      true for a recipe made from a video (the source stays known after the file is deleted).
-- public.recipes.video_path      the file in the recipe-videos bucket: <uploader id>/<recipe id>.<ext>. Set by the uploader
--                                when adding the recipe; parse-recipe deletes the file after parsing and clears it.
-- public.recipes.video_creator   the creator's name or handle (1 to 80 characters, plain text: no links, ADR 0016).
-- public.ingredients.amount_estimated
--                                true when the amount was only guessed from what the video shows (shown as ~2 tbsp).
--
-- Sources: a video recipe has neither a PDF nor a link nor photos. A copy of one holds no video file.
-- Limit: 5 video imports per person per 24 hours (a trigger, next to the 20-an-hour upload limit).
-- Storage: a private bucket, 50 MB, MP4 / MOV / WebM; uploads only into your own folder; reading only
-- your own folder and admins (parse-recipe uses the service role).
-- save_recipe_edit keeps amount_estimated (sent per line by the edit form) and never copies a video file.

ALTER TABLE public.recipes
  ADD COLUMN from_video boolean NOT NULL DEFAULT false,
  ADD COLUMN video_path text,
  ADD COLUMN video_creator text CONSTRAINT recipes_video_creator_len CHECK (char_length(video_creator) BETWEEN 1 AND 80)
    CONSTRAINT recipes_video_creator_plain CHECK (
      video_creator !~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]'
    );

ALTER TABLE public.recipes
  ADD CONSTRAINT recipes_video_path_needs_video CHECK (video_path IS NULL OR from_video),
  ADD CONSTRAINT recipes_video_path_own_folder CHECK (
    video_path IS NULL OR uploaded_by IS NULL
    OR (video_path LIKE uploaded_by::text || '/%' AND position('..' in video_path) = 0)
  ),
  ADD CONSTRAINT recipes_video_only_source CHECK (
    NOT from_video OR (storage_path IS NULL AND source_url IS NULL AND cardinality(page_photos) = 0)
  );

ALTER TABLE public.recipes DROP CONSTRAINT recipes_has_source;
ALTER TABLE public.recipes ADD CONSTRAINT recipes_has_source
  CHECK (is_copy OR from_video OR storage_path IS NOT NULL OR source_url IS NOT NULL OR cardinality(page_photos) > 0);

ALTER TABLE public.recipes DROP CONSTRAINT recipes_copy_has_no_files;
ALTER TABLE public.recipes ADD CONSTRAINT recipes_copy_has_no_files
  CHECK (NOT is_copy OR (storage_path IS NULL AND cover_path IS NULL AND cardinality(page_photos) = 0
                         AND cardinality(page_images) = 0 AND ingredient_fingerprint IS NULL AND video_path IS NULL));

ALTER TABLE public.ingredients ADD COLUMN amount_estimated boolean NOT NULL DEFAULT false;

-- What the browser may set on a new recipe row (migration 20261206000001): the three new columns, own folder only.
GRANT INSERT (from_video, video_path, video_creator) ON public.recipes TO authenticated;

DROP POLICY "authenticated users can insert recipes" ON public.recipes;
CREATE POLICY "authenticated users can insert recipes"
  ON public.recipes FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND status = 'pending'
    AND (storage_path IS NULL OR storage_path LIKE 'recipes/' || (SELECT auth.uid())::text || '/%')
    AND (cover_path   IS NULL OR cover_path   LIKE 'covers/'  || (SELECT auth.uid())::text || '/%')
    AND (video_path   IS NULL OR video_path   LIKE (SELECT auth.uid())::text || '/%')
    AND NOT EXISTS (
      SELECT 1 FROM unnest(page_photos) AS p(path)
      WHERE p.path NOT LIKE 'pages/' || (SELECT auth.uid())::text || '/%'
    )
  );

-- 5 video imports per person per 24 hours (ADR 0036 point 4); a copy someone saves from an edit does not count.
CREATE FUNCTION public.check_video_import_limit()
RETURNS TRIGGER AS $func$
BEGIN
  IF NEW.from_video AND NOT NEW.is_copy AND (
    SELECT COUNT(*)
    FROM public.recipes
    WHERE uploaded_by = NEW.uploaded_by
      AND from_video AND NOT is_copy
      AND created_at > now() - INTERVAL '24 hours'
  ) >= 5 THEN
    RAISE EXCEPTION 'Video import limit exceeded. Maximum 5 video imports per day.';
  END IF;

  RETURN NEW;
END;
$func$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';
REVOKE EXECUTE ON FUNCTION public.check_video_import_limit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enforce_video_import_limit
  BEFORE INSERT ON public.recipes
  FOR EACH ROW
  EXECUTE FUNCTION public.check_video_import_limit();

-- Storage --------------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('recipe-videos', 'recipe-videos', false, 52428800, ARRAY['video/mp4', 'video/quicktime', 'video/webm'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "recipe-videos: upload to own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'recipe-videos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "recipe-videos: delete in own folder"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'recipe-videos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "recipe-videos: read own folder, or as an admin"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'recipe-videos'
    AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
         OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
  );

-- save_recipe_edit: the same function as 20261216000001, plus amount_estimated per line and no video file on a copy.
CREATE OR REPLACE FUNCTION public.save_recipe_edit(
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
     OR (jsonb_typeof(e.x->'weight_g') = 'number' AND (e.x->>'weight_g')::numeric NOT BETWEEN 0.1 AND 50000)
     OR (e.x ? 'amount_estimated' AND jsonb_typeof(e.x->'amount_estimated') NOT IN ('boolean', 'null'));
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
      'storage_path', NULL, 'cover_path', NULL, 'page_photos', '[]'::jsonb, 'page_images', '[]'::jsonb, 'video_path', NULL,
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
           coalesce(CASE WHEN jsonb_typeof(e.x->'amount_estimated') = 'boolean' THEN (e.x->>'amount_estimated')::boolean END, false) AS amount_estimated,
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
  INSERT INTO public.ingredients (recipe_id, name, quantity, unit, preparation, display_order, canonical_name, weight_g, amount_estimated)
  SELECT target, i.name, i.quantity, i.unit, i.preparation, i.display_order, i.canonical_name, i.weight_g, i.amount_estimated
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

-- Rollback (run manually, then `supabase migration repair --status reverted 20261220000001`).
-- Empty the bucket first (Storage -> recipe-videos -> delete all), delete video recipes, then:
--   re-run the CREATE FUNCTION public.save_recipe_edit(...) from 20261216000001_edit_steps.sql (as CREATE OR REPLACE);
--   DROP TRIGGER enforce_video_import_limit ON public.recipes;
--   DROP FUNCTION public.check_video_import_limit();
--   DROP POLICY "recipe-videos: read own folder, or as an admin" ON storage.objects;
--   DROP POLICY "recipe-videos: delete in own folder" ON storage.objects;
--   DROP POLICY "recipe-videos: upload to own folder" ON storage.objects;
--   DELETE FROM storage.buckets WHERE id = 'recipe-videos';
--   DROP POLICY "authenticated users can insert recipes" ON public.recipes;
--   re-create it as in 20261206000001_recipe_insert_columns.sql (without the video_path line);
--   REVOKE INSERT (from_video, video_path, video_creator) ON public.recipes FROM authenticated;
--   ALTER TABLE public.ingredients DROP COLUMN amount_estimated;
--   ALTER TABLE public.recipes DROP CONSTRAINT recipes_copy_has_no_files;
--   ALTER TABLE public.recipes ADD CONSTRAINT recipes_copy_has_no_files
--     CHECK (NOT is_copy OR (storage_path IS NULL AND cover_path IS NULL AND cardinality(page_photos) = 0
--                            AND cardinality(page_images) = 0 AND ingredient_fingerprint IS NULL));
--   ALTER TABLE public.recipes DROP CONSTRAINT recipes_has_source;
--   ALTER TABLE public.recipes ADD CONSTRAINT recipes_has_source
--     CHECK (is_copy OR storage_path IS NOT NULL OR source_url IS NOT NULL OR cardinality(page_photos) > 0);
--   ALTER TABLE public.recipes DROP CONSTRAINT recipes_video_only_source, DROP CONSTRAINT recipes_video_path_own_folder,
--     DROP CONSTRAINT recipes_video_path_needs_video, DROP COLUMN video_creator, DROP COLUMN video_path, DROP COLUMN from_video;
