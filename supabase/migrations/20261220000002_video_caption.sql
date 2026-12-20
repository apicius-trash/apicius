-- Recipes from an uploaded cooking video (docs/adr/0036), step (d): the caption's short stay.
--
-- The database webhook that starts parse-recipe sends only the recipe row, so the optional caption the
-- uploader typed has to travel on the row. public.recipes.video_caption holds it for seconds: parse-recipe
-- reads it, clears it in the same step that claims the recipe, and uses it for the one Gemini call.
-- It is never shown (the app does not select it) and never copied (an edited copy has no video).
--
-- RLS is unchanged: the INSERT policy still decides which rows the browser may add; this only
-- adds one column to the browser's INSERT grant (migration 20261206000001).

ALTER TABLE public.recipes
  ADD COLUMN video_caption text,
  ADD CONSTRAINT recipes_video_caption_len CHECK (char_length(video_caption) BETWEEN 1 AND 2000),
  ADD CONSTRAINT recipes_video_caption_needs_video CHECK (video_caption IS NULL OR from_video);

GRANT INSERT (video_caption) ON public.recipes TO authenticated;

-- Rollback:
--   REVOKE INSERT (video_caption) ON public.recipes FROM authenticated;
--   ALTER TABLE public.recipes
--     DROP CONSTRAINT recipes_video_caption_needs_video,
--     DROP CONSTRAINT recipes_video_caption_len,
--     DROP COLUMN video_caption;
