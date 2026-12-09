-- Reporting food photos and public comments (docs/adr/0017 rule 6 and 7, step (f) part 2, 9 Dec 2026).
-- Part 1 (migration 20261209000005) did recipes. The same rule applies: one report hides the item
-- until an admin decides, reports are readable by admins only, and one person can send at most 10
-- reports in 24 hours in total, across recipes, photos and comments (private.reports_today).
--
-- public.content_reports   one row per reporter and photo or comment (a second report is refused), with a
--                          reason. Reporters insert through report_food_photo() / report_recipe_comment()
--                          (invoker functions: the insert policy checks that the caller may see the item,
--                          so RLS on food_photos and recipe_comments decides); only admins read it.
--                          Triggers refuse a repeat or a 11th report (daily_limit, already_reported) and hold the item.
-- food_photos.reported_at  a reported photo moves to check_status 'held' (migration 20261209000003), so
--                          it is hidden like a flagged one; reported_at tells the admin which it is.
--                          review_food_photo() (replaced here) clears it and marks the reports resolved.
-- recipe_comments.hidden_at  a reported comment is readable by its author and admins only (the author
--                          sees it marked "Under review"). review_comment_report(comment, keep|remove, note):
--                          keep shows it again; remove deletes it. Audit actions photo.report,
--                          comment.report, comment.report_keep, comment.report_remove.
--
-- Also replaced: report_recipe() now uses the shared daily limit.

ALTER TABLE public.food_photos ADD COLUMN reported_at timestamptz;
ALTER TABLE public.recipe_comments ADD COLUMN hidden_at timestamptz;

CREATE TABLE public.content_reports (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id    uuid        REFERENCES public.food_photos(id) ON DELETE CASCADE,
  comment_id  uuid        REFERENCES public.recipe_comments(id) ON DELETE CASCADE,
  reporter_id uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason      text        NOT NULL CHECK (reason IN ('explicit', 'illegal', 'personal_data', 'copyright', 'other')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK ((photo_id IS NULL) <> (comment_id IS NULL))
);
CREATE UNIQUE INDEX content_reports_photo_once ON public.content_reports (photo_id, reporter_id) WHERE photo_id IS NOT NULL;
CREATE UNIQUE INDEX content_reports_comment_once ON public.content_reports (comment_id, reporter_id) WHERE comment_id IS NOT NULL;
CREATE INDEX content_reports_reporter_idx ON public.content_reports (reporter_id, created_at);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_reports FROM anon, authenticated;
GRANT SELECT, INSERT ON public.content_reports TO authenticated;

CREATE POLICY "admins can read content reports"
  ON public.content_reports FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin));

-- The EXISTS subqueries run under the caller's own row policies: they may report only what they can see.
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
    )
  );

-- Reports sent by one person in the last 24 hours, of every kind.
CREATE FUNCTION private.reports_today(p_user uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT count(*) FROM public.recipe_reports WHERE reporter_id = p_user AND created_at > now() - interval '24 hours')::integer
       + (SELECT count(*) FROM public.content_reports WHERE reporter_id = p_user AND created_at > now() - interval '24 hours')::integer
$$;
REVOKE EXECUTE ON FUNCTION private.reports_today(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.reports_today(uuid) TO authenticated;

CREATE FUNCTION private.content_report_check()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.content_reports c
             WHERE c.reporter_id = NEW.reporter_id
               AND ((NEW.photo_id IS NOT NULL AND c.photo_id = NEW.photo_id)
                    OR (NEW.comment_id IS NOT NULL AND c.comment_id = NEW.comment_id))) THEN
    RAISE EXCEPTION 'already_reported' USING ERRCODE = '23505';
  END IF;
  IF private.reports_today(NEW.reporter_id) >= 10 THEN
    RAISE EXCEPTION 'daily_limit' USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.content_report_check() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER content_report_check BEFORE INSERT ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION private.content_report_check();

-- One report hides the item until an admin decides.
CREATE FUNCTION private.content_report_added()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.photo_id IS NOT NULL THEN
    UPDATE public.food_photos SET check_status = 'held', reported_at = now() WHERE id = NEW.photo_id AND check_status = 'ok';
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'photo.report', jsonb_build_object('photo_id', NEW.photo_id, 'reason', NEW.reason));
  ELSE
    UPDATE public.recipe_comments SET hidden_at = now() WHERE id = NEW.comment_id AND hidden_at IS NULL;
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'comment.report', jsonb_build_object('comment_id', NEW.comment_id, 'reason', NEW.reason));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.content_report_added() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER content_report_added AFTER INSERT ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION private.content_report_added();

