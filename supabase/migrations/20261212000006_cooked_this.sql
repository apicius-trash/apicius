-- "I cooked this" (docs/adr/0022), step (c): the database side.
--
-- recipe_cooks.method  gains 'manual': a cook logged by tapping the button. Manual rows are stored with
--   0 minutes and 0 windows (those columns are NOT NULL) and are always status 'yes', so every count and
--   average in ADR 0014 includes them without change. cook_tuning_report() leaves them out: they are not
--   detections, so they say nothing about the thresholds.
-- log_cook(recipe, rating, comment, device)  one call for the tap. Errors: not_signed_in, invalid_rating,
--   invalid_cook (device), not_ready, and the comment errors of add_recipe_comment().
--   - If I already have a Yes cook of this recipe answered today (UTC), that is the day's cook: a rating
--     replaces its rating, a comment is posted, and again = true.
--   - Otherwise a possible cook of mine from the last 12 hours becomes the Yes (its detection numbers stay,
--     so the tap also labels the detection for tuning). Failing that a manual cook is added.
--   record_possible_cook() already refuses a new possible cook within 12 hours of a Yes, so detection stays
--   quiet after a tap.
--   Returns the cook id and whether it was today's cook again.
-- public.recipe_cook_photos  photos of the result (up to 3 per cook, 20 a day per person). Files are the
--   shrunk, metadata-free copies made in the browser (1600 px and 400 px JPEG) in the private cook-photos
--   bucket under <owner id>/. check_status: pending (new; only the poster sees it), ok (anyone who can see
--   the recipe), held (flagged; poster and admins only; the poster cannot delete it), removed (poster only;
--   an admin removed it). Only Edge Functions (service role) change check_status, and reported_at is set by
--   the report step (ADR 0022 step d). A suspended person's photos are hidden from others, as their recipes are.
--   Read: RLS (the recipe must be readable by the viewer). Added only by add_cook_photo(); the poster deletes
--   rows directly. Deleted with the cook, the recipe or the person; files are removed by the app or the
--   account clean-up, as for food photos.
-- add_cook_photo(cook, photo_path, thumb_path)  Errors: not_signed_in, invalid_path, not_found,
--   cook_photo_limit (3 per cook), cook_photo_daily_limit (20 in 24 hours).

ALTER TABLE public.recipe_cooks DROP CONSTRAINT recipe_cooks_method_check;
ALTER TABLE public.recipe_cooks ADD CONSTRAINT recipe_cooks_method_check CHECK (method IN ('wake_lock', 'long_view', 'manual'));

