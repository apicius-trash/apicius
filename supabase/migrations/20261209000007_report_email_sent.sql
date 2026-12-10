-- Email to admins when something is reported (docs/adr/0017, step f part 3, 9 Dec 2026).
-- The notify-report Edge Function claims a person's reports that have not been announced yet by
-- setting notified_at (service role only; the app cannot reach these tables for writing), then
-- emails the admins once per claimed report. Reports that exist now count as announced, so
-- deploying this sends nothing for them. No new table, so no new policy: recipe_reports and
-- content_reports keep their admin-read-only policies.

ALTER TABLE public.recipe_reports ADD COLUMN notified_at timestamptz;
ALTER TABLE public.content_reports ADD COLUMN notified_at timestamptz;

UPDATE public.recipe_reports SET notified_at = now();
UPDATE public.content_reports SET notified_at = now();

-- Rollback (by hand):
-- ALTER TABLE public.content_reports DROP COLUMN notified_at;
-- ALTER TABLE public.recipe_reports DROP COLUMN notified_at;
