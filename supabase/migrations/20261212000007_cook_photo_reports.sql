-- "I cooked this" (docs/adr/0022), step (d): reports and admin review for cook photos. The check itself is
-- the check-cook-photo Edge Function (it sets pending → ok / held with the service role).
--
-- content_reports.cook_photo_id  a report of a cook photo; each report now names exactly one of a food photo,
--   a comment or a cook photo. The existing triggers apply: one report per person and item, ten a day in
--   total (private.reports_today counts every kind), and one report holds the photo until an admin decides
--   (check_status 'held', reported_at set; audit action cook_photo.report).
-- report_cook_photo(photo, reason)  invoker function like report_food_photo(): the insert policy checks the
--   caller may see the photo (RLS on recipe_cook_photos decides) and that it is checked, someone else's.
-- review_cook_photo(photo, 'approve' | 'remove', note)  admins only, like review_food_photo(): approve shows
--   it again, remove sets 'removed' and returns the two file paths for the app to delete. Resolves the
--   reports. Audit actions cook_photo.review_approve / cook_photo.review_remove.
-- private.cook_photo_file_removed + a storage policy: admins can delete the files of a removed photo, and
--   only those.

ALTER TABLE public.content_reports
  ADD COLUMN cook_photo_id uuid REFERENCES public.recipe_cook_photos(id) ON DELETE CASCADE;

-- The old rule was "photo or comment"; now exactly one of three. (The check has no name of ours, so find it.)
DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c FROM pg_constraint
  WHERE conrelid = 'public.content_reports'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%photo_id IS NULL%' AND pg_get_constraintdef(oid) LIKE '%comment_id IS NULL%';
  IF c IS NOT NULL THEN EXECUTE format('ALTER TABLE public.content_reports DROP CONSTRAINT %I', c); END IF;
END $$;
ALTER TABLE public.content_reports
  ADD CONSTRAINT content_reports_one_target CHECK (num_nonnulls(photo_id, comment_id, cook_photo_id) = 1);
CREATE UNIQUE INDEX content_reports_cook_photo_once ON public.content_reports (cook_photo_id, reporter_id) WHERE cook_photo_id IS NOT NULL;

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
    )
  );

CREATE OR REPLACE FUNCTION private.content_report_check()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.content_reports c
             WHERE c.reporter_id = NEW.reporter_id
               AND ((NEW.photo_id IS NOT NULL AND c.photo_id = NEW.photo_id)
                    OR (NEW.comment_id IS NOT NULL AND c.comment_id = NEW.comment_id)
                    OR (NEW.cook_photo_id IS NOT NULL AND c.cook_photo_id = NEW.cook_photo_id))) THEN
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
  ELSE
    UPDATE public.recipe_comments SET hidden_at = now() WHERE id = NEW.comment_id AND hidden_at IS NULL;
    INSERT INTO private.audit_events (actor_id, action, detail)
    VALUES (NEW.reporter_id, 'comment.report', jsonb_build_object('comment_id', NEW.comment_id, 'reason', NEW.reason));
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.report_cook_photo(p_photo uuid, p_reason text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.content_reports (cook_photo_id, reporter_id, reason) VALUES (p_photo, auth.uid(), p_reason)
$$;
REVOKE EXECUTE ON FUNCTION public.report_cook_photo(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_cook_photo(uuid, text) TO authenticated;

-- True when a file belongs to a cook photo an admin removed (a function, because admins cannot read
-- removed rows through the table policy).
CREATE FUNCTION private.cook_photo_file_removed(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.recipe_cook_photos p
                 WHERE p.check_status = 'removed' AND (p.photo_path = p_name OR p.thumb_path = p_name))
$$;
REVOKE EXECUTE ON FUNCTION private.cook_photo_file_removed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.cook_photo_file_removed(text) TO authenticated;

CREATE POLICY "cook-photos: admins delete files of removed photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'cook-photos'
    AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    AND private.cook_photo_file_removed(name)
  );

CREATE FUNCTION public.review_cook_photo(p_photo uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me    uuid := auth.uid();
  f     public.recipe_cook_photos%ROWTYPE;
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

  SELECT * INTO f FROM public.recipe_cook_photos WHERE id = p_photo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF f.check_status <> 'held' THEN
    RAISE EXCEPTION 'not_under_review' USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.recipe_cook_photos SET check_status = 'ok', reported_at = NULL WHERE id = p_photo;
  ELSE
    UPDATE public.recipe_cook_photos SET check_status = 'removed', reported_at = NULL WHERE id = p_photo;
    files := ARRAY[f.photo_path, f.thumb_path];
  END IF;

  UPDATE public.content_reports SET resolved_at = now() WHERE cook_photo_id = p_photo AND resolved_at IS NULL;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'cook_photo.review_' || p_decision,
          jsonb_build_object('photo_id', p_photo, 'owner_id', f.owner_id, 'note', note));
  RETURN files;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.review_cook_photo(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_cook_photo(uuid, text, text) TO authenticated;

-- Rollback (by hand; first put reported photos back: UPDATE public.recipe_cook_photos SET check_status = 'ok' WHERE reported_at IS NOT NULL AND check_status = 'held'):
-- DROP FUNCTION public.review_cook_photo(uuid, text, text);
-- DROP POLICY "cook-photos: admins delete files of removed photos" ON storage.objects;
-- DROP FUNCTION private.cook_photo_file_removed(text);
-- DROP FUNCTION public.report_cook_photo(uuid, text);
-- DELETE FROM public.content_reports WHERE cook_photo_id IS NOT NULL;
-- Then restore content_report_added() and content_report_check() without the cook photo branch (migration 20261209000006),
-- recreate the insert policy without its third clause, then:
-- DROP INDEX public.content_reports_cook_photo_once;
-- ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_one_target;
-- ALTER TABLE public.content_reports ADD CHECK ((photo_id IS NULL) <> (comment_id IS NULL));
-- ALTER TABLE public.content_reports DROP COLUMN cook_photo_id;