CREATE FUNCTION public.log_cook(p_recipe uuid, p_rating integer DEFAULT NULL, p_comment text DEFAULT NULL, p_device text DEFAULT 'computer')
RETURNS TABLE (cook_id uuid, again boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me  uuid := auth.uid();
  cid uuid;
  was boolean := false;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_rating IS NOT NULL AND p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'invalid_rating'; END IF;
  IF p_device IS NULL OR p_device NOT IN ('phone', 'computer') THEN RAISE EXCEPTION 'invalid_cook'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE id = p_recipe AND status = 'ready') THEN
    RAISE EXCEPTION 'not_ready';
  END IF;
  -- One tap at a time per person, so two quick taps cannot both add a cook.
  PERFORM pg_advisory_xact_lock(hashtextextended('log_cook:' || me::text, 0));

  SELECT c.id INTO cid FROM public.recipe_cooks c
  WHERE c.user_id = me AND c.recipe_id = p_recipe AND c.status = 'yes'
    AND (c.answered_at AT TIME ZONE 'UTC')::date = (now() AT TIME ZONE 'UTC')::date
  ORDER BY c.answered_at DESC LIMIT 1;
  IF cid IS NOT NULL THEN
    was := true;
    IF p_rating IS NOT NULL THEN
      UPDATE public.recipe_cooks SET rating = p_rating, answered_at = now() WHERE id = cid;
    END IF;
  ELSE
    SELECT c.id INTO cid FROM public.recipe_cooks c
    WHERE c.user_id = me AND c.recipe_id = p_recipe AND c.status = 'possible'
      AND c.detected_at > now() - interval '12 hours'
    ORDER BY c.detected_at DESC LIMIT 1;
    IF cid IS NOT NULL THEN
      UPDATE public.recipe_cooks SET status = 'yes', rating = p_rating, answered_at = now() WHERE id = cid;
    ELSE
      INSERT INTO public.recipe_cooks (user_id, household_id, recipe_id, method, visible_minutes, wake_lock_minutes,
                                       interaction_windows, in_this_week, device, status, rating, answered_at)
      VALUES (me, (SELECT household_id FROM public.household_members WHERE user_id = me), p_recipe, 'manual', 0, 0, 0,
              false, p_device, 'yes', p_rating, now())
      RETURNING id INTO cid;
    END IF;
  END IF;

  IF nullif(btrim(coalesce(p_comment, '')), '') IS NOT NULL THEN
    PERFORM public.add_recipe_comment(p_recipe, p_comment);
  END IF;
  RETURN QUERY SELECT cid, was;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.log_cook(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_cook(uuid, integer, text, text) TO authenticated;

-- The tuning report only looks at detected cooks.
CREATE OR REPLACE FUNCTION public.cook_tuning_report()
RETURNS TABLE (signal text, bucket text, sort smallint, cooks integer, yes integer, no integer, unanswered integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = me AND u.is_admin) THEN
    RAISE EXCEPTION 'not_admin';
  END IF;

  RETURN QUERY
  WITH b AS (
    SELECT c.status,
           c.method, CASE c.method WHEN 'wake_lock' THEN 1 ELSE 2 END AS method_sort,
           c.device, CASE c.device WHEN 'phone' THEN 1 ELSE 2 END AS device_sort,
           c.in_this_week::text AS week, CASE WHEN c.in_this_week THEN 1 ELSE 2 END AS week_sort,
           CASE WHEN c.visible_minutes < 15 THEN 'under 15' WHEN c.visible_minutes < 30 THEN '15–30'
                WHEN c.visible_minutes < 60 THEN '30–60' ELSE '60 or more' END AS visible,
           CASE WHEN c.visible_minutes < 15 THEN 1 WHEN c.visible_minutes < 30 THEN 2
                WHEN c.visible_minutes < 60 THEN 3 ELSE 4 END AS visible_sort,
           CASE WHEN c.wake_lock_minutes = 0 THEN 'none' WHEN c.wake_lock_minutes < 5 THEN 'under 5'
                WHEN c.wake_lock_minutes < 15 THEN '5–15' WHEN c.wake_lock_minutes < 30 THEN '15–30'
                ELSE '30 or more' END AS wake,
           CASE WHEN c.wake_lock_minutes = 0 THEN 1 WHEN c.wake_lock_minutes < 5 THEN 2
                WHEN c.wake_lock_minutes < 15 THEN 3 WHEN c.wake_lock_minutes < 30 THEN 4 ELSE 5 END AS wake_sort,
           CASE WHEN c.interaction_windows < 3 THEN 'under 3' WHEN c.interaction_windows <= 5 THEN '3–5'
                WHEN c.interaction_windows <= 10 THEN '6–10' ELSE '11 or more' END AS win,
           CASE WHEN c.interaction_windows < 3 THEN 1 WHEN c.interaction_windows <= 5 THEN 2
                WHEN c.interaction_windows <= 10 THEN 3 ELSE 4 END AS win_sort
    FROM public.recipe_cooks c
    WHERE c.method <> 'manual'
  ), u AS (
    SELECT 'method' AS sig, method AS bk, method_sort AS so, status FROM b
    UNION ALL SELECT 'device', device, device_sort, status FROM b
    UNION ALL SELECT 'in_this_week', week, week_sort, status FROM b
    UNION ALL SELECT 'visible', visible, visible_sort, status FROM b
    UNION ALL SELECT 'wake_lock', wake, wake_sort, status FROM b
    UNION ALL SELECT 'windows', win, win_sort, status FROM b
  )
  SELECT u.sig, u.bk, u.so::smallint,
         count(*)::integer,
         (count(*) FILTER (WHERE u.status = 'yes'))::integer,
         (count(*) FILTER (WHERE u.status = 'no'))::integer,
         (count(*) FILTER (WHERE u.status IN ('possible', 'expired')))::integer
  FROM u
  GROUP BY u.sig, u.bk, u.so
  ORDER BY u.sig, u.so;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cook_tuning_report() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cook_tuning_report() TO authenticated;

CREATE TABLE public.recipe_cook_photos (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  cook_id      uuid        NOT NULL REFERENCES public.recipe_cooks(id) ON DELETE CASCADE,
  recipe_id    uuid        NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  owner_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  photo_path   text        NOT NULL,
  thumb_path   text        NOT NULL,
  check_status text        NOT NULL DEFAULT 'pending' CHECK (check_status IN ('pending', 'ok', 'held', 'removed')),
  reported_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- Files live in the owner's folder, one level deep: <owner id>/<name>.jpg (no '..' or subfolders).
  CHECK (photo_path ~ ('^' || owner_id::text || '/[A-Za-z0-9_-]{1,80}\.jpg$')
         AND thumb_path ~ ('^' || owner_id::text || '/[A-Za-z0-9_-]{1,80}\.jpg$') AND photo_path <> thumb_path)
);
CREATE INDEX recipe_cook_photos_recipe_idx ON public.recipe_cook_photos (recipe_id, created_at DESC) WHERE check_status = 'ok';
CREATE INDEX recipe_cook_photos_cook_idx ON public.recipe_cook_photos (cook_id);
CREATE INDEX recipe_cook_photos_owner_idx ON public.recipe_cook_photos (owner_id, created_at DESC);

ALTER TABLE public.recipe_cook_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recipe_cook_photos FROM anon;
REVOKE INSERT, UPDATE ON public.recipe_cook_photos FROM authenticated;

-- The subquery on recipes runs under the viewer's own recipe policy: a photo of a recipe you cannot see is hidden too.
CREATE POLICY "owners, and checked photos of recipes you can see, can read cook photos"
  ON public.recipe_cook_photos FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (check_status = 'ok' AND NOT private.is_suspended(owner_id)
        AND EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_cook_photos.recipe_id))
    OR (check_status = 'held'
        AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
  );

