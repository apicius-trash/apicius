-- Friend request from a recipe (4 Dec 2026): ask the person who added a recipe to be friends,
-- by their user id instead of their email (which stays hidden).
--
-- private.request_friend_between(me, other)  the rules of request_friend() (ADR 0008), shared:
--   not yourself, already friends → 'already_friends', they asked first → accepted ('friends'),
--   at most 20 open requests (too_many), else 'requested'.
-- public.request_friend(email)    unchanged behaviour, now uses the shared rules
-- public.request_friend_user(id)  the same by user id; not_found for an unknown id
-- public.friendship_with(id)      'self' | 'friends' | 'requested' | 'incoming' | 'none', for the
--                                 button on the recipe page (only about the caller's own ties)

CREATE FUNCTION private.request_friend_between(me uuid, other uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF other = me THEN RAISE EXCEPTION 'self'; END IF;
  IF EXISTS (SELECT 1 FROM public.friendships WHERE user_id = me AND friend_id = other) THEN
    RETURN 'already_friends';
  END IF;
  -- They asked first: asking back accepts.
  IF EXISTS (SELECT 1 FROM public.friend_requests WHERE from_user = other AND to_user = me) THEN
    PERFORM private.make_friends(me, other);
    RETURN 'friends';
  END IF;
  IF (SELECT count(*) FROM public.friend_requests WHERE from_user = me) >= 20 THEN
    RAISE EXCEPTION 'too_many';
  END IF;
  INSERT INTO public.friend_requests (from_user, to_user) VALUES (me, other) ON CONFLICT DO NOTHING;
  RETURN 'requested';
END;
$$;
REVOKE EXECUTE ON FUNCTION private.request_friend_between(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_friend(p_email text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me    uuid := auth.uid();
  addr  text := lower(btrim(coalesce(p_email, '')));
  other uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT u.id INTO other FROM auth.users u WHERE lower(u.email) = addr;
  IF other IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  RETURN private.request_friend_between(me, other);
END;
$$;

CREATE FUNCTION public.request_friend_user(p_user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user) THEN RAISE EXCEPTION 'not_found'; END IF;
  RETURN private.request_friend_between(me, p_user);
END;
$$;

CREATE FUNCTION public.friendship_with(p_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL OR p_user IS NULL THEN NULL
    WHEN p_user = (SELECT auth.uid()) THEN 'self'
    WHEN EXISTS (SELECT 1 FROM public.friendships WHERE user_id = (SELECT auth.uid()) AND friend_id = p_user) THEN 'friends'
    WHEN EXISTS (SELECT 1 FROM public.friend_requests WHERE from_user = (SELECT auth.uid()) AND to_user = p_user) THEN 'requested'
    WHEN EXISTS (SELECT 1 FROM public.friend_requests WHERE from_user = p_user AND to_user = (SELECT auth.uid())) THEN 'incoming'
    ELSE 'none'
  END
$$;

REVOKE EXECUTE ON FUNCTION public.request_friend_user(uuid), public.friendship_with(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_friend_user(uuid), public.friendship_with(uuid) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261204000003`):
-- DROP FUNCTION public.friendship_with(uuid), public.request_friend_user(uuid);
-- then restore public.request_friend(text) from migration 20261121000002 (its body inlined the
-- rules), and DROP FUNCTION private.request_friend_between(uuid, uuid);
