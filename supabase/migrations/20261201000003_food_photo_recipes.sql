-- Food map, phase F4 (docs/adr/0012 point 7): recipes found for a photo's dish.
--
-- public.food_photo_recipes  the recipe(s) a food photo led to: the owner pasted a recipe page
--   that find-recipes showed (or their own link) into the link import, and the app links the new
--   recipe to the photo. Seen by whoever may see the photo (the recipe itself only if they may
--   see it); added and removed by the photo's owner. When parse-recipe rejects the import as a
--   duplicate, the link moves to the existing recipe (trigger below).
-- private.recipe_search_usage  recipe searches per person per day (find-recipes' limit).
-- Search results themselves are never stored (Gemini API terms for grounded results).

CREATE TABLE public.food_photo_recipes (
  photo_id   uuid        NOT NULL REFERENCES public.food_photos(id) ON DELETE CASCADE,
  recipe_id  uuid        NOT NULL REFERENCES public.recipes(id)     ON DELETE CASCADE,
  owner_id   uuid        NOT NULL REFERENCES auth.users(id)         ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (photo_id, recipe_id)
);
CREATE INDEX food_photo_recipes_recipe_idx ON public.food_photo_recipes (recipe_id);

ALTER TABLE public.food_photo_recipes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.food_photo_recipes FROM anon;
REVOKE UPDATE ON public.food_photo_recipes FROM authenticated;

-- How many recipes a photo links to (for the cap of 10; a function so the policy doesn't
-- query its own table).
CREATE FUNCTION private.food_photo_recipe_count(p_photo uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::integer FROM public.food_photo_recipes WHERE photo_id = p_photo
$$;
REVOKE EXECUTE ON FUNCTION private.food_photo_recipe_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.food_photo_recipe_count(uuid) TO authenticated;

-- The food_photos subquery runs under food_photos' own RLS: visible photo, visible link.
CREATE POLICY "who may see the photo can see its recipes"
  ON public.food_photo_recipes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.food_photos f WHERE f.id = photo_id));

CREATE POLICY "owners can link recipes to their photos"
  ON public.food_photo_recipes FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.food_photos f WHERE f.id = photo_id AND f.owner_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_id)
    AND private.food_photo_recipe_count(photo_id) < 10
  );

CREATE POLICY "owners can unlink recipes from their photos"
  ON public.food_photo_recipes FOR DELETE TO authenticated
  USING (owner_id = (SELECT auth.uid()));

-- An import rejected as a duplicate ('duplicate:<existing id>'): links move to the existing recipe.
CREATE FUNCTION private.food_photo_recipes_follow_duplicate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE existing uuid;
BEGIN
  BEGIN
    existing := substring(NEW.rejection_reason FROM '^duplicate:([0-9a-fA-F-]{36})$')::uuid;
  EXCEPTION WHEN others THEN
    RETURN NEW;
  END;
  IF existing IS NULL OR existing = NEW.id OR NOT EXISTS (SELECT 1 FROM public.recipes WHERE id = existing) THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.food_photo_recipes (photo_id, recipe_id, owner_id, created_at)
  SELECT photo_id, existing, owner_id, created_at FROM public.food_photo_recipes WHERE recipe_id = NEW.id
  ON CONFLICT (photo_id, recipe_id) DO NOTHING;
  DELETE FROM public.food_photo_recipes WHERE recipe_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.food_photo_recipes_follow_duplicate() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER food_photo_recipes_follow_duplicate
  AFTER UPDATE OF rejection_reason ON public.recipes
  FOR EACH ROW WHEN (NEW.rejection_reason LIKE 'duplicate:%' AND NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason)
  EXECUTE FUNCTION private.food_photo_recipes_follow_duplicate();

CREATE TABLE private.recipe_search_usage (
  user_id uuid    PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  day     date    NOT NULL,
  uses    integer NOT NULL
);
ALTER TABLE private.recipe_search_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.recipe_search_usage FROM PUBLIC, anon, authenticated;

-- Counts one recipe search for a user today; false when they are over p_limit.
CREATE FUNCTION public.use_recipe_search(p_user uuid, p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  INSERT INTO private.recipe_search_usage AS u (user_id, day, uses) VALUES (p_user, current_date, 1)
  ON CONFLICT (user_id) DO UPDATE SET
    uses = CASE WHEN u.day < current_date THEN 1 ELSE least(u.uses + 1, p_limit + 1) END,
    day  = current_date
  RETURNING uses INTO n;
  RETURN n <= p_limit;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.use_recipe_search(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_recipe_search(uuid, integer) TO service_role;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261201000003`):
-- DROP FUNCTION public.use_recipe_search(uuid, integer);
-- DROP TABLE private.recipe_search_usage;
-- DROP TRIGGER food_photo_recipes_follow_duplicate ON public.recipes;
-- DROP FUNCTION private.food_photo_recipes_follow_duplicate();
-- DROP POLICY "owners can link recipes to their photos" ON public.food_photo_recipes;
-- DROP FUNCTION private.food_photo_recipe_count(uuid);
-- DROP TABLE public.food_photo_recipes;
