-- Menus (docs/adr/0031): a named, ordered list of recipes owned by the household, shared with a link.
--
-- public.menus         one row per menu: household, name (1-80), note (up to 500), guest count (1-100).
-- public.menu_recipes  the recipes on a menu: course (the recipe course list of ADR 0018, or none) and position.
--                      Deleting a recipe removes it from every menu; positions may then have gaps.
-- public.menu_links    one active link per menu (not per person: the menu belongs to the household).
--                      The token is 64 hex characters (two random UUIDs). A link lasts 30 days and can be stopped.
--
-- Access: RLS is on for all three. Members of the household read its menus and entries (and its menus' links)
-- through private.is_household_member(), and may delete a menu. Nobody writes the tables directly (no INSERT or
-- UPDATE grant): a menu and its list are saved together by save_menu(), links are made and stopped by
-- create_menu_link() and revoke_menu_link(). The public menu page reads through an Edge Function with the
-- service role, never through these tables from the browser. anon gets nothing.
--
-- public.save_menu(menu, name, note, guests, items)  menu null = a new menu. items is a JSON array in menu order:
--                      [{ "recipe_id": "...", "course": "Mains" | null }]. Replaces the list in one step. A recipe
--                      new to the menu must be one the caller can open (ready, owner not suspended, a private copy
--                      only if the caller may read it). At most 20 menus per household, 30 recipes per menu.
--                      Returns the menu id.
-- public.create_menu_link(menu) / public.revoke_menu_link(menu)  any member of the menu's household.
--                      A link needs at least one recipe on the menu; re-uses an active link; at most 20 new menu
--                      links per person per 24 hours.
-- private.purge_share_link_data()  now also deletes menu links 30 days after they end.
-- Errors: not_signed_in, not_in_household, not_found, invalid_name, invalid_note, invalid_guests, invalid_items,
--         menu_limit, not_ready, empty_menu, link_limit.
-- Audit actions: social.menu_link_created, social.menu_link_revoked.

CREATE TABLE public.menus (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid        NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name         text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  note         text        CHECK (note IS NULL OR char_length(note) <= 500),
  guests       integer     NOT NULL DEFAULT 4 CHECK (guests BETWEEN 1 AND 100),
  created_by   uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX menus_household_idx ON public.menus (household_id, created_at DESC);

CREATE TABLE public.menu_recipes (
  menu_id   uuid    NOT NULL REFERENCES public.menus(id)   ON DELETE CASCADE,
  recipe_id uuid    NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  course    text    CHECK (course IS NULL OR course IN
                      ('Starters', 'Mains', 'Sides', 'Desserts', 'Baked goods', 'Breakfast', 'Soups', 'Drinks', 'Sauces', 'Other')),
  position  integer NOT NULL CHECK (position >= 1),
  PRIMARY KEY (menu_id, recipe_id),
  UNIQUE (menu_id, position)
);
CREATE INDEX menu_recipes_recipe_idx ON public.menu_recipes (recipe_id);

CREATE TABLE public.menu_links (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  token      text        NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
                                 CHECK (token ~ '^[0-9a-f]{64}$'),
  menu_id    uuid        NOT NULL REFERENCES public.menus(id) ON DELETE CASCADE,
  created_by uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  revoked_at timestamptz
);
CREATE UNIQUE INDEX menu_links_one_active ON public.menu_links (menu_id) WHERE revoked_at IS NULL;
CREATE INDEX menu_links_creator_idx ON public.menu_links (created_by, created_at DESC);

ALTER TABLE public.menus        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_links   ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.menus, public.menu_recipes, public.menu_links FROM anon;
REVOKE INSERT, UPDATE ON public.menus, public.menu_recipes, public.menu_links FROM authenticated;
REVOKE DELETE ON public.menu_recipes, public.menu_links FROM authenticated;

CREATE POLICY "members can read their household's menus"
  ON public.menus FOR SELECT TO authenticated
  USING (private.is_household_member(household_id));

CREATE POLICY "members can delete their household's menus"
  ON public.menus FOR DELETE TO authenticated
  USING (private.is_household_member(household_id));

CREATE POLICY "members can read the recipes of their household's menus"
  ON public.menu_recipes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.menus m WHERE m.id = menu_id AND private.is_household_member(m.household_id)));

