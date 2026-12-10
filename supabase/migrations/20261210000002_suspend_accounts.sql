-- Suspending accounts (docs/adr/0017, step f part 3b, 10 Dec 2026).
-- An admin deciding a report can "Remove and suspend": the person can no longer sign in and
-- everything they added is hidden from everyone except admins, until an admin lifts the suspension.
--
-- public.suspensions    one row per suspended person. Admins can read it; nobody writes it from the app.
--                       Rows are made and removed only by record_suspension(), which the suspend-user
--                       Edge Function calls with the service role after it has checked the caller is an admin.
-- private.is_suspended  used by the read policies below. A suspended person's recipes, food photos and
--                       comments (public and group) stop showing to others; admins still see them.
-- The sign-in block itself is Supabase Auth's ban, set by the Edge Function (it needs the service role).
-- Audit actions: user.suspend, user.lift.

CREATE TABLE public.suspensions (
  user_id      uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  suspended_at timestamptz NOT NULL DEFAULT now(),
  suspended_by uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  note         text        CHECK (note IS NULL OR char_length(note) <= 300)
);

ALTER TABLE public.suspensions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.suspensions FROM anon, authenticated;
GRANT SELECT ON public.suspensions TO authenticated;

CREATE POLICY "admins can read suspensions"
  ON public.suspensions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin));

CREATE FUNCTION private.is_suspended(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.suspensions s WHERE s.user_id = p_user)
$$;
REVOKE EXECUTE ON FUNCTION private.is_suspended(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_suspended(uuid) TO authenticated;

-- Called by the suspend-user Edge Function only (service role). 'undo' removes a row the function made
-- when blocking the sign-in failed straight after; it leaves no audit event.
CREATE FUNCTION public.record_suspension(p_actor uuid, p_target uuid, p_action text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_action = 'suspend' THEN
    INSERT INTO public.suspensions (user_id, suspended_by, note) VALUES (p_target, p_actor, p_note)
    ON CONFLICT (user_id) DO UPDATE SET suspended_by = EXCLUDED.suspended_by, note = EXCLUDED.note, suspended_at = now();
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (p_actor, 'user.suspend', jsonb_build_object('user_id', p_target, 'note', p_note));
  ELSIF p_action = 'lift' THEN
    DELETE FROM public.suspensions WHERE user_id = p_target;
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (p_actor, 'user.lift', jsonb_build_object('user_id', p_target));
  ELSIF p_action = 'undo' THEN
    DELETE FROM public.suspensions WHERE user_id = p_target;
  ELSE
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_suspension(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_suspension(uuid, uuid, text, text) TO service_role;

-- Read policies: a suspended person's content is hidden from everyone but admins (and the person, who cannot sign in).
DROP POLICY "signed-in users read ready recipes, their own, and copies they may see" ON public.recipes;
CREATE POLICY "signed-in users read ready recipes, their own, and copies they may see"
  ON public.recipes FOR SELECT TO authenticated
  USING (
    ((status = 'ready' AND NOT private.is_suspended(uploaded_by))
     OR uploaded_by = (SELECT auth.uid())
     OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
    AND (NOT is_copy OR private.can_read_copy(id, uploaded_by))
  );

DROP POLICY "owners, and checked photos for friends, group members and admins, can read food photos" ON public.food_photos;
CREATE POLICY "owners, and checked photos for friends, group members and admins, can read food photos"
  ON public.food_photos FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (check_status = 'ok' AND NOT private.is_suspended(owner_id) AND (
          (visibility = 'friends' AND EXISTS (
             SELECT 1 FROM public.friendships f WHERE f.user_id = (SELECT auth.uid()) AND f.friend_id = food_photos.owner_id))
          OR (visibility = 'group' AND private.is_group_member(group_id))))
    OR (check_status = 'held'
        AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
  );

DROP POLICY "signed-in users read comments on recipes they may see, except hidden ones" ON public.recipe_comments;
CREATE POLICY "signed-in users read comments on recipes they may see, except hidden ones"
  ON public.recipe_comments FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_comments.recipe_id)
    AND (
      (hidden_at IS NULL AND NOT private.is_suspended(author))
      OR author = (SELECT auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    )
  );

DROP POLICY "group members can read the group's comments" ON public.recipe_group_comments;
CREATE POLICY "group members can read the group's comments"
  ON public.recipe_group_comments FOR SELECT TO authenticated
  USING (
    private.is_group_member(group_id)
    AND (
      NOT private.is_suspended(author)
      OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    )
  );

-- Rollback (by hand; first lift the suspensions in the app, then in the Auth dashboard remove any ban):
-- DROP POLICY "group members can read the group's comments" ON public.recipe_group_comments;
-- CREATE POLICY "group members can read the group's comments" ON public.recipe_group_comments FOR SELECT TO authenticated
--   USING (private.is_group_member(group_id));
-- DROP POLICY "signed-in users read comments on recipes they may see, except hidden ones" ON public.recipe_comments;
-- CREATE POLICY "signed-in users read comments on recipes they may see, except hidden ones" ON public.recipe_comments FOR SELECT TO authenticated
--   USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_comments.recipe_id)
--          AND (hidden_at IS NULL OR author = (SELECT auth.uid())
--               OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)));
-- DROP POLICY "owners, and checked photos for friends, group members and admins, can read food photos" ON public.food_photos;
-- CREATE POLICY "owners, and checked photos for friends, group members and admins, can read food photos" ON public.food_photos FOR SELECT TO authenticated
--   USING (owner_id = (SELECT auth.uid())
--          OR (check_status = 'ok' AND ((visibility = 'friends' AND EXISTS (SELECT 1 FROM public.friendships f WHERE f.user_id = (SELECT auth.uid()) AND f.friend_id = food_photos.owner_id))
--                                       OR (visibility = 'group' AND private.is_group_member(group_id))))
--          OR (check_status = 'held' AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)));
-- DROP POLICY "signed-in users read ready recipes, their own, and copies they may see" ON public.recipes;
-- CREATE POLICY "signed-in users read ready recipes, their own, and copies they may see" ON public.recipes FOR SELECT TO authenticated
--   USING ((status = 'ready' OR uploaded_by = (SELECT auth.uid())
--           OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
--          AND (NOT is_copy OR private.can_read_copy(id, uploaded_by)));
-- DROP FUNCTION public.record_suspension(uuid, uuid, text, text);
-- DROP FUNCTION private.is_suspended(uuid);
-- DROP TABLE public.suspensions;
