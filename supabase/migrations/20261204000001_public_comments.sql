-- Public comments (4 Dec 2026; ADR 0011 note): every user can comment on every recipe.
--
-- public.recipe_comments  a comment (1–500 characters) on a recipe, seen by everyone signed in
--                         (like the recipe catalogue, ADR 0008). No editing. Deleted by its
--                         author, the recipe's uploader or an admin (public.user_roles.is_admin).
--                         With the recipe or the author's account, it goes too (CASCADE).
-- Group comments (public.recipe_group_comments) stay as they are: private to their group.
-- The 30-an-hour limit counts both kinds together.
--
-- Access: RLS, signed-in users read; writes only through add_recipe_comment() and
-- delete_recipe_comment() (errors: not_signed_in, invalid_comment, comment_limit, not_ready).

CREATE TABLE public.recipe_comments (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id  uuid        NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  author     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500 AND body = btrim(body)),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recipe_comments_recipe_idx ON public.recipe_comments (recipe_id, created_at);
CREATE INDEX recipe_comments_author_idx ON public.recipe_comments (author, created_at DESC);

ALTER TABLE public.recipe_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recipe_comments FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.recipe_comments FROM authenticated;

CREATE POLICY "signed-in users can read recipe comments"
  ON public.recipe_comments FOR SELECT TO authenticated
  USING (true);

CREATE FUNCTION public.add_recipe_comment(p_recipe uuid, p_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me   uuid := auth.uid();
  body text := btrim(regexp_replace(replace(coalesce(p_body, ''), E'\r', ''), E'\n{3,}', E'\n\n', 'g'));
  cid  uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF char_length(body) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'invalid_comment'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE id = p_recipe AND status = 'ready') THEN
    RAISE EXCEPTION 'not_ready';
  END IF;
  IF (SELECT count(*) FROM public.recipe_comments WHERE author = me AND created_at > now() - interval '1 hour')
     + (SELECT count(*) FROM public.recipe_group_comments WHERE author = me AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'comment_limit';
  END IF;
  INSERT INTO public.recipe_comments (recipe_id, author, body) VALUES (p_recipe, me, body) RETURNING id INTO cid;
  RETURN cid;
END;
$$;

-- The author, the recipe's uploader, or an admin.
CREATE FUNCTION public.delete_recipe_comment(p_comment uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.recipe_comments c
  WHERE c.id = p_comment
    AND (c.author = auth.uid()
         OR EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = c.recipe_id AND r.uploaded_by = auth.uid())
         OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.is_admin));
$$;

REVOKE EXECUTE ON FUNCTION public.add_recipe_comment(uuid, text), public.delete_recipe_comment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_recipe_comment(uuid, text), public.delete_recipe_comment(uuid) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261204000001`).
-- Deletes every public comment:
-- DROP FUNCTION public.delete_recipe_comment(uuid), public.add_recipe_comment(uuid, text);
-- DROP TABLE public.recipe_comments;
