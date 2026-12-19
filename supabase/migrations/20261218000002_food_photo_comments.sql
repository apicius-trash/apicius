-- Comments on food photos (docs/adr/0035, 18 Dec 2026).
--
-- public.food_photo_comments  a comment (1-500 characters) on a food photo. Readable by whoever can read
--                             the photo (the select policy asks food_photos, so its own policies apply: owner,
--                             friends, group members, checked photos). A comment under review (hidden_at) is
--                             readable by its author and admins only (an admin can read it even if the photo is not shared with them); a suspended person's comments are hidden
--                             from everyone else. Deleted with the photo or the author's account (CASCADE).
--                             edited_at is set when the author edits (no history is kept).
-- Writes: add_food_photo_comment() runs as the caller, so the insert policy decides who may comment (anyone who
--   can see the photo) and a trigger cleans the text and applies the limit of 30 comments an hour per person
--   (recipe comments, group comments and photo comments count together). Only photo_id and body can be
--   inserted. edit_food_photo_comment() (author only, not while under review) and delete_food_photo_comment()
--   (author, the photo's owner, an admin, or the creator of the photo's group) are definer functions.
--   Errors are short codes: not_signed_in, not_found, invalid_comment, comment_limit.
-- Reports: content_reports.photo_comment_id (exactly one of four targets now). report_food_photo_comment()
--   runs as the caller (the insert policy checks they can see the comment, and it is not their own). One
--   report hides the comment (hidden_at) until an admin decides with review_photo_comment_report(comment,
--   'keep' | 'remove', note). Audit actions photo_comment.report / .report_keep / .report_remove.
-- Alerts: private.comment_alerts_for() also returns comments by others on photos I own (last 30 days) with
--   photo_id, kind ('recipe' | 'photo') and photo_title (the photo's first dish, may be null);
--   my_comment_alerts() returns the same columns.

CREATE TABLE public.food_photo_comments (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id   uuid        NOT NULL REFERENCES public.food_photos(id) ON DELETE CASCADE,
  author     uuid        NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500 AND body = btrim(body)),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at  timestamptz,
  hidden_at  timestamptz
);
CREATE INDEX food_photo_comments_photo_idx ON public.food_photo_comments (photo_id, created_at);
CREATE INDEX food_photo_comments_author_idx ON public.food_photo_comments (author, created_at DESC);

ALTER TABLE public.food_photo_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.food_photo_comments FROM anon, authenticated;
GRANT SELECT ON public.food_photo_comments TO authenticated;
GRANT INSERT (photo_id, body) ON public.food_photo_comments TO authenticated;

