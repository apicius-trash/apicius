-- Profile pages (docs/adr/0021): the one thing the page cannot read through row level security.
--
-- public.get_profile(person)  a member's name, picture and join date, for the profile page.
--                             Returns no row when the person is suspended (they have no page), unless
--                             the caller is an admin, who still sees it to review. Needs a signed-in
--                             caller; anon gets nothing. Never returns the email address.
--
-- Recipes, food photos and comments are read by the page itself with the viewer's own login, so what
-- the viewer may not see is never returned. No new table.

CREATE FUNCTION public.get_profile(p_person uuid)
RETURNS TABLE (id uuid, display_name text, avatar_url text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, p.display_name, p.avatar_url, p.created_at
  FROM public.profiles p
  WHERE p.id = p_person
    AND (SELECT auth.uid()) IS NOT NULL
    AND (NOT private.is_suspended(p.id)
         OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = (SELECT auth.uid()) AND r.is_admin))
$$;
REVOKE EXECUTE ON FUNCTION public.get_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profile(uuid) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261212000005`):
-- DROP FUNCTION public.get_profile(uuid);
