-- Comment alerts (4 Dec 2026): in-app alerts when someone comments on a recipe I added.
--
-- public.profiles.comment_alerts_seen_at  when I last looked at my alerts (not readable by
--                                          others; profiles grants SELECT on listed columns only)
-- my_comment_alerts(limit)        the latest comments by others on recipes I uploaded, from the
--                                 last 30 days: public ones (recipe_comments) and those in groups
--                                 I'm still in (recipe_group_comments), newest first, ≤ 50
-- my_unseen_comment_alert_count() how many of those are newer than comment_alerts_seen_at
-- mark_comment_alerts_seen()      sets comment_alerts_seen_at to now
-- Nothing new is stored about the comments themselves; only what I may already read is returned.

ALTER TABLE public.profiles ADD COLUMN comment_alerts_seen_at timestamptz;

CREATE FUNCTION private.comment_alerts_for(p_me uuid)
RETURNS TABLE (id uuid, recipe_id uuid, recipe_name text, author_name text, body text, group_name text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.recipe_id, coalesce(r.name, r.filename), p.display_name, c.body, NULL::text, c.created_at
  FROM public.recipe_comments c
  JOIN public.recipes r ON r.id = c.recipe_id AND r.uploaded_by = p_me
  LEFT JOIN public.profiles p ON p.id = c.author
  WHERE c.author <> p_me AND c.created_at > now() - interval '30 days'
  UNION ALL
  SELECT c.id, c.recipe_id, coalesce(r.name, r.filename), p.display_name, c.body, g.name, c.created_at
  FROM public.recipe_group_comments c
  JOIN public.recipes r ON r.id = c.recipe_id AND r.uploaded_by = p_me
  JOIN public.social_groups g ON g.id = c.group_id
  JOIN public.social_group_members m ON m.group_id = c.group_id AND m.user_id = p_me
  LEFT JOIN public.profiles p ON p.id = c.author
  WHERE c.author <> p_me AND c.created_at > now() - interval '30 days'
$$;
REVOKE EXECUTE ON FUNCTION private.comment_alerts_for(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_comment_alerts(p_limit integer DEFAULT 30)
RETURNS TABLE (id uuid, recipe_id uuid, recipe_name text, author_name text, body text, group_name text, created_at timestamptz, is_new boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id, a.recipe_id, a.recipe_name, a.author_name, a.body, a.group_name, a.created_at,
         a.created_at > coalesce((SELECT comment_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity')
  FROM private.comment_alerts_for((SELECT auth.uid())) a
  ORDER BY a.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 30), 1), 50)
$$;

CREATE FUNCTION public.my_unseen_comment_alert_count()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::integer
  FROM private.comment_alerts_for((SELECT auth.uid())) a
  WHERE a.created_at > coalesce((SELECT comment_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity')
$$;

CREATE FUNCTION public.mark_comment_alerts_seen()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.profiles SET comment_alerts_seen_at = now() WHERE id = (SELECT auth.uid())
$$;

REVOKE EXECUTE ON FUNCTION public.my_comment_alerts(integer), public.my_unseen_comment_alert_count(), public.mark_comment_alerts_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_comment_alerts(integer), public.my_unseen_comment_alert_count(), public.mark_comment_alerts_seen() TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261204000002`):
-- DROP FUNCTION public.mark_comment_alerts_seen(), public.my_unseen_comment_alert_count(), public.my_comment_alerts(integer), private.comment_alerts_for(uuid);
-- ALTER TABLE public.profiles DROP COLUMN comment_alerts_seen_at;
