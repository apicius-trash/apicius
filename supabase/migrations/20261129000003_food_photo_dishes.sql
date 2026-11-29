-- Food map, phase F3a (docs/adr/0012 point 6, DPIA docs/privacy/dpia-food-map.md): dishes.
--
-- public.food_photos.dish_*   the dish the owner chose: picked from Gemini's suggestions
--                             (dish_from 'suggestion') or typed ('own'). Shown to whoever may
--                             see the photo. Changed only through set_food_photo_dish().
-- public.food_photo_dish_suggestions
--                             Gemini's up to 3 suggestions for a photo, read from its 400 px
--                             thumbnail by the suggest-dish Edge Function (no Google Search
--                             grounding). Seen only by the owner; deleted once a dish is chosen,
--                             and with the photo.
-- private.dish_suggest_usage  suggestions asked per user per day (the function's limit).

ALTER TABLE public.food_photos
  ADD COLUMN dish_name text CONSTRAINT food_photos_dish_name_len CHECK (char_length(dish_name) BETWEEN 1 AND 80),
  ADD COLUMN dish_cuisine text CONSTRAINT food_photos_dish_cuisine_len CHECK (char_length(dish_cuisine) BETWEEN 1 AND 40),
  ADD COLUMN dish_country text CONSTRAINT food_photos_dish_country_len CHECK (char_length(dish_country) BETWEEN 1 AND 60),
  ADD COLUMN dish_from text CONSTRAINT food_photos_dish_from CHECK (dish_from IN ('suggestion', 'own')),
  ADD CONSTRAINT food_photos_dish_whole
    CHECK ((dish_name IS NULL) = (dish_from IS NULL) AND (dish_name IS NOT NULL OR (dish_cuisine IS NULL AND dish_country IS NULL)));

CREATE TABLE public.food_photo_dish_suggestions (
  photo_id    uuid        PRIMARY KEY REFERENCES public.food_photos(id) ON DELETE CASCADE,
  owner_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  suggestions jsonb       NOT NULL CHECK (jsonb_typeof(suggestions) = 'array' AND jsonb_array_length(suggestions) <= 3),
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.food_photo_dish_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.food_photo_dish_suggestions FROM anon;
-- The owner reads their suggestions; only suggest-dish (service role) writes them.
CREATE POLICY "owners can read their dish suggestions"
  ON public.food_photo_dish_suggestions FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

CREATE TABLE private.dish_suggest_usage (
  user_id uuid    PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  day     date    NOT NULL,
  uses    integer NOT NULL
);
ALTER TABLE private.dish_suggest_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.dish_suggest_usage FROM PUBLIC, anon, authenticated;

-- Counts one suggestion request for a user today; false when they are over p_limit.
CREATE FUNCTION public.use_dish_suggest(p_user uuid, p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  INSERT INTO private.dish_suggest_usage AS u (user_id, day, uses) VALUES (p_user, current_date, 1)
  ON CONFLICT (user_id) DO UPDATE SET
    uses = CASE WHEN u.day < current_date THEN 1 ELSE least(u.uses + 1, p_limit + 1) END,
    day  = current_date
  RETURNING uses INTO n;
  RETURN n <= p_limit;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.use_dish_suggest(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_dish_suggest(uuid, integer) TO service_role;

-- The owner sets (p_from 'suggestion' or 'own') or clears (p_name empty) a photo's dish.
-- Choosing a dish deletes the photo's suggestions. Errors: not_signed_in, not_found, invalid_dish.
CREATE FUNCTION public.set_food_photo_dish(p_photo uuid, p_name text, p_cuisine text, p_country text, p_from text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  n  text := nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  cu text := nullif(regexp_replace(btrim(coalesce(p_cuisine, '')), '\s+', ' ', 'g'), '');
  co text := nullif(regexp_replace(btrim(coalesce(p_country, '')), '\s+', ' ', 'g'), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF n IS NOT NULL AND (char_length(n) > 80 OR char_length(coalesce(cu, '')) > 40 OR char_length(coalesce(co, '')) > 60
                        OR p_from IS NULL OR p_from NOT IN ('suggestion', 'own')) THEN
    RAISE EXCEPTION 'invalid_dish';
  END IF;
  UPDATE public.food_photos
  SET dish_name = n,
      dish_cuisine = CASE WHEN n IS NULL THEN NULL ELSE cu END,
      dish_country = CASE WHEN n IS NULL THEN NULL ELSE co END,
      dish_from = CASE WHEN n IS NULL THEN NULL ELSE p_from END
  WHERE id = p_photo AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  IF n IS NOT NULL THEN DELETE FROM public.food_photo_dish_suggestions WHERE photo_id = p_photo; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_food_photo_dish(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_food_photo_dish(uuid, text, text, text, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261129000003`):
-- DROP FUNCTION public.set_food_photo_dish(uuid, text, text, text, text), public.use_dish_suggest(uuid, integer);
-- DROP TABLE private.dish_suggest_usage, public.food_photo_dish_suggestions;
-- ALTER TABLE public.food_photos DROP CONSTRAINT food_photos_dish_whole,
--   DROP COLUMN dish_from, DROP COLUMN dish_country, DROP COLUMN dish_cuisine, DROP COLUMN dish_name;
