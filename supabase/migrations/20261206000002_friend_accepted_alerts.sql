-- Friend accepted alerts (6 Dec 2026): tell the person who asked when someone accepts their
-- friend request, or joins from their invite.
--
-- public.friendships.alert  on the asker's own row only: 'accepted' (their request was accepted,
--                           including by asking back) or 'joined' (the invited person signed in);
--                           null for the other row and for friendships made before this
-- public.profiles.friend_alerts_seen_at  when I last looked at them (not readable by others;
--                           profiles grants SELECT on listed columns only)
-- private.make_friends(a, b)  unchanged rows; every caller passes the accepting / joining person
--                           as a and the asker as b, so b's row gets the alert
-- my_friend_alerts()        my alerts from the last 30 days, newest first (≤ 20), with the friend's
--                           name and picture and is_new
-- my_unseen_friend_alert_count(), mark_friend_alerts_seen()
-- Removing a friend deletes both rows, and with them the alert.

ALTER TABLE public.friendships
  ADD COLUMN alert text CHECK (alert IN ('accepted', 'joined'));
ALTER TABLE public.profiles ADD COLUMN friend_alerts_seen_at timestamptz;

CREATE OR REPLACE FUNCTION private.make_friends(a uuid, b uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.friendships (user_id, friend_id, alert) VALUES
    (a, b, NULL),
    (b, a, CASE WHEN EXISTS (SELECT 1 FROM public.invites i WHERE i.invited_by = b AND i.accepted_by = a
                                   AND i.accepted_at > now() - interval '1 minute')
                THEN 'joined' ELSE 'accepted' END)
  ON CONFLICT DO NOTHING;
  DELETE FROM public.friend_requests WHERE (from_user = a AND to_user = b) OR (from_user = b AND to_user = a);
$$;
REVOKE EXECUTE ON FUNCTION private.make_friends(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_friend_alerts()
RETURNS TABLE (friend_id uuid, friend_name text, avatar_url text, kind text, created_at timestamptz, is_new boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.friend_id, p.display_name, p.avatar_url, f.alert, f.created_at,
         f.created_at > coalesce((SELECT friend_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity')
  FROM public.friendships f
  LEFT JOIN public.profiles p ON p.id = f.friend_id
  WHERE f.user_id = (SELECT auth.uid()) AND f.alert IS NOT NULL AND f.created_at > now() - interval '30 days'
  ORDER BY f.created_at DESC
  LIMIT 20
$$;

CREATE FUNCTION public.my_unseen_friend_alert_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::integer FROM public.friendships f
  WHERE f.user_id = (SELECT auth.uid()) AND f.alert IS NOT NULL AND f.created_at > now() - interval '30 days'
    AND f.created_at > coalesce((SELECT friend_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity')
$$;

CREATE FUNCTION public.mark_friend_alerts_seen()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.profiles SET friend_alerts_seen_at = now() WHERE id = (SELECT auth.uid())
$$;

REVOKE EXECUTE ON FUNCTION public.my_friend_alerts(), public.my_unseen_friend_alert_count(), public.mark_friend_alerts_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friend_alerts(), public.my_unseen_friend_alert_count(), public.mark_friend_alerts_seen() TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261206000002`):
-- DROP FUNCTION public.mark_friend_alerts_seen(), public.my_unseen_friend_alert_count(), public.my_friend_alerts();
-- CREATE OR REPLACE FUNCTION private.make_friends(a uuid, b uuid) … (the body from 20261121000002);
-- ALTER TABLE public.profiles DROP COLUMN friend_alerts_seen_at;
-- ALTER TABLE public.friendships DROP COLUMN alert;
