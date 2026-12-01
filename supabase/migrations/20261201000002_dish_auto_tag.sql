-- Food map F3, automatic dish tags (1 Dec 2026, Chris's choice): when suggest-dish has
-- suggestions for a photo without a dish of the owner's, it tags the photo with the most
-- likely one, as dish_from 'ai'. Everyone who may see the photo sees it, labelled
-- "AI estimate", until the owner keeps it ('suggestion'), types their own ('own') or
-- removes it (set_food_photo_dish, unchanged: the owner can't set 'ai'). The suggestions
-- stay saved while the tag is an AI estimate, so Replace can offer them.

ALTER TABLE public.food_photos
  DROP CONSTRAINT food_photos_dish_from,
  ADD CONSTRAINT food_photos_dish_from CHECK (dish_from IN ('suggestion', 'own', 'ai'));

-- Photos that already have suggestions but no dish get their most likely one now
-- (suggestions are saved most likely first).
UPDATE public.food_photos f SET
  dish_name    = s.suggestions -> 0 ->> 'name',
  dish_cuisine = nullif(s.suggestions -> 0 ->> 'cuisine', ''),
  dish_country = nullif(s.suggestions -> 0 ->> 'country', ''),
  dish_from    = 'ai'
FROM public.food_photo_dish_suggestions s
WHERE s.photo_id = f.id AND f.dish_name IS NULL
  AND jsonb_array_length(s.suggestions) > 0
  AND char_length(coalesce(s.suggestions -> 0 ->> 'name', '')) BETWEEN 1 AND 80
  AND char_length(coalesce(s.suggestions -> 0 ->> 'cuisine', '')) <= 40
  AND char_length(coalesce(s.suggestions -> 0 ->> 'country', '')) <= 60;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261201000002`):
-- UPDATE public.food_photos SET dish_name = NULL, dish_cuisine = NULL, dish_country = NULL, dish_from = NULL WHERE dish_from = 'ai';
-- ALTER TABLE public.food_photos DROP CONSTRAINT food_photos_dish_from,
--   ADD CONSTRAINT food_photos_dish_from CHECK (dish_from IN ('suggestion', 'own'));
