-- Reporting a recipe (docs/adr/0017 rule 6 and 7, step (f) part 1, 9 Dec 2026).
--
-- Any signed-in user can report someone else's ready recipe with a reason. One report hides it
-- at once (decided 7 Dec): it moves to 'held' (migration 20261207000001), so everything that
-- already hides a held recipe applies: its row, files, ingredients, step photos and comments are
-- readable by its uploader and admins only, the uploader sees "Under review" and cannot delete it,
-- and the 48-hour cleanup skips it. recipes.reported_at tells a recipe held by a report from one an
-- admin put on hold, because the admin's choices differ: keep (back to ready) or remove.
--
-- public.recipe_reports   one row per reporter and recipe (a second report is refused), with a
--                         reason. Only admins can read it; nobody can write it directly: reports
--                         are made through report_recipe(), which also holds the recipe.
-- report_recipe(recipe, reason)   at most 10 reports per person per 24 hours.
--                         Errors: not_signed_in, invalid_reason, not_found, not_reportable (not
--                         ready, or a copy), own_recipe, daily_limit, already_reported.
-- review_report(recipe, decision, note)   admins only; returns the files the app should delete.
--                         keep    held by a report → ready; the reports are marked resolved
--                         remove  held by a report → rejected / unsafe_content, files returned
--                         Every report and decision is recorded in private.audit_events
--                         (recipe.report, recipe.report_keep, recipe.report_remove).
--                         Errors: not_admin, invalid_decision, invalid_note, not_found, not_reported.

ALTER TABLE public.recipes ADD COLUMN reported_at timestamptz;

CREATE TABLE public.recipe_reports (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id   uuid        NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  reporter_id uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason      text        NOT NULL CHECK (reason IN ('not_a_recipe', 'explicit', 'illegal', 'personal_data', 'copyright', 'other')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE (recipe_id, reporter_id)
);
CREATE INDEX recipe_reports_reporter_idx ON public.recipe_reports (reporter_id, created_at);

ALTER TABLE public.recipe_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recipe_reports FROM anon, authenticated;
GRANT SELECT ON public.recipe_reports TO authenticated;

CREATE POLICY "admins can read recipe reports"
  ON public.recipe_reports FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin));

CREATE FUNCTION public.report_recipe(p_recipe uuid, p_reason text)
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

  IF (SELECT count(*) FROM public.recipe_reports WHERE reporter_id = me AND created_at > now() - interval '24 hours') >= 10 THEN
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
REVOKE EXECUTE ON FUNCTION public.report_recipe(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_recipe(uuid, text) TO authenticated;

CREATE FUNCTION public.review_report(p_recipe uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me    uuid := auth.uid();
  r     public.recipes%ROWTYPE;
  note  text := nullif(btrim(coalesce(p_note, '')), '');
  files text[] := '{}';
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

  SELECT * INTO r FROM public.recipes WHERE id = p_recipe FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF r.status <> 'held' OR r.reported_at IS NULL THEN RAISE EXCEPTION 'not_reported' USING ERRCODE = '22023'; END IF;

  IF p_decision = 'keep' THEN
    UPDATE public.recipes SET status = 'ready', reported_at = NULL WHERE id = p_recipe;
  ELSE
    files := array_remove(ARRAY[r.storage_path, r.cover_path], NULL)
             || coalesce(r.page_photos, '{}') || coalesce(r.page_images, '{}')
             || coalesce((SELECT array_agg(s.storage_path) FROM public.recipe_step_images s WHERE s.recipe_id = p_recipe), '{}');
    UPDATE public.recipes
    SET status = 'rejected', rejection_reason = 'unsafe_content', reported_at = NULL, processing_completed_at = now()
    WHERE id = p_recipe;
  END IF;
  UPDATE public.recipe_reports SET resolved_at = now() WHERE recipe_id = p_recipe AND resolved_at IS NULL;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'recipe.report_' || p_decision,
          jsonb_build_object('recipe_id', p_recipe, 'uploaded_by', r.uploaded_by, 'note', note));
  RETURN files;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.review_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_report(uuid, text, text) TO authenticated;

-- Rollback (by hand; first put any recipe held by a report back: UPDATE public.recipes SET status = 'ready' WHERE reported_at IS NOT NULL):
-- DROP FUNCTION public.review_report(uuid, text, text);
-- DROP FUNCTION public.report_recipe(uuid, text);
-- DROP TABLE public.recipe_reports;
-- ALTER TABLE public.recipes DROP COLUMN reported_at;
