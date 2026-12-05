-- Cooked counts and ratings, step 3 (ADR 0014 point 7): totals shown on recipes.
--
-- recipe_cook_stats(recipes)  for up to 200 recipe ids, one row per recipe that has been cooked:
--   cooks            possible, confirmed and expired cooks (only "No" is left out — ADR 0014 point 4)
--   people           how many different people those cooks came from
--   rating_avg       average of each person's latest rating (one decimal; ADR 0014 point 5)
--   rating_count     how many people's ratings that average is over
--   household_cooks  the same count for the caller's own household (or just the caller, with no household)
-- Totals only: never who cooked or who rated what. Recipes are readable by every signed-in user,
-- so no further check is needed. Errors: not_signed_in, too_many_recipes.

CREATE FUNCTION public.recipe_cook_stats(p_recipes uuid[])
RETURNS TABLE (recipe_id uuid, cooks integer, people integer, rating_avg numeric, rating_count integer, household_cooks integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  hh uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF coalesce(cardinality(p_recipes), 0) > 200 THEN RAISE EXCEPTION 'too_many_recipes'; END IF;
  SELECT m.household_id INTO hh FROM public.household_members m WHERE m.user_id = me;

  RETURN QUERY
  WITH counted AS (
    SELECT c.recipe_id,
           count(*)::integer AS cooks,
           count(DISTINCT c.user_id)::integer AS people,
           (count(*) FILTER (WHERE CASE WHEN hh IS NULL THEN c.user_id = me ELSE c.household_id = hh END))::integer AS household_cooks
    FROM public.recipe_cooks c
    WHERE c.recipe_id = ANY (coalesce(p_recipes, '{}')) AND c.status <> 'no'
    GROUP BY c.recipe_id
  ), latest AS (
    SELECT DISTINCT ON (c.recipe_id, c.user_id) c.recipe_id, c.rating
    FROM public.recipe_cooks c
    WHERE c.recipe_id = ANY (coalesce(p_recipes, '{}')) AND c.status = 'yes' AND c.rating IS NOT NULL
    ORDER BY c.recipe_id, c.user_id, c.answered_at DESC NULLS LAST, c.detected_at DESC
  ), rated AS (
    SELECT l.recipe_id, round(avg(l.rating), 1) AS rating_avg, count(*)::integer AS rating_count
    FROM latest l GROUP BY l.recipe_id
  )
  SELECT k.recipe_id, k.cooks, k.people, r.rating_avg, coalesce(r.rating_count, 0), k.household_cooks
  FROM counted k LEFT JOIN rated r ON r.recipe_id = k.recipe_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.recipe_cook_stats(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recipe_cook_stats(uuid[]) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261205000001`):
-- DROP FUNCTION public.recipe_cook_stats(uuid[]);
