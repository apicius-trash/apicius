-- Lock down what a signed-in user can put in a new recipe row (and a step image row).
--
-- Before this migration, authenticated had Supabase's default table-wide INSERT on
-- public.recipes, and the INSERT policy only checked uploaded_by = auth.uid(). Calling the
-- API directly, anyone signed in could set any column:
--   - created_at in the past, so the 20-per-hour trigger (check_upload_rate_limit) never
--     counted the row: unlimited pending recipes, each one a Gemini call;
--   - status = 'ready' with made-up name / ingredients / nutrition, straight into the shared
--     gallery without parsing or duplicate checks; retry_count, rejection_reason, etc.;
--   - storage_path / cover_path / page_photos pointing at ANOTHER user's files. Every row is
--     readable, and the recipe-pdfs storage DELETE policy trusts the paths on your own rows,
--     so this let one user delete another user's PDFs, covers and cookbook photos.
--     recipe_step_images had the same gap (its INSERT policy checked the recipe, not the path).
--
-- Now:
--   - INSERT on public.recipes is granted only on the columns the app sends (PDFUploader,
--     useUploadQueue, CookbookPhotosForm, useFoodPhotos). Everything else takes its default;
--     parsed fields are written only by Edge Functions (service role, unaffected).
--   - The INSERT policy also requires status = 'pending' and every path to sit in the
--     caller's own folder (recipes/, covers/, pages/<uid>/...).
--   - recipe_step_images rows from the browser must point into steps/<uid>/.
--
-- Note for later migrations: a new recipes column the browser must set on insert has to be
-- added to the GRANT INSERT list below (and, if it holds a storage path, to the policy).

-- 1. Column privileges
REVOKE INSERT ON public.recipes FROM anon, authenticated;
GRANT INSERT (id, uploaded_by, filename, storage_path, cover_path, content_hash, source_url, page_photos, status)
  ON public.recipes TO authenticated;

-- 2. Recipe INSERT policy: own row, pending, own paths only
DROP POLICY "authenticated users can insert recipes" ON public.recipes;

CREATE POLICY "authenticated users can insert recipes"
  ON public.recipes FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND status = 'pending'
    AND (storage_path IS NULL OR storage_path LIKE 'recipes/' || (SELECT auth.uid())::text || '/%')
    AND (cover_path   IS NULL OR cover_path   LIKE 'covers/'  || (SELECT auth.uid())::text || '/%')
    AND NOT EXISTS (
      SELECT 1 FROM unnest(page_photos) AS p(path)
      WHERE p.path NOT LIKE 'pages/' || (SELECT auth.uid())::text || '/%'
    )
  );

-- 3. Step image INSERT policy: own recipe and own steps/ folder
DROP POLICY "uploaders can insert step images for their own recipes" ON public.recipe_step_images;

CREATE POLICY "uploaders can insert step images for their own recipes"
  ON public.recipe_step_images FOR INSERT
  TO authenticated
  WITH CHECK (
    storage_path LIKE 'steps/' || (SELECT auth.uid())::text || '/%'
    AND EXISTS (
      SELECT 1 FROM public.recipes
      WHERE recipes.id = recipe_step_images.recipe_id
      AND recipes.uploaded_by = (SELECT auth.uid())
    )
  );

-- Rollback (run manually, then `supabase migration repair --status reverted 20261206000001`):
-- REVOKE INSERT ON public.recipes FROM authenticated;
-- GRANT INSERT ON public.recipes TO authenticated;
-- DROP POLICY "authenticated users can insert recipes" ON public.recipes;
-- CREATE POLICY "authenticated users can insert recipes" ON public.recipes FOR INSERT TO authenticated
--   WITH CHECK (auth.uid() = uploaded_by);
-- DROP POLICY "uploaders can insert step images for their own recipes" ON public.recipe_step_images;
-- CREATE POLICY "uploaders can insert step images for their own recipes" ON public.recipe_step_images FOR INSERT TO authenticated
--   WITH CHECK (EXISTS (SELECT 1 FROM public.recipes WHERE recipes.id = recipe_step_images.recipe_id AND recipes.uploaded_by = auth.uid()));
