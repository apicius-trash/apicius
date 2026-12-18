-- Food map: a photo of several plates gets one dish per plate (docs/adr/0034).
--
-- Plate 1 stays in public.food_photos.dish_* (every place that reads one dish keeps working).
-- Plates 2 to 6 live in public.food_photo_extra_dishes. Positions run 1, 2, 3… with no gaps:
-- removing a plate moves the later ones up (removing plate 1 promotes plate 2 into food_photos).
--
-- public.food_photo_extra_dishes   one row per extra plate. Readable by exactly whoever can read
--                                  the photo (the policy asks food_photos, which applies owner,
--                                  friends, groups and the upload check). Nobody writes it
--                                  directly: the functions below do.
-- food_photo_dish_suggestions.extra_suggestions
--                                  Gemini's alternatives for plates 2 to 6 (an array of arrays of
--                                  at most 3), next to `suggestions` for plate 1. Entry i belongs to
--                                  plate i + 2; a missing entry means none. Owner only, as before.
-- set_food_photo_plate()           the owner sets (or adds) the dish at a position (1 to 6).
-- remove_food_photo_plate()        the owner removes a plate; the later ones move up.
-- set_food_photo_dishes()          service role only (suggest-dish): replaces the photo's dishes
--                                  and suggestions in one step, refusing if the owner's own or kept
--                                  dishes are not all in the new list.
-- set_food_photo_dish()            unchanged for callers: now a wrapper for plate 1.

CREATE TABLE public.food_photo_extra_dishes (
  photo_id     uuid     NOT NULL REFERENCES public.food_photos(id) ON DELETE CASCADE,
  position     smallint NOT NULL CONSTRAINT food_photo_extra_dishes_position CHECK (position BETWEEN 2 AND 6),
  dish_name    text     NOT NULL CONSTRAINT food_photo_extra_dishes_name_len CHECK (char_length(dish_name) BETWEEN 1 AND 80),
  dish_cuisine text     CONSTRAINT food_photo_extra_dishes_cuisine_len CHECK (char_length(dish_cuisine) BETWEEN 1 AND 40),
  dish_country text     CONSTRAINT food_photo_extra_dishes_country_len CHECK (char_length(dish_country) BETWEEN 1 AND 60),
  dish_from    text     NOT NULL CONSTRAINT food_photo_extra_dishes_from CHECK (dish_from IN ('suggestion', 'own', 'ai')),
  PRIMARY KEY (photo_id, position)
);
ALTER TABLE public.food_photo_extra_dishes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.food_photo_extra_dishes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.food_photo_extra_dishes TO authenticated;
CREATE POLICY "whoever can read a food photo can read its extra dishes"
  ON public.food_photo_extra_dishes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.food_photos p WHERE p.id = photo_id));

ALTER TABLE public.food_photo_dish_suggestions
  ADD COLUMN extra_suggestions jsonb NOT NULL DEFAULT '[]'
    CONSTRAINT food_photo_dish_suggestions_extra CHECK (jsonb_typeof(extra_suggestions) = 'array' AND jsonb_array_length(extra_suggestions) <= 5);

-- A photo's dishes as an ordered array of { name, cuisine, country, from }, plate 1 first.
CREATE FUNCTION private.food_photo_dishes(p_photo uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(x.d ORDER BY x.pos), '[]'::jsonb)
  FROM (
    SELECT 1 AS pos, jsonb_build_object('name', f.dish_name, 'cuisine', f.dish_cuisine, 'country', f.dish_country, 'from', f.dish_from) AS d
    FROM public.food_photos f WHERE f.id = p_photo AND f.dish_name IS NOT NULL
    UNION ALL
    SELECT e.position, jsonb_build_object('name', e.dish_name, 'cuisine', e.dish_cuisine, 'country', e.dish_country, 'from', e.dish_from)
    FROM public.food_photo_extra_dishes e WHERE e.photo_id = p_photo
  ) x
$$;
REVOKE EXECUTE ON FUNCTION private.food_photo_dishes(uuid) FROM PUBLIC, anon, authenticated;

