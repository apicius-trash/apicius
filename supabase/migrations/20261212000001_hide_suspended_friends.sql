-- Hide suspended people from friends lists (docs/adr/0017, open item after part 3b, 12 Dec 2026).
-- A suspended person's recipes, food photos and comments were already hidden, but they still showed in
-- their friends' friends lists. The friendships read policy now leaves out a row whose friend is
-- suspended, for everyone except admins. The friendship itself stays, so lifting the suspension
-- brings the person back. Functions that run with their own rights (find people, sharing, alerts)
-- are unchanged. No new table, so no new policies besides this replaced one.

DROP POLICY "people can read their friendships" ON public.friendships;
CREATE POLICY "people can read their friendships"
  ON public.friendships FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      NOT private.is_suspended(friend_id)
      OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    )
  );

-- Rollback (by hand): DROP POLICY "people can read their friendships" ON public.friendships;
--   CREATE POLICY "people can read their friendships" ON public.friendships FOR SELECT TO authenticated
--     USING (user_id = (SELECT auth.uid()));
