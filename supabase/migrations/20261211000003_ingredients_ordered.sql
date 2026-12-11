-- Ingredient order and prep notes (docs/adr/0019, 11 Dec 2026).
-- recipes.ingredients_ordered_at marks a recipe whose ingredients are in order of use with prep notes:
-- set by parse-recipe on every (re)parse and by the admin backfill-ingredient-order function.
-- NULL = not done yet. No new table and no policy change: the column is written only by Edge Functions
-- (service role); the existing recipes policies and column grants are unchanged.

ALTER TABLE public.recipes ADD COLUMN ingredients_ordered_at timestamptz;

-- Rollback (by hand): ALTER TABLE public.recipes DROP COLUMN ingredients_ordered_at;
