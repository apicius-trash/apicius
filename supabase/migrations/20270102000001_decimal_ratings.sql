-- Ratings in tenths of a star, 1.0 to 5.0 (docs/adr/0014 point 5; board card idea-decimal-ratings).
--
-- recipe_cooks.rating becomes numeric(2,1). Ratings already given keep their value (4 is 4.0), and the
-- CHECK of 1 to 5 stays. recipe_cook_stats() needs no change: it already averages to one decimal.
-- log_cook() and answer_cook() take a decimal rating and refuse (invalid_rating) anything that is not a
-- tenth from 1 to 5. Apart from that they are the functions of 20261212000006 and 20261204000005. Their
-- argument type changes, so the old ones are dropped first; an app version still open that sends a whole
-- number keeps working.

ALTER TABLE public.recipe_cooks ALTER COLUMN rating TYPE numeric(2,1);

DROP FUNCTION public.log_cook(uuid, integer, text, text);
CREATE FUNCTION public.log_cook(p_recipe uuid, p_rating numeric DEFAULT NULL, p_comment text DEFAULT NULL, p_device text DEFAULT 'computer')
RETURNS TABLE (cook_id uuid, again boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me  uuid := auth.uid();
  cid uuid;
  was boolean := false;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_rating IS NOT NULL AND (p_rating NOT BETWEEN 1 AND 5 OR p_rating <> round(p_rating, 1)) THEN RAISE EXCEPTION 'invalid_rating'; END IF;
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
REVOKE EXECUTE ON FUNCTION public.log_cook(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_cook(uuid, numeric, text, text) TO authenticated;

DROP FUNCTION public.answer_cook(uuid, boolean, integer, text);
CREATE FUNCTION public.answer_cook(p_cook uuid, p_yes boolean, p_rating numeric DEFAULT NULL, p_comment text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me     uuid := auth.uid();
  recipe uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_yes AND p_rating IS NOT NULL AND (p_rating NOT BETWEEN 1 AND 5 OR p_rating <> round(p_rating, 1)) THEN RAISE EXCEPTION 'invalid_rating'; END IF;
  UPDATE public.recipe_cooks
  SET status = CASE WHEN p_yes THEN 'yes' ELSE 'no' END,
      rating = CASE WHEN p_yes THEN p_rating ELSE NULL END,
      answered_at = now()
  WHERE id = p_cook AND user_id = me AND status = 'possible'
  RETURNING recipe_id INTO recipe;
  IF recipe IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF p_yes AND nullif(btrim(coalesce(p_comment, '')), '') IS NOT NULL THEN
    PERFORM public.add_recipe_comment(recipe, p_comment);
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.answer_cook(uuid, boolean, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_cook(uuid, boolean, numeric, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20270102000001`). Decimals are rounded:
-- DROP FUNCTION public.log_cook(uuid, numeric, text, text), public.answer_cook(uuid, boolean, numeric, text);
-- ALTER TABLE public.recipe_cooks ALTER COLUMN rating TYPE smallint USING round(rating)::smallint;
-- Then re-run the two function definitions and grants from 20261212000006 and 20261204000005.
