-- When a recipe's source was last read for its original name (recipes.original_name, migration
-- 20261231000001). Most recipes are written in English and have none, so an empty original_name does
-- not say whether anyone looked; the admin backfill (backfill-original-names) does the recipes where
-- this is NULL, once each. parse-recipe sets it for new and reparsed recipes.
--
-- Written only by Edge Functions (service role): it is not in the GRANT INSERT list of 20261206000001.
ALTER TABLE public.recipes ADD COLUMN original_name_checked_at timestamptz;

UPDATE public.recipes SET original_name_checked_at = now() WHERE original_name IS NOT NULL;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261231000002`):
-- ALTER TABLE public.recipes DROP COLUMN original_name_checked_at;
