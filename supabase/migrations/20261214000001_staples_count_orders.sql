-- ADR 0024: staples count orders, not calendar weeks.
--
-- Two counters on public.household_staples replace the calendar dates in the planner:
--   orders_since_added  orders sent since the staple was last added; NULL = never added.
--   covered_orders      upcoming orders, starting with the one being planned, that a bonus
--                       stock-up already covers; 0 = none.
-- cadence_weeks and max_weeks_stock keep their names and are read as orders.
-- Only the send function (retailer-send, service connection) changes the counters after a
-- real send; members can still edit them through the existing UPDATE policy like any other
-- column of their household's staples, so no policy changes are needed (RLS is already on).
--
-- last_added_on and covered_until stay for now as a record (add first, remove later, ADR 0005);
-- a later migration drops covered_until once nothing reads it.
--
-- Backfill, so no staple shifts on the day this runs:
--   orders_since_added  the household's real sends (household_weekly_runs done/partial) after
--                       the run that added the staple (week_start > last_added_on). Where the
--                       run that added it is no longer kept (older than the 12-week purge, or
--                       before sending existed), the calendar weeks since last_added_on.
--   covered_orders      whole weeks of cover left from the next order that still needs stock:
--                       from this Monday, or from next Monday when this week was already
--                       ordered. Rounds down, so a staple is re-ordered a little early rather
--                       than late.
-- Weeks are Monday to Sunday in UTC; a one-off difference of a day at the edge is harmless.

ALTER TABLE public.household_staples
  ADD COLUMN orders_since_added smallint CHECK (orders_since_added IS NULL OR orders_since_added >= 0),
  ADD COLUMN covered_orders     smallint NOT NULL DEFAULT 0 CHECK (covered_orders >= 0);

UPDATE public.household_staples s
SET orders_since_added = CASE
  WHEN s.last_added_on IS NULL THEN NULL
  WHEN EXISTS (
    SELECT 1 FROM public.household_weekly_runs r
    WHERE r.household_id = s.household_id AND r.status IN ('done', 'partial') AND r.week_start = s.last_added_on
  ) THEN (
    SELECT count(*) FROM public.household_weekly_runs r
    WHERE r.household_id = s.household_id AND r.status IN ('done', 'partial') AND r.week_start > s.last_added_on
  )
  ELSE GREATEST(0, (date_trunc('week', current_date)::date - date_trunc('week', s.last_added_on)::date) / 7)
END;

UPDATE public.household_staples s
SET covered_orders = GREATEST(0, LEAST(500, (
  s.covered_until + 1 - (
    CASE WHEN EXISTS (
      SELECT 1 FROM public.household_weekly_runs r
      WHERE r.household_id = s.household_id AND r.status IN ('done', 'partial')
        AND r.week_start = date_trunc('week', current_date)::date
    ) THEN date_trunc('week', current_date)::date + 7 ELSE date_trunc('week', current_date)::date END
  )
) / 7))
WHERE s.covered_until IS NOT NULL;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261214000001`).
-- Loses the counters; the planner before ADR 0024 reads last_added_on and covered_until, which are still there:
-- ALTER TABLE public.household_staples DROP COLUMN orders_since_added, DROP COLUMN covered_orders;
