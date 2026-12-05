-- Cooked counts and ratings, step 4 (ADR 0014 point 8): the admin tuning report.
--
-- cook_tuning_report()  for admins only: how detected cooks were answered, per signal, so the
--   thresholds in src/lib/cookDetection.js (COOK_RULES) can be tuned. One row per signal and
--   bucket: cooks, yes, no, unanswered (possible or expired). Totals only — no people, recipes
--   or dates. Signals: method, device, in_this_week, visible (minutes on screen), wake_lock
--   (minutes with the screen kept on), windows (5-minute windows with a tap or scroll).
--   Errors: not_signed_in, not_admin.

CREATE FUNCTION public.cook_tuning_report()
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

-- Rollback (run manually, then `supabase migration repair --status reverted 20261205000003`):
-- DROP FUNCTION public.cook_tuning_report();