-- The EXISTS runs under the caller's own policies on food_photos: they read the comments of photos they may see.
CREATE POLICY "people read comments on food photos they may see, except hidden ones"
  ON public.food_photo_comments FOR SELECT TO authenticated
  USING (
    (
      EXISTS (SELECT 1 FROM public.food_photos f WHERE f.id = food_photo_comments.photo_id)
      AND (
        (hidden_at IS NULL AND NOT private.is_suspended(author))
        OR author = (SELECT auth.uid())
        OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
      )
    )
    -- An admin can read a reported comment even on a photo shared only with friends, to decide on the report.
    OR (hidden_at IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
  );

CREATE POLICY "people comment on food photos they may see"
  ON public.food_photo_comments FOR INSERT TO authenticated
  WITH CHECK (
    author = (SELECT auth.uid())
    AND hidden_at IS NULL AND edited_at IS NULL
    AND EXISTS (SELECT 1 FROM public.food_photos f WHERE f.id = food_photo_comments.photo_id)
  );

-- Cleans the text (as the recipe comments do) and applies the hourly limit.
CREATE FUNCTION private.food_photo_comment_before_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.body := btrim(regexp_replace(replace(coalesce(NEW.body, ''), E'\r', ''), E'\n{3,}', E'\n\n', 'g'));
  IF char_length(NEW.body) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'invalid_comment'; END IF;
  IF (SELECT count(*) FROM public.recipe_comments WHERE author = NEW.author AND created_at > now() - interval '1 hour')
     + (SELECT count(*) FROM public.recipe_group_comments WHERE author = NEW.author AND created_at > now() - interval '1 hour')
     + (SELECT count(*) FROM public.food_photo_comments WHERE author = NEW.author AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'comment_limit';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.food_photo_comment_before_insert() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER food_photo_comment_before_insert BEFORE INSERT ON public.food_photo_comments
  FOR EACH ROW EXECUTE FUNCTION private.food_photo_comment_before_insert();

-- Runs as the caller: the policies decide whether they may see the photo and comment on it.
CREATE FUNCTION public.add_food_photo_comment(p_photo uuid, p_body text)
RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.food_photos WHERE id = p_photo) THEN RAISE EXCEPTION 'not_found'; END IF;
  INSERT INTO public.food_photo_comments (photo_id, body) VALUES (p_photo, p_body) RETURNING id INTO cid;
  RETURN cid;
END;
$$;

-- The author only, and not while a report is open. The same cleaning and length as a new comment.
CREATE FUNCTION public.edit_food_photo_comment(p_comment uuid, p_body text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me   uuid := auth.uid();
  new_body text := btrim(regexp_replace(replace(coalesce(p_body, ''), E'\r', ''), E'\n{3,}', E'\n\n', 'g'));
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF char_length(new_body) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'invalid_comment'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.food_photo_comments c WHERE c.id = p_comment AND c.author = me AND c.hidden_at IS NULL) THEN
    RAISE EXCEPTION 'not_found';
  END IF;
  UPDATE public.food_photo_comments SET body = new_body, edited_at = now()
  WHERE id = p_comment AND author = me AND hidden_at IS NULL AND food_photo_comments.body <> new_body;
END;
$$;

-- The author, the photo's owner, an admin, or the creator of the group the photo is shared with.
CREATE FUNCTION public.delete_food_photo_comment(p_comment uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.food_photo_comments c
  WHERE c.id = p_comment
    AND (c.author = auth.uid()
         OR EXISTS (SELECT 1 FROM public.food_photos f WHERE f.id = c.photo_id AND f.owner_id = auth.uid())
         OR EXISTS (SELECT 1 FROM public.food_photos f
                    JOIN public.social_groups g ON g.id = f.group_id
                    WHERE f.id = c.photo_id AND f.visibility = 'group' AND g.created_by = auth.uid())
         OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = auth.uid() AND u.is_admin));
$$;

REVOKE EXECUTE ON FUNCTION public.add_food_photo_comment(uuid, text), public.edit_food_photo_comment(uuid, text),
  public.delete_food_photo_comment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_food_photo_comment(uuid, text), public.edit_food_photo_comment(uuid, text),
  public.delete_food_photo_comment(uuid) TO authenticated;

-- Reports -------------------------------------------------------------------------------------------------

ALTER TABLE public.content_reports
  ADD COLUMN photo_comment_id uuid REFERENCES public.food_photo_comments(id) ON DELETE CASCADE;
ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_one_target;
ALTER TABLE public.content_reports
  ADD CONSTRAINT content_reports_one_target CHECK (num_nonnulls(photo_id, comment_id, cook_photo_id, photo_comment_id) = 1);
CREATE UNIQUE INDEX content_reports_photo_comment_once ON public.content_reports (photo_comment_id, reporter_id) WHERE photo_comment_id IS NOT NULL;

DROP POLICY "people can report photos and comments they can see, not their own" ON public.content_reports;
CREATE POLICY "people can report photos and comments they can see, not their own"
  ON public.content_reports FOR INSERT TO authenticated
  WITH CHECK (
    reporter_id = (SELECT auth.uid())
    AND (
      (photo_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.food_photos f
         WHERE f.id = content_reports.photo_id AND f.owner_id <> (SELECT auth.uid()) AND f.check_status = 'ok'))
      OR (comment_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.recipe_comments c
         WHERE c.id = content_reports.comment_id AND c.author <> (SELECT auth.uid()) AND c.hidden_at IS NULL))
      OR (cook_photo_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.recipe_cook_photos p
         WHERE p.id = content_reports.cook_photo_id AND p.owner_id <> (SELECT auth.uid()) AND p.check_status = 'ok'))
      OR (photo_comment_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.food_photo_comments c
         WHERE c.id = content_reports.photo_comment_id AND c.author <> (SELECT auth.uid()) AND c.hidden_at IS NULL))
    )
  );

