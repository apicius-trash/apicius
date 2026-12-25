-- Invite request alerts (25 Dec 2026, idea-invite-request-notice): tell the person who shared a recipe or
-- menu link, in the Social tab's "New friends" card, when someone asks for an invite from it
-- (docs/adr/0020, 0031).
--
-- public.invites.requested_via    'recipe' | 'menu' when the invite was made by the join form on a link
--                                 page; null for invites made by hand
-- public.invites.requested_label  the recipe's or menu's name at that moment (≤ 80 characters), shown only
--                                 to the sharer; never the address
-- create_invite_for(inviter, email, via, label)  as before, and records where the request came from
-- my_friend_alerts()              now also lists open invite requests (kind 'requested', no friend_id): from
--                                 the last 30 days, not yet accepted or revoked, so when the person joins the
--                                 request goes and the "joined" alert takes over. New columns alert_key
--                                 (unique per line) and link_label.
-- my_unseen_friend_alert_count()  counts them too (same "seen" time as the other alerts)

ALTER TABLE public.invites
  ADD COLUMN requested_via text CHECK (requested_via IN ('recipe', 'menu')),
  ADD COLUMN requested_label text CHECK (requested_label IS NULL OR char_length(requested_label) BETWEEN 1 AND 80);
ALTER TABLE public.invites
  ADD CONSTRAINT invites_label_needs_via CHECK (requested_label IS NULL OR requested_via IS NOT NULL);

DROP FUNCTION public.create_invite_for(uuid, text);
CREATE FUNCTION public.create_invite_for(p_inviter uuid, p_email text, p_via text DEFAULT NULL, p_label text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  addr text := lower(btrim(coalesce(p_email, '')));
  via text := CASE WHEN p_via IN ('recipe', 'menu') THEN p_via END;
  label text := CASE WHEN via IS NULL THEN NULL ELSE nullif(left(btrim(coalesce(p_label, '')), 80), '') END;
BEGIN
  IF p_inviter IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_inviter)
     OR private.is_suspended(p_inviter) THEN
    RETURN 'blocked';
  END IF;
  IF char_length(addr) > 254 OR addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RETURN 'invalid_email';
  END IF;
  PERFORM private.purge_unused_invites();
  IF EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = addr) THEN RETURN 'already_user'; END IF;
  IF EXISTS (SELECT 1 FROM public.invites
             WHERE invited_by = p_inviter AND email = addr AND accepted_at IS NULL AND revoked_at IS NULL) THEN
    RETURN 'exists';
  END IF;
  IF (SELECT count(*) FROM public.invites WHERE invited_by = p_inviter AND created_at > now() - interval '24 hours') >= 5 THEN
    RETURN 'limit';
  END IF;
  INSERT INTO public.invites (email, invited_by, requested_via, requested_label) VALUES (addr, p_inviter, via, label);
  INSERT INTO private.audit_events (actor_id, action) VALUES (p_inviter, 'social.invite_from_link');
  RETURN 'created';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_invite_for(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_invite_for(uuid, text, text, text) TO service_role;

DROP FUNCTION public.my_friend_alerts();
CREATE FUNCTION public.my_friend_alerts()
RETURNS TABLE (alert_key text, friend_id uuid, friend_name text, avatar_url text, kind text, link_label text,
               created_at timestamptz, is_new boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT 'f:' || f.friend_id::text, f.friend_id, p.display_name, p.avatar_url, f.alert, NULL::text, f.created_at,
           f.created_at > coalesce((SELECT friend_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity')
    FROM public.friendships f
    LEFT JOIN public.profiles p ON p.id = f.friend_id
    WHERE f.user_id = (SELECT auth.uid()) AND f.alert IS NOT NULL AND f.created_at > now() - interval '30 days'
    UNION ALL
    SELECT 'i:' || i.id::text, NULL::uuid, NULL::text, NULL::text, 'requested', i.requested_label, i.created_at,
           i.created_at > coalesce((SELECT friend_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity')
    FROM public.invites i
    WHERE i.invited_by = (SELECT auth.uid()) AND i.requested_via IS NOT NULL
      AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.created_at > now() - interval '30 days'
  ) a
  ORDER BY 7 DESC
  LIMIT 20
$$;

CREATE OR REPLACE FUNCTION public.my_unseen_friend_alert_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (
    (SELECT count(*) FROM public.friendships f
     WHERE f.user_id = (SELECT auth.uid()) AND f.alert IS NOT NULL AND f.created_at > now() - interval '30 days'
       AND f.created_at > coalesce((SELECT friend_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity'))
    +
    (SELECT count(*) FROM public.invites i
     WHERE i.invited_by = (SELECT auth.uid()) AND i.requested_via IS NOT NULL
       AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.created_at > now() - interval '30 days'
       AND i.created_at > coalesce((SELECT friend_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity'))
  )::integer
$$;

REVOKE EXECUTE ON FUNCTION public.my_friend_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_friend_alerts() TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261225000002`):
-- DROP FUNCTION public.my_friend_alerts();
-- CREATE FUNCTION public.my_friend_alerts() … (the body from 20261206000002);
-- CREATE OR REPLACE FUNCTION public.my_unseen_friend_alert_count() … (the body from 20261206000002);
-- DROP FUNCTION public.create_invite_for(uuid, text, text, text);
-- CREATE FUNCTION public.create_invite_for(p_inviter uuid, p_email text) … (the body from 20261212000002);
-- ALTER TABLE public.invites DROP CONSTRAINT invites_label_needs_via, DROP COLUMN requested_label, DROP COLUMN requested_via;