CREATE POLICY "members can read the links of their household's menus"
  ON public.menu_links FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.menus m WHERE m.id = menu_id AND private.is_household_member(m.household_id)));

CREATE FUNCTION public.save_menu(p_menu uuid, p_name text, p_note text, p_guests integer, p_items jsonb)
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

  -- The list: every entry has a recipe id that is a real UUID, none twice, and a course from the list or none.
  BEGIN
    SELECT count(*), count(DISTINCT (e.value ->> 'recipe_id')::uuid) INTO total, uniq FROM jsonb_array_elements(p_items) AS e;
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
  INSERT INTO public.menu_recipes (menu_id, recipe_id, course, position)
  SELECT v_menu, (e.value ->> 'recipe_id')::uuid, nullif(e.value ->> 'course', ''), e.ordinality::integer
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS e(value, ordinality);
  RETURN v_menu;
END;
$$;

CREATE FUNCTION public.create_menu_link(p_menu uuid)
RETURNS public.menu_links LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me   uuid := auth.uid();
  link public.menu_links;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.menus m WHERE m.id = p_menu AND private.is_household_member(m.household_id)) THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.menu_recipes WHERE menu_id = p_menu) THEN RAISE EXCEPTION 'empty_menu'; END IF;
  -- An old link that ended (revoked or expired) is replaced by a new one.
  UPDATE public.menu_links SET revoked_at = now()
  WHERE menu_id = p_menu AND revoked_at IS NULL AND expires_at <= now();
  SELECT * INTO link FROM public.menu_links WHERE menu_id = p_menu AND revoked_at IS NULL;
  IF FOUND THEN RETURN link; END IF;
  IF (SELECT count(*) FROM public.menu_links WHERE created_by = me AND created_at > now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'link_limit';
  END IF;
  INSERT INTO public.menu_links (menu_id, created_by) VALUES (p_menu, me) RETURNING * INTO link;
  INSERT INTO private.audit_events (actor_id, action) VALUES (me, 'social.menu_link_created');
  RETURN link;
END;
$$;

CREATE FUNCTION public.revoke_menu_link(p_menu uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.menus m WHERE m.id = p_menu AND private.is_household_member(m.household_id)) THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  UPDATE public.menu_links SET revoked_at = now() WHERE menu_id = p_menu AND revoked_at IS NULL;
  IF FOUND THEN
    INSERT INTO private.audit_events (actor_id, action) VALUES (me, 'social.menu_link_revoked');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_menu(uuid, text, text, integer, jsonb), public.create_menu_link(uuid), public.revoke_menu_link(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_menu(uuid, text, text, integer, jsonb), public.create_menu_link(uuid), public.revoke_menu_link(uuid)
  TO authenticated;

-- The nightly clean-up (docs/adr/0020) also deletes menu links 30 days after they end.
CREATE OR REPLACE FUNCTION private.purge_share_link_data()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.recipe_links
  WHERE coalesce(revoked_at, expires_at) < now() - interval '30 days'
     OR expires_at < now() - interval '30 days';
  DELETE FROM public.menu_links
  WHERE coalesce(revoked_at, expires_at) < now() - interval '30 days'
     OR expires_at < now() - interval '30 days';
  DELETE FROM public.public_hits WHERE hit_at < now() - interval '1 day';
$$;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261217000001`):
-- Restore private.purge_share_link_data() from migration 20261212000004 (recipe links and public_hits only), then:
-- DROP FUNCTION public.save_menu(uuid, text, text, integer, jsonb), public.create_menu_link(uuid), public.revoke_menu_link(uuid);
-- DROP TABLE public.menu_links, public.menu_recipes, public.menus;
