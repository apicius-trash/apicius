-- The recipe's title as its source wrote it, when that is in another language than English
-- (e.g. a Korean or Spanish title), shown under the English name (board card idea-original-name).
--
-- Only parse-recipe writes it, with the service role, after cleanOriginalName
-- (supabase/functions/_shared/recipeOutput.ts). It is not in the GRANT INSERT list of
-- 20261206000001, so a new row sent from the browser cannot set it. Readable with the rest of the
-- recipe under the existing policies. A private copy takes it along (save_recipe_edit copies every
-- column). Existing recipes have NULL until they are read again or backfilled.
ALTER TABLE public.recipes
  ADD COLUMN original_name text CONSTRAINT recipes_original_name_len CHECK (char_length(original_name) BETWEEN 1 AND 120);

-- Rollback (run manually, then `supabase migration repair --status reverted 20261231000001`):
-- ALTER TABLE public.recipes DROP COLUMN original_name;
