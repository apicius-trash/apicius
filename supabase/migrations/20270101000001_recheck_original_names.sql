-- The original name of a recipe is now kept only when its language belongs to the dish: a Dutch card
-- for an Indian dish has none (fix-original-name-language). The recipes that got one before this rule
-- are marked as not checked, so the admin backfill (Review uploads page, Original names) reads those
-- again, and only those. Until then they keep the name they show now.
--
-- Private copies give theirs up here and get it again from their original during that backfill.
-- Recipes from a video are left alone: the video is gone, so they can't be read again.
UPDATE public.recipes c SET original_name = NULL
FROM public.recipes o
WHERE c.is_copy AND c.original_name IS NOT NULL
  AND o.id = c.copied_from AND NOT o.from_video AND o.original_name IS NOT NULL;

UPDATE public.recipes SET original_name_checked_at = NULL
WHERE original_name IS NOT NULL AND NOT is_copy AND NOT from_video;

-- Rollback: none needed. Running the backfill marks the recipes as checked again.
