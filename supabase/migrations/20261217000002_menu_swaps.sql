-- A swap per menu recipe (docs/adr/0033, point 10): each recipe on a menu can be set to one of its saved protein
-- swap options (vegetarian, vegan, half and half), which the cook page, the shopping list button and the public menu
-- pages then use.
--
-- public.menu_recipes.swap_id / swap_mode  the chosen swap: NULL = the recipe as written. swap_mode is 'all' or
--                      'half' like household_recipe_picks (docs/adr/0010); a swap_mode without a swap_id means the
--                      original. The foreign key names the recipe too, so the swap must belong to the entry's recipe,
--                      and deleting a swap (Gemini rewrote the options, or the steps were edited) returns the entry
--                      to the original, the same as for the shopping list.
-- public.save_menu(menu, name, note, guests, items)  items may now carry "swap_id" and "swap_mode":
--                      [{ "recipe_id": "...", "course": "Mains" | null, "swap_id": "..." | null, "swap_mode": "all" | "half" }]
--                      A swap_id must be a swap of that entry's recipe (else invalid_items); a swap_id without a
--                      swap_mode means 'all'. Everything else is as in migration 20261217000001.
--
-- Access: no change. The column is covered by the table's existing RLS (members read their household's entries;
-- nobody writes the table directly, only save_menu does).

ALTER TABLE public.menu_recipes
  ADD COLUMN swap_id   uuid,
  ADD COLUMN swap_mode text CHECK (swap_mode IN ('all', 'half')),
  ADD CONSTRAINT menu_recipes_swap_fk
    FOREIGN KEY (swap_id, recipe_id) REFERENCES public.recipe_swaps (id, recipe_id) ON DELETE SET NULL (swap_id);

CREATE OR REPLACE FUNCTION public.save_menu(p_menu uuid, p_name text, p_note text, p_guests integer, p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me     uuid := auth.uid();
  hid    uuid;
  v_menu uuid;
  name_  text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  note_  text := nullif(btrim(coalesce(p_note, '')), '');
  total  integer;
  uniq   integer;
  item   record;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT household_id INTO hid FROM public.household_members WHERE user_id = me;
  IF hid IS NULL THEN RAISE EXCEPTION 'not_in_household'; END IF;
  IF char_length(name_) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF note_ IS NOT NULL AND char_length(note_) > 500 THEN RAISE EXCEPTION 'invalid_note'; END IF;
  IF p_guests IS NULL OR p_guests NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_guests'; END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  -- The list: every entry has a recipe id that is a real UUID, none twice, a course from the list or none, and a
  -- swap that is a real UUID of that recipe's own swaps or none.
  BEGIN
    SELECT count(*), count(DISTINCT (e.value ->> 'recipe_id')::uuid) INTO total, uniq FROM jsonb_array_elements(p_items) AS e;
    PERFORM nullif(e.value ->> 'swap_id', '')::uuid FROM jsonb_array_elements(p_items) AS e;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'invalid_items';
  END;
  IF total <> uniq THEN RAISE EXCEPTION 'invalid_items'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS e
    WHERE nullif(e.value ->> 'course', '') IS NOT NULL AND (e.value ->> 'course') NOT IN
          ('Starters', 'Mains', 'Sides', 'Desserts', 'Baked goods', 'Breakfast', 'Soups', 'Drinks', 'Sauces', 'Other')
  ) THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS e
    WHERE nullif(e.value ->> 'swap_mode', '') IS NOT NULL AND (e.value ->> 'swap_mode') NOT IN ('all', 'half')
  ) THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS e
    WHERE nullif(e.value ->> 'swap_id', '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.recipe_swaps s
        WHERE s.id = (e.value ->> 'swap_id')::uuid AND s.recipe_id = (e.value ->> 'recipe_id')::uuid
      )
  ) THEN
    RAISE EXCEPTION 'invalid_items';
  END IF;

  IF p_menu IS NULL THEN
    IF (SELECT count(*) FROM public.menus WHERE household_id = hid) >= 20 THEN RAISE EXCEPTION 'menu_limit'; END IF;
    INSERT INTO public.menus (household_id, name, note, guests, created_by)
    VALUES (hid, name_, note_, p_guests, me) RETURNING id INTO v_menu;
  ELSE
    UPDATE public.menus SET name = name_, note = note_, guests = p_guests, updated_at = now()
    WHERE id = p_menu AND household_id = hid RETURNING id INTO v_menu;
    IF v_menu IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  END IF;

  -- A recipe that is new to this menu must be one the caller can open. One that is already on it may have been
  -- held back since; it stays until someone removes it, so a menu can still be saved.
  FOR item IN SELECT (e.value ->> 'recipe_id')::uuid AS recipe_id FROM jsonb_array_elements(p_items) AS e LOOP
    IF NOT EXISTS (SELECT 1 FROM public.menu_recipes mr WHERE mr.menu_id = v_menu AND mr.recipe_id = item.recipe_id)
       AND NOT EXISTS (
         SELECT 1 FROM public.recipes r
         WHERE r.id = item.recipe_id AND r.status = 'ready' AND NOT private.is_suspended(r.uploaded_by)
           AND (NOT r.is_copy OR private.can_read_copy(r.id, r.uploaded_by))
       ) THEN
      RAISE EXCEPTION 'not_ready';
    END IF;
  END LOOP;

  DELETE FROM public.menu_recipes WHERE menu_id = v_menu;
  INSERT INTO public.menu_recipes (menu_id, recipe_id, course, position, swap_id, swap_mode)
  SELECT v_menu, (e.value ->> 'recipe_id')::uuid, nullif(e.value ->> 'course', ''), e.ordinality::integer,
         nullif(e.value ->> 'swap_id', '')::uuid,
         CASE WHEN nullif(e.value ->> 'swap_id', '') IS NULL THEN NULL ELSE coalesce(nullif(e.value ->> 'swap_mode', ''), 'all') END
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS e(value, ordinality);
  RETURN v_menu;
END;
$$;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261217000002`): put back save_menu from
-- migration 20261217000001, then
-- ALTER TABLE public.menu_recipes DROP CONSTRAINT menu_recipes_swap_fk, DROP COLUMN swap_mode, DROP COLUMN swap_id;
