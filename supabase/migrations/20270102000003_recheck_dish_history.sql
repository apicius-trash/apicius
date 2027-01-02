-- The rules for the history of a dish changed (docs/adr/0039, points 9 and 10): side dishes count, more of
-- the article is read, and the version of the recipe's own country comes first. Every recipe is marked
-- as not looked up, so the admin backfill (Review uploads page, Dish histories) does them all again. Each
-- keeps the history it shows now until a new one is found.
--
-- The ones that name the Apicius cookbook are taken off now: they can carry a wrong date for it.
UPDATE public.recipes SET dish_history = NULL WHERE dish_history->>'text' LIKE '%Apicius%';

UPDATE public.recipes SET dish_history_checked_at = NULL WHERE dish_history_checked_at IS NOT NULL;

-- Rollback: none needed. Running the backfill marks the recipes as looked up again.