CREATE POLICY "owners can delete their cook photos unless held for review"
  ON public.recipe_cook_photos FOR DELETE TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND check_status <> 'held');

CREATE FUNCTION public.add_cook_photo(p_cook uuid, p_photo_path text, p_thumb_path text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me  uuid := auth.uid();
  rid uuid;
  pid uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT coalesce(p_photo_path ~ ('^' || me::text || '/[A-Za-z0-9_-]{1,80}\.jpg$')
                  AND p_thumb_path ~ ('^' || me::text || '/[A-Za-z0-9_-]{1,80}\.jpg$')
                  AND p_photo_path <> p_thumb_path, false) THEN
    RAISE EXCEPTION 'invalid_path';
  END IF;
  SELECT c.recipe_id INTO rid FROM public.recipe_cooks c WHERE c.id = p_cook AND c.user_id = me AND c.status = 'yes';
  IF rid IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  -- One add at a time per person, so the limits cannot be passed by adding in parallel.
  PERFORM pg_advisory_xact_lock(hashtextextended('cook_photos:' || me::text, 0));
  IF (SELECT count(*) FROM public.recipe_cook_photos WHERE cook_id = p_cook) >= 3 THEN RAISE EXCEPTION 'cook_photo_limit'; END IF;
  IF (SELECT count(*) FROM public.recipe_cook_photos WHERE owner_id = me AND created_at > now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'cook_photo_daily_limit';
  END IF;
  INSERT INTO public.recipe_cook_photos (cook_id, recipe_id, owner_id, photo_path, thumb_path)
  VALUES (p_cook, rid, me, p_photo_path, p_thumb_path)
  RETURNING id INTO pid;
  RETURN pid;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_cook_photo(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_cook_photo(uuid, text, text) TO authenticated;

-- Storage --------------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cook-photos', 'cook-photos', false, 2097152, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "cook-photos: upload to own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'cook-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "cook-photos: delete in own folder"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cook-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

-- Read: your own folder, or a file of a photo row you may read (RLS on recipe_cook_photos applies).
CREATE POLICY "cook-photos: read own files and photos you may see"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'cook-photos'
    AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
         OR EXISTS (SELECT 1 FROM public.recipe_cook_photos p WHERE p.photo_path = storage.objects.name OR p.thumb_path = storage.objects.name))
  );

-- Rollback (run manually, then `supabase migration repair --status reverted 20261212000006`).
-- Empty the bucket first (Storage → cook-photos → delete all), then:
-- DROP POLICY "cook-photos: read own files and photos you may see" ON storage.objects;
-- DROP POLICY "cook-photos: delete in own folder" ON storage.objects;
-- DROP POLICY "cook-photos: upload to own folder" ON storage.objects;
-- DELETE FROM storage.buckets WHERE id = 'cook-photos';
-- DROP FUNCTION public.add_cook_photo(uuid, text, text);
-- DROP TABLE public.recipe_cook_photos;
-- DROP FUNCTION public.log_cook(uuid, integer, text, text);
-- DELETE FROM public.recipe_cooks WHERE method = 'manual';
-- ALTER TABLE public.recipe_cooks DROP CONSTRAINT recipe_cooks_method_check;
-- ALTER TABLE public.recipe_cooks ADD CONSTRAINT recipe_cooks_method_check CHECK (method IN ('wake_lock', 'long_view'));
-- Then re-run the cook_tuning_report() definition from migration 20261205000003.
