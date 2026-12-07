-- Moderating uploads, ADR 0017: checks at upload and admin review.
--
-- public.recipes.status gains two values:
--   flagged  parse-recipe found unacceptable content (Gemini's safety block or content_ok: false);
--            waits for an admin. Nothing is extracted or stored from it.
--   held     an admin put a flagged upload on hold (for example while it is reported to the
--            authorities). Its files are kept and the 48-hour cleanup skips it.
--   Not a recipe ends as 'rejected' with rejection_reason 'not_a_recipe'; an admin's removal as
--   'rejected' with 'unsafe_content' (files deleted at once, the row by the 48-hour cleanup).
-- public.recipes.checks_waived
--   Set by an admin's approval (review_recipe): parse-recipe reads the upload again with the content
--   checks and Gemini's optional safety filters off.
-- review_recipe(recipe, decision, note)  admins only; returns the files the app should delete.
--   approve  flagged or held → pending with checks_waived (parse-recipe reads it again)
--   remove   flagged or held → rejected / unsafe_content; returns its files. The app deletes them
--            at once; the 48-hour cleanup deletes any left over, and the row.
--   hold     flagged → held
--   Every decision is recorded in private.audit_events (recipe.review_approve / _remove / _hold,
--   with the recipe, its uploader and the note). The note is optional plain text, ≤ 300 characters.
--   Errors: not_admin, invalid_decision, invalid_note, not_found, not_under_review.
--
-- Who reads what:
--   recipes        ready recipes, plus your own at any status, plus every recipe for admins; copies
--                  as before (ADR 0015). Until now every signed-in user could read every row, so
--                  rejected and failed uploads were hidden by the app only. Ingredients, step
--                  images, swaps and comments follow their recipe, so they are hidden with it.
--   recipe-pdfs    every file, except those of a flagged or held recipe: admins only.
-- Deleting: the uploader can no longer delete a flagged or held recipe, or its files, so nothing
--   can disappear before an admin has looked at it. Admins still can (their policies are unchanged).

ALTER TABLE public.recipes
  DROP CONSTRAINT recipes_status_check,
  ADD CONSTRAINT recipes_status_check
    CHECK (status IN ('pending', 'processing', 'ready', 'rejected', 'failed', 'flagged', 'held')),
  ADD COLUMN checks_waived boolean NOT NULL DEFAULT false;

-- Few rows are ever under review: the storage check below scans only these.
CREATE INDEX recipes_under_review_idx ON public.recipes (id) WHERE status IN ('flagged', 'held');

DROP POLICY "signed-in users read recipes, and copies they may see" ON public.recipes;
CREATE POLICY "signed-in users read ready recipes, their own, and copies they may see"
  ON public.recipes FOR SELECT TO authenticated
  USING (
    (status = 'ready'
     OR uploaded_by = (SELECT auth.uid())
     OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin))
    AND (NOT is_copy OR private.can_read_copy(id, uploaded_by))
  );

DROP POLICY "uploaders can delete their own recipes" ON public.recipes;
CREATE POLICY "uploaders can delete their own recipes, unless under review"
  ON public.recipes FOR DELETE TO authenticated
  USING (auth.uid() = uploaded_by AND status NOT IN ('flagged', 'held'));

-- Whether a file in recipe-pdfs belongs to a recipe under review (flagged or held).
CREATE FUNCTION private.recipe_file_under_review(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.recipes r
    WHERE r.status IN ('flagged', 'held')
      AND (r.storage_path = p_name OR r.cover_path = p_name
           OR p_name = ANY (r.page_photos) OR p_name = ANY (r.page_images))
  ) OR EXISTS (
    SELECT 1 FROM public.recipe_step_images s
    JOIN public.recipes r ON r.id = s.recipe_id
    WHERE s.storage_path = p_name AND r.status IN ('flagged', 'held')
  )
$$;
REVOKE EXECUTE ON FUNCTION private.recipe_file_under_review(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.recipe_file_under_review(text) TO authenticated;

DROP POLICY "recipe-pdfs: authenticated users can read" ON storage.objects;
CREATE POLICY "recipe-pdfs: signed-in users read files not under review"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'recipe-pdfs'
    AND (
      NOT private.recipe_file_under_review(name)
      OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    )
  );

