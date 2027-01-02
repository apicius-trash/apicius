-- A short history of the dish behind a recipe, from Wikipedia (docs/adr/0039):
-- { "dish": "tacos", "text": "...", "title": "Taco", "url": "https://en.wikipedia.org/wiki/Taco" }, or
-- NULL when there is no known dish or nothing to tell.
--
-- dish_history_checked_at says when it was looked up, also when nothing was found; the admin
-- backfill (backfill-dish-history) does the ready recipes where it is NULL, once each.
--
-- Written only by Edge Functions (service role), after the checks in _shared/dishHistory.ts:
-- parse-recipe for new recipes, the backfill for older ones. Neither column is in the GRANT INSERT
-- list of 20261206000001, so the browser cannot set them. A private copy takes them along
-- (save_recipe_edit copies every column).
ALTER TABLE public.recipes
  ADD COLUMN dish_history jsonb
    CONSTRAINT recipes_dish_history_shape CHECK (
      dish_history IS NULL OR (
        jsonb_typeof(dish_history) = 'object'
        AND coalesce(char_length(dish_history->>'text') BETWEEN 1 AND 600, false)
        AND coalesce(char_length(dish_history->>'dish') BETWEEN 1 AND 60, false)
        AND coalesce(char_length(dish_history->>'title') BETWEEN 1 AND 300, false)
        AND coalesce(dish_history->>'url' LIKE 'https://en.wikipedia.org/wiki/%', false)
      )
    ),
  ADD COLUMN dish_history_checked_at timestamptz;

-- Rollback (run manually, then `supabase migration repair --status reverted 20270102000002`):
-- ALTER TABLE public.recipes DROP COLUMN dish_history, DROP COLUMN dish_history_checked_at;