CREATE OR REPLACE FUNCTION private.content_report_check()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.content_reports c
             WHERE c.reporter_id = NEW.reporter_id
               AND ((NEW.photo_id IS NOT NULL AND c.photo_id = NEW.photo_id)
                    OR (NEW.comment_id IS NOT NULL AND c.comment_id = NEW.comment_id)
                    OR (NEW.cook_photo_id IS NOT NULL AND c.cook_photo_id = NEW.cook_photo_id)
                    OR (NEW.photo_comment_id IS NOT NULL AND c.photo_comment_id = NEW.photo_comment_id))) THEN
    RAISE EXCEPTION 'already_reported' USING ERRCODE = '23505';
  END IF;
  IF private.reports_today(NEW.reporter_id) >= 10 THEN
    RAISE EXCEPTION 'daily_limit' USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.content_report_added()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.photo_id IS NOT NULL THEN
    UPDATE public.food_photos SET check_status = 'held', reported_at = now() WHERE id = NEW.photo_id AND check_status = 'ok';
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'photo.report', jsonb_build_object('photo_id', NEW.photo_id, 'reason', NEW.reason));
  ELSIF NEW.cook_photo_id IS NOT NULL THEN
    UPDATE public.recipe_cook_photos SET check_status = 'held', reported_at = now() WHERE id = NEW.cook_photo_id AND check_status = 'ok';
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'cook_photo.report', jsonb_build_object('photo_id', NEW.cook_photo_id, 'reason', NEW.reason));
  ELSIF NEW.photo_comment_id IS NOT NULL THEN
    UPDATE public.food_photo_comments SET hidden_at = now() WHERE id = NEW.photo_comment_id AND hidden_at IS NULL;
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'photo_comment.report', jsonb_build_object('comment_id', NEW.photo_comment_id, 'reason', NEW.reason));
  ELSE
    UPDATE public.recipe_comments SET hidden_at = now() WHERE id = NEW.comment_id AND hidden_at IS NULL;
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'comment.report', jsonb_build_object('comment_id', NEW.comment_id, 'reason', NEW.reason));
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.report_food_photo_comment(p_comment uuid, p_reason text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.content_reports (photo_comment_id, reporter_id, reason) VALUES (p_comment, auth.uid(), p_reason)
$$;
REVOKE EXECUTE ON FUNCTION public.report_food_photo_comment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_food_photo_comment(uuid, text) TO authenticated;

CREATE FUNCTION public.review_photo_comment_report(p_comment uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me   uuid := auth.uid();
  c    public.food_photo_comments%ROWTYPE;
  note text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = me AND u.is_admin) THEN
    RAISE EXCEPTION 'not_admin' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('keep', 'remove') THEN
    RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023';
  END IF;
  -- Same plain-text rule as the note on a recipe decision (migration 20261207000001).
  IF note IS NOT NULL AND (char_length(note) > 300 OR note ~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]') THEN
    RAISE EXCEPTION 'invalid_note' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO c FROM public.food_photo_comments WHERE id = p_comment FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF c.hidden_at IS NULL THEN RAISE EXCEPTION 'not_reported' USING ERRCODE = '22023'; END IF;

  IF p_decision = 'keep' THEN
    UPDATE public.food_photo_comments SET hidden_at = NULL WHERE id = p_comment;
    UPDATE public.content_reports SET resolved_at = now() WHERE photo_comment_id = p_comment AND resolved_at IS NULL;
  ELSE
    -- The reports go with the comment (ON DELETE CASCADE); the audit event below keeps the record.
    DELETE FROM public.food_photo_comments WHERE id = p_comment;
  END IF;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'photo_comment.report_' || p_decision,
          jsonb_build_object('comment_id', p_comment, 'author', c.author, 'photo_id', c.photo_id, 'note', note));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.review_photo_comment_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_photo_comment_report(uuid, text, text) TO authenticated;

