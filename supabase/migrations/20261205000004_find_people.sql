-- Find people by name (decided 4 Dec 2026): everyone can be found, with an opt-out.
--
-- public.profiles.findable  true by default; not readable by others (profiles grants SELECT on
--                           listed columns only), so nobody can see who opted out
-- find_people(query)        up to 10 people whose name, or any word in it, starts with the query
--                           (2–50 characters, case-insensitive; % and _ are taken literally).
--                           Never the caller; skips people who opted out. Returns id, display_name,
--                           avatar_url and the caller's friendship with them (as friendship_with()).
--                           Errors: not_signed_in, invalid_query.
-- set_findable(on)          the caller's own setting
-- am_findable()             the caller's own setting (true if there is no profile row yet)
--
-- Note: display names were already readable by every signed-in user (20261121000003); the
-- opt-out hides a person from this search, not their name next to their recipes and comments.

ALTER TABLE public.profiles ADD COLUMN findable boolean NOT NULL DEFAULT true;

CREATE FUNCTION public.find_people(p_query text)
RETURNS TABLE (id uuid, display_name text, avatar_url text, friendship text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  q  text := btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'));
  pat text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF char_length(q) < 2 OR char_length(q) > 50 THEN RAISE EXCEPTION 'invalid_query'; END IF;
  pat := replace(replace(replace(lower(q), '\', '\\'), '%', '\%'), '_', '\_');

  RETURN QUERY
  SELECT p.id, p.display_name, p.avatar_url,
         CASE
           WHEN EXISTS (SELECT 1 FROM public.friendships f WHERE f.user_id = me AND f.friend_id = p.id) THEN 'friends'
           WHEN EXISTS (SELECT 1 FROM public.friend_requests r WHERE r.from_user = me AND r.to_user = p.id) THEN 'requested'
           WHEN EXISTS (SELECT 1 FROM public.friend_requests r WHERE r.from_user = p.id AND r.to_user = me) THEN 'incoming'
           ELSE 'none'
         END
  FROM public.profiles p
  WHERE p.id <> me
    AND p.findable
    AND p.display_name IS NOT NULL
    AND (lower(p.display_name) LIKE pat || '%' OR lower(p.display_name) LIKE '% ' || pat || '%')
  ORDER BY (lower(p.display_name) LIKE pat || '%') DESC, p.display_name
  LIMIT 10;
END;
$$;

CREATE FUNCTION public.set_findable(p_on boolean)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.profiles SET findable = coalesce(p_on, true) WHERE id = (SELECT auth.uid())
$$;

CREATE FUNCTION public.am_findable()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT findable FROM public.profiles WHERE id = (SELECT auth.uid())), true)
$$;

REVOKE EXECUTE ON FUNCTION public.find_people(text), public.set_findable(boolean), public.am_findable() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_people(text), public.set_findable(boolean), public.am_findable() TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261205000004`):
-- DROP FUNCTION public.am_findable(), public.set_findable(boolean), public.find_people(text);
-- ALTER TABLE public.profiles DROP COLUMN findable;