CREATE FUNCTION public.report_food_photo(p_photo uuid, p_reason text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.content_reports (photo_id, reporter_id, reason) VALUES (p_photo, auth.uid(), p_reason)
$$;
REVOKE EXECUTE ON FUNCTION public.report_food_photo(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_food_photo(uuid, text) TO authenticated;

CREATE FUNCTION public.report_recipe_comment(p_comment uuid, p_reason text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.content_reports (comment_id, reporter_id, reason) VALUES (p_comment, auth.uid(), p_reason)
$$;
REVOKE EXECUTE ON FUNCTION public.report_recipe_comment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_recipe_comment(uuid, text) TO authenticated;

-- A hidden comment is read by its author and admins only (the recipe-visibility rule from
-- migration 20261206000004 stays).
DROP POLICY "signed-in users read comments on recipes they may see" ON public.recipe_comments;
CREATE POLICY "signed-in users read comments on recipes they may see, except hidden ones"
  ON public.recipe_comments FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_comments.recipe_id)
    AND (
      hidden_at IS NULL
      OR author = (SELECT auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    )
  );

CREATE FUNCTION public.review_comment_report(p_comment uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me   uuid := auth.uid();
  c    public.recipe_comments%ROWTYPE;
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

  SELECT * INTO c FROM public.recipe_comments WHERE id = p_comment FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF c.hidden_at IS NULL THEN RAISE EXCEPTION 'not_reported' USING ERRCODE = '22023'; END IF;

  IF p_decision = 'keep' THEN
    UPDATE public.recipe_comments SET hidden_at = NULL WHERE id = p_comment;
    UPDATE public.content_reports SET resolved_at = now() WHERE comment_id = p_comment AND resolved_at IS NULL;
  ELSE
    -- The reports go with the comment (ON DELETE CASCADE); the audit event below keeps the record.
    DELETE FROM public.recipe_comments WHERE id = p_comment;
  END IF;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'comment.report_' || p_decision,
          jsonb_build_object('comment_id', p_comment, 'author', c.author, 'recipe_id', c.recipe_id, 'note', note));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.review_comment_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_comment_report(uuid, text, text) TO authenticated;

-- Replaced: report_recipe() with the shared daily limit.
CREATE OR REPLACE FUNCTION public.report_recipe(p_recipe uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  r  public.recipes%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('not_a_recipe', 'explicit', 'illegal', 'personal_data', 'copyright', 'other') THEN
    RAISE EXCEPTION 'invalid_reason' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO r FROM public.recipes WHERE id = p_recipe FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF r.status <> 'ready' OR r.is_copy THEN RAISE EXCEPTION 'not_reportable' USING ERRCODE = '22023'; END IF;
  IF r.uploaded_by = me THEN RAISE EXCEPTION 'own_recipe' USING ERRCODE = '22023'; END IF;

  IF private.reports_today(me) >= 10 THEN
    RAISE EXCEPTION 'daily_limit' USING ERRCODE = '54000';
  END IF;

  BEGIN
    INSERT INTO public.recipe_reports (recipe_id, reporter_id, reason) VALUES (p_recipe, me, p_reason);
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'already_reported' USING ERRCODE = '23505';
  END;

  UPDATE public.recipes SET status = 'held', reported_at = now() WHERE id = p_recipe;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'recipe.report', jsonb_build_object('recipe_id', p_recipe, 'uploaded_by', r.uploaded_by, 'reason', p_reason));
END;
$$;

-- Replaced: review_food_photo() also clears reported_at and marks the photo's reports resolved.
CREATE OR REPLACE FUNCTION public.review_food_photo(p_photo uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me    uuid := auth.uid();
  f     public.food_photos%ROWTYPE;
  note  text := nullif(btrim(coalesce(p_note, '')), '');
  files text[] := '{}';
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = me AND u.is_admin) THEN
    RAISE EXCEPTION 'not_admin' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'remove') THEN
    RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023';
  END IF;
  -- Same plain-text rule as the note on a recipe decision (migration 20261207000001).
  IF note IS NOT NULL AND (char_length(note) > 300 OR note ~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]') THEN
    RAISE EXCEPTION 'invalid_note' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO f FROM public.food_photos WHERE id = p_photo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF f.check_status <> 'held' THEN
    RAISE EXCEPTION 'not_under_review' USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.food_photos SET check_status = 'ok', reported_at = NULL WHERE id = p_photo;
  ELSE
    UPDATE public.food_photos SET check_status = 'removed', reported_at = NULL WHERE id = p_photo;
    files := ARRAY[f.photo_path, f.thumb_path];
  END IF;

  UPDATE public.content_reports SET resolved_at = now() WHERE photo_id = p_photo AND resolved_at IS NULL;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'food_photo.review_' || p_decision,
          jsonb_build_object('photo_id', p_photo, 'owner_id', f.owner_id, 'note', note));
  RETURN files;
END;
$$;

-- Rollback (by hand; first put reported items back: UPDATE public.food_photos SET check_status = 'ok' WHERE reported_at IS NOT NULL;
-- UPDATE public.recipe_comments SET hidden_at = NULL):
-- DROP FUNCTION public.review_comment_report(uuid, text, text);
-- DROP POLICY "signed-in users read comments on recipes they may see, except hidden ones" ON public.recipe_comments;
-- CREATE POLICY "signed-in users read comments on recipes they may see" ON public.recipe_comments FOR SELECT TO authenticated
--   USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_comments.recipe_id));
-- DROP FUNCTION public.report_recipe_comment(uuid, text);
-- DROP FUNCTION public.report_food_photo(uuid, text);
-- DROP TRIGGER content_report_added ON public.content_reports;
-- DROP TRIGGER content_report_check ON public.content_reports;
-- DROP FUNCTION private.content_report_added();
-- DROP FUNCTION private.content_report_check();
-- DROP TABLE public.content_reports;
-- ALTER TABLE public.recipe_comments DROP COLUMN hidden_at;
-- ALTER TABLE public.food_photos DROP COLUMN reported_at;
-- Then re-create report_recipe() with the old limit (migration 20261209000005), review_food_photo() as in 20261209000004,
-- and DROP FUNCTION private.reports_today(uuid).
