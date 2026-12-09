-- Food photos are checked before anyone else sees them (docs/adr/0017, step (e), decided 9 Dec 2026).
-- suggest-dish already looks at each photo with Gemini; it now also says whether the photo is
-- acceptable. Until then a photo is 'pending' and only its owner can see it; 'ok' shows it to the
-- people it is shared with; 'held' (Gemini flagged it) is kept for an admin and is readable by
-- its owner and admins only. The owner cannot delete a held photo (as with flagged recipes, rule 3a).
--
-- Photos that exist today are marked 'ok': they were shared before this check existed.
-- Only Edge Functions (service role) change check_status: there is no UPDATE grant or policy.
--
-- Every other table and file that follows a photo's visibility (the photo files in storage, the
-- linked recipes, the view counts) reads food_photos under these same row policies, so one
-- policy change hides all of it.

ALTER TABLE public.food_photos
  ADD COLUMN check_status text NOT NULL DEFAULT 'ok' CHECK (check_status IN ('pending', 'ok', 'held'));
ALTER TABLE public.food_photos ALTER COLUMN check_status SET DEFAULT 'pending';

DROP POLICY "owners, friends and group members can read food photos" ON public.food_photos;
CREATE POLICY "owners, and checked photos for friends, group members and admins, can read food photos"
  ON public.food_photos FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (check_status = 'ok' AND (
          (visibility = 'friends' AND EXISTS (
             SELECT 1 FROM public.friendships f WHERE f.user_id = (SELECT auth.uid()) AND f.friend_id = food_photos.owner_id))
          OR (visibility = 'group' AND private.is_group_member(group_id))))
    OR (check_status = 'held'
        AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
  );

DROP POLICY "owners can delete their food photos" ON public.food_photos;
CREATE POLICY "owners can delete their food photos unless held for review"
  ON public.food_photos FOR DELETE TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND check_status <> 'held');

-- Rollback (by hand):
-- DROP POLICY "owners can delete their food photos unless held for review" ON public.food_photos;
-- CREATE POLICY "owners can delete their food photos" ON public.food_photos FOR DELETE TO authenticated
--   USING (owner_id = (SELECT auth.uid()));
-- DROP POLICY "owners, and checked photos for friends, group members and admins, can read food photos" ON public.food_photos;
-- CREATE POLICY "owners, friends and group members can read food photos" ON public.food_photos FOR SELECT TO authenticated
--   USING (owner_id = (SELECT auth.uid())
--     OR (visibility = 'friends' AND EXISTS (SELECT 1 FROM public.friendships f WHERE f.user_id = (SELECT auth.uid()) AND f.friend_id = food_photos.owner_id))
--     OR (visibility = 'group' AND private.is_group_member(group_id)));
-- ALTER TABLE public.food_photos DROP COLUMN check_status;
