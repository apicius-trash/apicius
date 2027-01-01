-- How a recipe's original name sounds, in Latin letters, when it is written in another script
-- (a Thai, Korean or Chinese title), shown next to it (board card idea-romanized-names).
--
-- Written only by Edge Functions (service role) after cleanRomanized: parse-recipe for new recipes,
-- backfill-romanized-names for older ones. It is not in the GRANT INSERT list of 20261206000001, so
-- the browser cannot set it. A private copy takes it along (save_recipe_edit copies every column).
ALTER TABLE public.recipes
  ADD COLUMN original_name_romanized text
  CONSTRAINT recipes_original_name_romanized_len CHECK (char_length(original_name_romanized) BETWEEN 1 AND 120);

-- Rollback (run manually, then `supabase migration repair --status reverted 20270101000002`):
-- ALTER TABLE public.recipes DROP COLUMN original_name_romanized;