-- Replaces all of a photo's dishes with an ordered array (the first goes to food_photos, the rest to
-- the extra table). Errors: invalid_dish.
CREATE FUNCTION private.write_food_photo_dishes(p_photo uuid, p_dishes jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d jsonb;
BEGIN
  IF jsonb_typeof(p_dishes) IS DISTINCT FROM 'array' OR jsonb_array_length(p_dishes) > 6 THEN
    RAISE EXCEPTION 'invalid_dish';
  END IF;
  FOR d IN SELECT * FROM jsonb_array_elements(p_dishes) LOOP
    IF jsonb_typeof(d -> 'name') IS DISTINCT FROM 'string'
       OR char_length(d ->> 'name') NOT BETWEEN 1 AND 80
       OR char_length(coalesce(d ->> 'cuisine', '')) > 40
       OR char_length(coalesce(d ->> 'country', '')) > 60
       OR (d ->> 'from') IS NULL OR (d ->> 'from') NOT IN ('suggestion', 'own', 'ai') THEN
      RAISE EXCEPTION 'invalid_dish';
    END IF;
  END LOOP;
  UPDATE public.food_photos SET
    dish_name    = p_dishes -> 0 ->> 'name',
    dish_cuisine = nullif(p_dishes -> 0 ->> 'cuisine', ''),
    dish_country = nullif(p_dishes -> 0 ->> 'country', ''),
    dish_from    = p_dishes -> 0 ->> 'from'
  WHERE id = p_photo;
  DELETE FROM public.food_photo_extra_dishes WHERE photo_id = p_photo;
  INSERT INTO public.food_photo_extra_dishes (photo_id, position, dish_name, dish_cuisine, dish_country, dish_from)
  SELECT p_photo, t.n::smallint, t.e ->> 'name', nullif(t.e ->> 'cuisine', ''), nullif(t.e ->> 'country', ''), t.e ->> 'from'
  FROM jsonb_array_elements(p_dishes) WITH ORDINALITY AS t(e, n)
  WHERE t.n > 1;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.write_food_photo_dishes(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- The owner sets the dish at p_position (1 to 6), or adds one at the next free position.
-- p_from is 'suggestion' or 'own' (only suggest-dish sets 'ai'). Once no plate is an AI estimate any
-- more, the photo's saved suggestions are deleted.
-- Errors: not_signed_in, invalid_position, invalid_dish, not_found.
CREATE FUNCTION public.set_food_photo_plate(p_photo uuid, p_position integer, p_name text, p_cuisine text, p_country text, p_from text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  n  text := nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  cu text := nullif(regexp_replace(btrim(coalesce(p_cuisine, '')), '\s+', ' ', 'g'), '');
  co text := nullif(regexp_replace(btrim(coalesce(p_country, '')), '\s+', ' ', 'g'), '');
  dishes jsonb;
  cnt integer;
  new_dish jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_position IS NULL OR p_position NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'invalid_position'; END IF;
  IF n IS NULL OR char_length(n) > 80 OR char_length(coalesce(cu, '')) > 40 OR char_length(coalesce(co, '')) > 60
     OR p_from IS NULL OR p_from NOT IN ('suggestion', 'own') THEN
    RAISE EXCEPTION 'invalid_dish';
  END IF;
  PERFORM 1 FROM public.food_photos WHERE id = p_photo AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;

  dishes := private.food_photo_dishes(p_photo);
  cnt := jsonb_array_length(dishes);
  IF p_position > cnt + 1 THEN RAISE EXCEPTION 'invalid_position'; END IF;
  new_dish := jsonb_build_object('name', n, 'cuisine', cu, 'country', co, 'from', p_from);
  IF p_position = cnt + 1 THEN
    dishes := dishes || jsonb_build_array(new_dish);
  ELSE
    dishes := jsonb_set(dishes, ARRAY[(p_position - 1)::text], new_dish);
  END IF;
  PERFORM private.write_food_photo_dishes(p_photo, dishes);

  IF NOT (dishes @> '[{"from": "ai"}]'::jsonb) THEN
    DELETE FROM public.food_photo_dish_suggestions WHERE photo_id = p_photo;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_food_photo_plate(uuid, integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_food_photo_plate(uuid, integer, text, text, text, text) TO authenticated;

-- The owner removes the dish at p_position; the later plates move up (removing plate 1 promotes
-- plate 2), and so do their saved suggestions. A position with no dish does nothing.
-- Errors: not_signed_in, invalid_position, not_found.
CREATE FUNCTION public.remove_food_photo_plate(p_photo uuid, p_position integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  dishes jsonb;
  allsug jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_position IS NULL OR p_position NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'invalid_position'; END IF;
  PERFORM 1 FROM public.food_photos WHERE id = p_photo AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;

  dishes := private.food_photo_dishes(p_photo);
  IF p_position > jsonb_array_length(dishes) THEN RETURN; END IF;
  dishes := dishes - (p_position - 1);
  PERFORM private.write_food_photo_dishes(p_photo, dishes);

  SELECT jsonb_build_array(s.suggestions) || s.extra_suggestions INTO allsug
  FROM public.food_photo_dish_suggestions s WHERE s.photo_id = p_photo;
  IF FOUND THEN
    IF NOT (dishes @> '[{"from": "ai"}]'::jsonb) THEN
      DELETE FROM public.food_photo_dish_suggestions WHERE photo_id = p_photo;
    ELSE
      allsug := allsug - (p_position - 1);
      UPDATE public.food_photo_dish_suggestions
      SET suggestions = coalesce(allsug -> 0, '[]'::jsonb), extra_suggestions = allsug - 0
      WHERE photo_id = p_photo;
    END IF;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.remove_food_photo_plate(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_food_photo_plate(uuid, integer) TO authenticated;

-- suggest-dish (service role) replaces a photo's dishes and saved suggestions in one step.
-- p_dishes is the new ordered list (at most 6, each { name, cuisine, country, from }); p_suggestions
-- is plate 1's alternatives and p_extra_suggestions the alternatives of plates 2 to 6, in order.
-- Refused with 'changed' when a dish the owner chose or typed (not 'ai') is not in the new list, for
-- example because they picked one while Gemini was answering. Errors: not_found, invalid_dish, changed.
CREATE FUNCTION public.set_food_photo_dishes(p_photo uuid, p_owner uuid, p_dishes jsonb, p_suggestions jsonb, p_extra_suggestions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c jsonb;
BEGIN
  PERFORM 1 FROM public.food_photos WHERE id = p_photo AND owner_id = p_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  IF jsonb_typeof(p_dishes) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_suggestions) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_extra_suggestions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'invalid_dish';
  END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(private.food_photo_dishes(p_photo)) LOOP
    IF c ->> 'from' <> 'ai' AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_dishes) d
      WHERE lower(d ->> 'name') = lower(c ->> 'name') AND d ->> 'from' = c ->> 'from'
    ) THEN
      RAISE EXCEPTION 'changed';
    END IF;
  END LOOP;
  PERFORM private.write_food_photo_dishes(p_photo, p_dishes);
  INSERT INTO public.food_photo_dish_suggestions (photo_id, owner_id, suggestions, extra_suggestions, created_at)
  VALUES (p_photo, p_owner, p_suggestions, p_extra_suggestions, now())
  ON CONFLICT (photo_id) DO UPDATE
    SET suggestions = excluded.suggestions, extra_suggestions = excluded.extra_suggestions, created_at = excluded.created_at;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_food_photo_dishes(uuid, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_food_photo_dishes(uuid, uuid, jsonb, jsonb, jsonb) TO service_role;

-- Plate 1 as before: the owner sets (p_from 'suggestion' or 'own') or clears (p_name empty) the
-- dish. Same errors as before. Clearing now moves plate 2 up, and a chosen dish deletes the saved
-- suggestions only once no plate is an AI estimate any more.
CREATE OR REPLACE FUNCTION public.set_food_photo_dish(p_photo uuid, p_name text, p_cuisine text, p_country text, p_from text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '') IS NULL THEN
    PERFORM public.remove_food_photo_plate(p_photo, 1);
  ELSE
    PERFORM public.set_food_photo_plate(p_photo, 1, p_name, p_cuisine, p_country, p_from);
  END IF;
END;
$$;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261218000001`).
-- Dishes on plates 2 to 6 are lost; plate 1 stays.
-- DROP FUNCTION public.set_food_photo_dishes(uuid, uuid, jsonb, jsonb, jsonb), public.remove_food_photo_plate(uuid, integer),
--   public.set_food_photo_plate(uuid, integer, text, text, text, text);
-- DROP FUNCTION private.write_food_photo_dishes(uuid, jsonb), private.food_photo_dishes(uuid);
-- ALTER TABLE public.food_photo_dish_suggestions DROP COLUMN extra_suggestions;
-- DROP TABLE public.food_photo_extra_dishes;
-- CREATE OR REPLACE FUNCTION public.set_food_photo_dish(...)  -- restore the body from 20261129000003
