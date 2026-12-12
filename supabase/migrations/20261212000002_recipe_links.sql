-- Share links (docs/adr/0020): a link to one recipe that anyone can open without an account.
--
-- public.recipe_links  one link per recipe per person at a time. The token is 64 hex characters
--                      (two random UUIDs, about 244 random bits). A link lasts 30 days and can be
--                      revoked. Deleting the recipe or the person deletes their links (CASCADE).
--
-- Access: RLS is on and only the person who made a link can read it. Nobody can write to the table
-- directly. People make and revoke links through the two functions below; the public page reads
-- through an Edge Function with the service role, never through this table from the browser.
-- anon gets nothing.
--
-- public.create_recipe_link(recipe)      the caller must be able to open the recipe (ready, owner not
--                                         suspended, and a private copy only if the caller may read it).
--                                         Re-uses an active link. At most 20 new links per 24 hours.
-- public.revoke_recipe_link(recipe)      ends the caller's active link for that recipe.
-- public.create_invite_for(inviter, email)  service role only. The join form on the link page makes a
--                                         normal invite from the person who shared. Never raises about
--                                         the address, so the page can answer the same every time.
-- Audit actions: social.link_created, social.link_revoked, social.invite_from_link.
-- Errors: not_signed_in, not_ready, link_limit.

CREATE TABLE public.recipe_links (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  token       text        NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
                                  CHECK (token ~ '^[0-9a-f]{64}$'),
  recipe_id   uuid        NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  created_by  uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '30 days',
  revoked_at  timestamptz
);
CREATE UNIQUE INDEX recipe_links_one_active ON public.recipe_links (created_by, recipe_id) WHERE revoked_at IS NULL;
CREATE INDEX recipe_links_creator_idx ON public.recipe_links (created_by, created_at DESC);

ALTER TABLE public.recipe_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recipe_links FROM anon;

CREATE POLICY "people can read their own recipe links"
  ON public.recipe_links FOR SELECT TO authenticated
  USING (created_by = (SELECT auth.uid()));

CREATE FUNCTION public.create_recipe_link(p_recipe uuid)
RETURNS public.recipe_links LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me   uuid := auth.uid();
  link public.recipe_links;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.recipes r
    WHERE r.id = p_recipe AND r.status = 'ready' AND NOT private.is_suspended(r.uploaded_by)
      AND (NOT r.is_copy OR private.can_read_copy(r.id, r.uploaded_by))
  ) THEN
    RAISE EXCEPTION 'not_ready';
  END IF;
  -- An old link that ended (revoked or expired) is replaced by a new one.
  UPDATE public.recipe_links SET revoked_at = now()
  WHERE created_by = me AND recipe_id = p_recipe AND revoked_at IS NULL AND expires_at <= now();
  SELECT * INTO link FROM public.recipe_links
  WHERE created_by = me AND recipe_id = p_recipe AND revoked_at IS NULL;
  IF FOUND THEN RETURN link; END IF;
  IF (SELECT count(*) FROM public.recipe_links WHERE created_by = me AND created_at > now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'link_limit';
  END IF;
  INSERT INTO public.recipe_links (recipe_id, created_by) VALUES (p_recipe, me) RETURNING * INTO link;
  INSERT INTO private.audit_events (actor_id, action) VALUES (me, 'social.link_created');
  RETURN link;
END;
$$;

CREATE FUNCTION public.revoke_recipe_link(p_recipe uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  UPDATE public.recipe_links SET revoked_at = now()
  WHERE created_by = me AND recipe_id = p_recipe AND revoked_at IS NULL;
  IF FOUND THEN
    INSERT INTO private.audit_events (actor_id, action) VALUES (me, 'social.link_revoked');
  END IF;
END;
$$;

-- Same rules as create_invite, run for the person who shared. Returns what happened so the Edge
-- Function knows whether to send an email: created, exists (open invite already there, no second
-- email), already_user, invalid_email, limit (5 in 24 hours, shared with create_invite) or blocked
-- (the sharer is suspended).
CREATE FUNCTION public.create_invite_for(p_inviter uuid, p_email text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  addr text := lower(btrim(coalesce(p_email, '')));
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
  INSERT INTO public.invites (email, invited_by) VALUES (addr, p_inviter);
  INSERT INTO private.audit_events (actor_id, action) VALUES (p_inviter, 'social.invite_from_link');
  RETURN 'created';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_recipe_link(uuid), public.revoke_recipe_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_recipe_link(uuid), public.revoke_recipe_link(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.create_invite_for(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_invite_for(uuid, text) TO service_role;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261212000002`).
-- Deletes every share link; links already given out stop working:
-- DROP FUNCTION public.create_invite_for(uuid, text), public.revoke_recipe_link(uuid), public.create_recipe_link(uuid);
-- DROP TABLE public.recipe_links;
