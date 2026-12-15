-- Estimated ingredient weights (docs/adr/0026, 15 Dec 2026).
-- ingredients.weight_g: Gemini's estimate, in grams, of the whole amount written on that line
-- (null = unknown, or the line is already a weight). Set by parse-recipe and the admin
-- backfill-ingredient-weights function; checked (number above 0, at most 50,000) before it is saved.
-- recipes.weights_estimated_at: when the recipe's ingredients got their weights, or NULL (backfill marker).
-- No new table and no policy change: both columns follow the existing ingredients / recipes policies,
-- and are written only by Edge Functions (service role) and the owner's edit (which clears them).

ALTER TABLE public.ingredients ADD COLUMN weight_g numeric(8,1);
ALTER TABLE public.recipes ADD COLUMN weights_estimated_at timestamptz;

-- Rollback (by hand):
--   ALTER TABLE public.recipes DROP COLUMN weights_estimated_at;
--   ALTER TABLE public.ingredients DROP COLUMN weight_g;
