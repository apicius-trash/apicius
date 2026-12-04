-- Cooked counts and ratings, step 2 (ADR 0014 point 3): the check-in card.
--
-- my_pending_cooks()          my possible cooks from the last 7 days, at least an hour old, shown
--                             fewer than 2 times, with the recipe's name and cover path
-- mark_cooks_shown(ids)       "Not now" or closing the card: shown_count + 1 (after 2, no more asking;
--                             the cook still counts — ADR 0014 point 4)
-- answer_cook(cook, yes, rating, comment)
--                             Yes → status yes (+ optional 1–5 rating); No → status no (rating ignored).
--                             An optional comment is posted with add_recipe_comment() (Everyone thread,
--                             same checks and limit). Only my own possible cooks; errors: not_signed_in,
--                             not_found, invalid_rating, and the comment errors.

CREATE FUNCTION public.my_pending_cooks()
RETURNS TABLE (id uuid, recipe_id uuid, recipe_name text, cover_path text, detected_at timestamptz, shown_count smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.recipe_id, coalesce(r.name, r.filename), r.cover_path, c.detected_at, c.shown_count
  FROM public.recipe_cooks c JOIN public.recipes r ON r.id = c.recipe_id
  WHERE c.user_id = (SELECT auth.uid()) AND c.status = 'possible' AND c.shown_count < 2
    AND c.detected_at BETWEEN now() - interval '7 days' AND now() - interval '1 hour'
  ORDER BY c.detected_at
  LIMIT 10
$$;

CREATE FUNCTION public.mark_cooks_shown(p_cooks uuid[])
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.recipe_cooks SET shown_count = least(shown_count + 1, 2)
  WHERE id = ANY (coalesce(p_cooks, '{}')) AND user_id = (SELECT auth.uid()) AND status = 'possible'
$$;

CREATE FUNCTION public.answer_cook(p_cook uuid, p_yes boolean, p_rating integer DEFAULT NULL, p_comment text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me     uuid := auth.uid();
  recipe uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_yes AND p_rating IS NOT NULL AND p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'invalid_rating'; END IF;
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

REVOKE EXECUTE ON FUNCTION public.my_pending_cooks(), public.mark_cooks_shown(uuid[]), public.answer_cook(uuid, boolean, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_pending_cooks(), public.mark_cooks_shown(uuid[]), public.answer_cook(uuid, boolean, integer, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261204000005`):
-- DROP FUNCTION public.answer_cook(uuid, boolean, integer, text), public.mark_cooks_shown(uuid[]), public.my_pending_cooks();