DROP POLICY "recipe-pdfs: uploaders can delete their own files" ON storage.objects;
CREATE POLICY "recipe-pdfs: uploaders can delete their own files"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'recipe-pdfs'
    AND (
      EXISTS (
        SELECT 1 FROM public.recipes
        WHERE (recipes.storage_path = storage.objects.name
               OR recipes.cover_path = storage.objects.name
               OR storage.objects.name = ANY (recipes.page_images)
               OR storage.objects.name = ANY (recipes.page_photos))
        AND recipes.uploaded_by = auth.uid()
        AND recipes.status NOT IN ('flagged', 'held')
      )
      OR EXISTS (
        SELECT 1 FROM public.recipe_step_images
        JOIN public.recipes ON recipes.id = recipe_step_images.recipe_id
        WHERE recipe_step_images.storage_path = storage.objects.name
        AND recipes.uploaded_by = auth.uid()
        AND recipes.status NOT IN ('flagged', 'held')
      )
    )
  );

CREATE FUNCTION public.review_recipe(p_recipe uuid, p_decision text, p_note text DEFAULT NULL)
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
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'remove', 'hold') THEN
    RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023';
  END IF;
  -- Same plain-text rule as typed recipe text (migration 20261206000006).
  IF note IS NOT NULL AND (char_length(note) > 300 OR note ~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]') THEN
    RAISE EXCEPTION 'invalid_note' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO r FROM public.recipes WHERE id = p_recipe FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF r.status NOT IN ('flagged', 'held') OR (p_decision = 'hold' AND r.status = 'held') THEN
    RAISE EXCEPTION 'not_under_review' USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.recipes
    SET status = 'pending', checks_waived = true, rejection_reason = NULL,
        processing_started_at = NULL, processing_completed_at = NULL
    WHERE id = p_recipe;
  ELSIF p_decision = 'remove' THEN
    files := array_remove(ARRAY[r.storage_path, r.cover_path], NULL)
             || coalesce(r.page_photos, '{}') || coalesce(r.page_images, '{}')
             || coalesce((SELECT array_agg(s.storage_path) FROM public.recipe_step_images s WHERE s.recipe_id = p_recipe), '{}');
    UPDATE public.recipes
    SET status = 'rejected', rejection_reason = 'unsafe_content', processing_completed_at = now()
    WHERE id = p_recipe;
  ELSE
    UPDATE public.recipes SET status = 'held' WHERE id = p_recipe;
  END IF;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'recipe.review_' || p_decision,
          jsonb_build_object('recipe_id', p_recipe, 'uploaded_by', r.uploaded_by, 'was', r.status, 'note', note));
  RETURN files;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.review_recipe(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_recipe(uuid, text, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261207000001`).
-- First move any flagged or held recipe to another status (or delete it), then:
-- DROP FUNCTION public.review_recipe(uuid, text, text);
-- DROP POLICY "recipe-pdfs: uploaders can delete their own files" ON storage.objects;
-- CREATE POLICY "recipe-pdfs: uploaders can delete their own files" ON storage.objects FOR DELETE TO authenticated
--   USING (bucket_id = 'recipe-pdfs' AND (
--     EXISTS (SELECT 1 FROM public.recipes WHERE (recipes.storage_path = storage.objects.name OR recipes.cover_path = storage.objects.name
--             OR storage.objects.name = ANY (recipes.page_images) OR storage.objects.name = ANY (recipes.page_photos))
--             AND recipes.uploaded_by = auth.uid())
--     OR EXISTS (SELECT 1 FROM public.recipe_step_images JOIN public.recipes ON recipes.id = recipe_step_images.recipe_id
--                WHERE recipe_step_images.storage_path = storage.objects.name AND recipes.uploaded_by = auth.uid())));
-- DROP POLICY "recipe-pdfs: signed-in users read files not under review" ON storage.objects;
-- CREATE POLICY "recipe-pdfs: authenticated users can read" ON storage.objects FOR SELECT TO authenticated
--   USING (bucket_id = 'recipe-pdfs');
-- DROP FUNCTION private.recipe_file_under_review(text);
-- DROP POLICY "uploaders can delete their own recipes, unless under review" ON public.recipes;
-- CREATE POLICY "uploaders can delete their own recipes" ON public.recipes FOR DELETE TO authenticated
--   USING (auth.uid() = uploaded_by);
-- DROP POLICY "signed-in users read ready recipes, their own, and copies they may see" ON public.recipes;
-- CREATE POLICY "signed-in users read recipes, and copies they may see" ON public.recipes FOR SELECT TO authenticated
--   USING (NOT is_copy OR private.can_read_copy(id, uploaded_by));
-- DROP INDEX public.recipes_under_review_idx;
-- ALTER TABLE public.recipes DROP COLUMN checks_waived, DROP CONSTRAINT recipes_status_check,
--   ADD CONSTRAINT recipes_status_check CHECK (status IN ('pending', 'processing', 'ready', 'rejected', 'failed'));
