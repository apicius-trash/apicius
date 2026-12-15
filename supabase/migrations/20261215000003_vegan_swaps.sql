-- Vegan swaps (docs/adr/0027, 15 Dec 2026): a recipe's diet, and the swap families that use it.
--
-- recipes.diet: 'meat', 'vegetarian' or 'vegan', or NULL when unknown. New recipes get it from parse-recipe;
-- for older ones the app infers it from protein_source (Vegetarian → vegetarian, other protein → meat) and the
-- backfill-recipe-diet Edge Function (service role) tells vegan from vegetarian. No new UPDATE path: recipes
-- has no client UPDATE policy, so only Edge Functions (service role) and SECURITY DEFINER functions write it.
--
-- recipe_swaps.direction: widened from ('to_vegetarian', 'to_meat') to six families. Same table, same RLS
-- (signed-in users read, only suggest-swaps writes), so no policy changes.

ALTER TABLE public.recipes
  ADD COLUMN diet text
  CHECK (diet IS NULL OR diet IN ('meat', 'vegetarian', 'vegan'));

ALTER TABLE public.recipe_swaps DROP CONSTRAINT IF EXISTS recipe_swaps_direction_check;
ALTER TABLE public.recipe_swaps ADD CONSTRAINT recipe_swaps_direction_check
  CHECK (direction IN ('to_vegetarian', 'to_meat', 'to_vegan', 'mixed_vegetarian_vegan', 'mixed_meat_vegan', 'mixed_meat_vegetarian'));

-- Rollback (delete the new kinds of swap first, or the old constraint cannot be added; picks that used them
-- return to the original through their foreign key):
--   DELETE FROM public.recipe_swaps WHERE direction NOT IN ('to_vegetarian', 'to_meat');
--   ALTER TABLE public.recipe_swaps DROP CONSTRAINT recipe_swaps_direction_check;
--   ALTER TABLE public.recipe_swaps ADD CONSTRAINT recipe_swaps_direction_check CHECK (direction IN ('to_vegetarian', 'to_meat'));
--   ALTER TABLE public.recipes DROP COLUMN diet;