-- Alerts --------------------------------------------------------------------------------------------------
-- The result gains photo_id, kind and photo_title, so the functions are replaced.

DROP FUNCTION public.my_comment_alerts(integer);
DROP FUNCTION private.comment_alerts_for(uuid);

CREATE FUNCTION private.comment_alerts_for(p_me uuid)
RETURNS TABLE (id uuid, recipe_id uuid, recipe_name text, author_name text, body text, group_name text, created_at timestamptz,
               photo_id uuid, kind text, photo_title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.recipe_id, coalesce(r.name, r.filename), p.display_name, c.body, NULL::text, c.created_at,
         NULL::uuid, 'recipe'::text, NULL::text
  FROM public.recipe_comments c
  JOIN public.recipes r ON r.id = c.recipe_id AND r.uploaded_by = p_me
  LEFT JOIN public.profiles p ON p.id = c.author
  WHERE c.author <> p_me AND c.created_at > now() - interval '30 days'
  UNION ALL
  SELECT c.id, c.recipe_id, coalesce(r.name, r.filename), p.display_name, c.body, g.name, c.created_at,
         NULL::uuid, 'recipe'::text, NULL::text
  FROM public.recipe_group_comments c
  JOIN public.recipes r ON r.id = c.recipe_id AND r.uploaded_by = p_me
  JOIN public.social_groups g ON g.id = c.group_id
  JOIN public.social_group_members m ON m.group_id = c.group_id AND m.user_id = p_me
  LEFT JOIN public.profiles p ON p.id = c.author
  WHERE c.author <> p_me AND c.created_at > now() - interval '30 days'
  UNION ALL
  SELECT c.id, NULL::uuid, NULL::text, p.display_name, c.body, NULL::text, c.created_at,
         c.photo_id, 'photo'::text, f.dish_name
  FROM public.food_photo_comments c
  JOIN public.food_photos f ON f.id = c.photo_id AND f.owner_id = p_me
  LEFT JOIN public.profiles p ON p.id = c.author
  WHERE c.author <> p_me AND c.hidden_at IS NULL AND NOT private.is_suspended(c.author)
    AND c.created_at > now() - interval '30 days'
$$;
REVOKE EXECUTE ON FUNCTION private.comment_alerts_for(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_comment_alerts(p_limit integer DEFAULT 30)
RETURNS TABLE (id uuid, recipe_id uuid, recipe_name text, author_name text, body text, group_name text, created_at timestamptz, is_new boolean,
               photo_id uuid, kind text, photo_title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id, a.recipe_id, a.recipe_name, a.author_name, a.body, a.group_name, a.created_at,
         a.created_at > coalesce((SELECT comment_alerts_seen_at FROM public.profiles WHERE id = (SELECT auth.uid())), '-infinity'),
         a.photo_id, a.kind, a.photo_title
  FROM private.comment_alerts_for((SELECT auth.uid())) a
  ORDER BY a.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 30), 1), 50)
$$;
REVOKE EXECUTE ON FUNCTION public.my_comment_alerts(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_comment_alerts(integer) TO authenticated;

-- Rollback (by hand; deletes every comment on food photos, and the reports of them):
-- (restore my_comment_alerts() and private.comment_alerts_for() from migration 20261204000002)
-- DELETE FROM public.content_reports WHERE photo_comment_id IS NOT NULL;
-- DROP FUNCTION public.review_photo_comment_report(uuid, text, text), public.report_food_photo_comment(uuid, text);
-- (restore private.content_report_check() and private.content_report_added() and the insert policy from migration 20261212000007)
-- DROP INDEX public.content_reports_photo_comment_once;
-- ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_one_target;
-- ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_one_target CHECK (num_nonnulls(photo_id, comment_id, cook_photo_id) = 1);
-- ALTER TABLE public.content_reports DROP COLUMN photo_comment_id;
-- DROP FUNCTION public.delete_food_photo_comment(uuid), public.edit_food_photo_comment(uuid, text), public.add_food_photo_comment(uuid, text);
-- DROP TABLE public.food_photo_comments;
-- DROP FUNCTION private.food_photo_comment_before_insert();
