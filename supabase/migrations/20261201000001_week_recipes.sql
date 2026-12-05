-- This week's recipes (1 Dec 2026): the household's saved set of recipes to cook, with the
-- servings and protein swap they were shopped for, so they're easy to find after the shop.
--
-- public.household_week_recipes  one set per household, replaced by each save:
--   source 'manual'   "Save as this week's recipes" on the Shopping tab (save_week_recipes())
--   source 'ah_send'  a send to AH that reached AH (done or partial), by retailer-send
--   Copied from public.household_recipe_picks, so the server never trusts a list from the
--   browser. Members read it and can remove a recipe (cooked, or not making it after all);
--   only the save functions add rows. Deleted with the household or the recipe; a deleted
--   swap leaves the recipe with its original protein.

CREATE TABLE public.household_week_recipes (
  household_id uuid        NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  recipe_id    uuid        NOT NULL REFERENCES public.recipes(id)    ON DELETE CASCADE,
  servings     numeric     NOT NULL CHECK (servings > 0),
  swap_id      uuid,
  swap_mode    text        CHECK (swap_mode IN ('all', 'half')),
  source       text        NOT NULL CHECK (source IN ('manual', 'ah_send')),
  saved_by     uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  saved_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, recipe_id),
  CONSTRAINT household_week_recipes_swap_fkey
    FOREIGN KEY (swap_id, recipe_id) REFERENCES public.recipe_swaps (id, recipe_id) ON DELETE SET NULL (swap_id)
);

ALTER TABLE public.household_week_recipes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.household_week_recipes FROM anon;
REVOKE INSERT, UPDATE ON public.household_week_recipes FROM authenticated;

CREATE POLICY "members can read this week's recipes"
  ON public.household_week_recipes FOR SELECT TO authenticated
  USING (private.is_household_member(household_id));

CREATE POLICY "members can remove this week's recipes"
  ON public.household_week_recipes FOR DELETE TO authenticated
  USING (private.is_household_member(household_id));

-- Replaces the household's set with its current list picks. With an empty list it changes
-- nothing (a send of staples only must not wipe the week). Returns the number saved.
CREATE FUNCTION private.save_week_recipes(p_household uuid, p_source text, p_user uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.household_recipe_picks WHERE household_id = p_household) THEN
    RETURN 0;
  END IF;
  DELETE FROM public.household_week_recipes WHERE household_id = p_household;
  INSERT INTO public.household_week_recipes (household_id, recipe_id, servings, swap_id, swap_mode, source, saved_by)
  SELECT p.household_id, p.recipe_id, p.servings, p.swap_id,
         CASE WHEN p.swap_id IS NULL THEN NULL ELSE p.swap_mode END, p_source, p_user
  FROM public.household_recipe_picks p
  WHERE p.household_id = p_household;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.save_week_recipes(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

-- "Save as this week's recipes": the caller's household. Errors: not_in_household, empty_list.
CREATE FUNCTION public.save_week_recipes()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hid uuid;
  n integer;
BEGIN
  SELECT household_id INTO hid FROM public.household_members WHERE user_id = (SELECT auth.uid());
  IF hid IS NULL THEN RAISE EXCEPTION 'not_in_household'; END IF;
  n := private.save_week_recipes(hid, 'manual', (SELECT auth.uid()));
  IF n = 0 THEN RAISE EXCEPTION 'empty_list'; END IF;
  RETURN n;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_week_recipes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_week_recipes() TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261201000001`):
-- DROP FUNCTION public.save_week_recipes(), private.save_week_recipes(uuid, text, uuid);
-- DROP TABLE public.household_week_recipes;
