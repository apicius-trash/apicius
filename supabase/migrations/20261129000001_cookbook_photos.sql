-- Cookbook photos, phase C1 (docs/adr/0013): a recipe can come from up to 4 photos of
-- cookbook pages instead of a PDF or a link.
--
-- public.recipes.page_photos   storage paths (recipe-pdfs bucket) of the page photos, in
--                              reading order: pages/<uploader id>/<recipe id>/<n>.jpg. Set by
--                              the uploader when adding the recipe; read with the recipe
--                              (existing SELECT policies: every signed-in user, like PDFs).
-- public.recipes.cookbook_title / cookbook_page
--                              the book and page, read by parse-recipe from the photos when
--                              printed there; shown as "From: <title>, p. <page>".
--
-- Sources: a recipe still needs a PDF or a link or photos; one with photos has neither a
-- PDF nor a link. Photos must be in the uploader's own pages/ folder.
--
-- Storage: uploads allowed in pages/<your id>/; the uploader's delete policy also covers the
-- page photos, so deleting the recipe in the app removes them (admins keep their own policy).

-- True when every path in the array starts with the prefix (an empty array is fine).
CREATE FUNCTION private.paths_start_with(paths text[], prefix text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(bool_and(left(p, length(prefix)) = prefix AND position('..' in p) = 0), true) FROM unnest(paths) AS p;
$$;

ALTER TABLE public.recipes
  ADD COLUMN page_photos text[] NOT NULL DEFAULT '{}'
    CONSTRAINT recipes_page_photos_max CHECK (cardinality(page_photos) <= 4),
  ADD COLUMN cookbook_title text CONSTRAINT recipes_cookbook_title_len CHECK (char_length(cookbook_title) BETWEEN 1 AND 120),
  ADD COLUMN cookbook_page text CONSTRAINT recipes_cookbook_page_len CHECK (char_length(cookbook_page) BETWEEN 1 AND 10),
  ADD CONSTRAINT recipes_page_photos_own_folder
    CHECK (uploaded_by IS NULL OR private.paths_start_with(page_photos, 'pages/' || uploaded_by::text || '/'));

ALTER TABLE public.recipes DROP CONSTRAINT recipes_pdf_or_link;
ALTER TABLE public.recipes ADD CONSTRAINT recipes_has_source
  CHECK (storage_path IS NOT NULL OR source_url IS NOT NULL OR cardinality(page_photos) > 0);
ALTER TABLE public.recipes ADD CONSTRAINT recipes_photos_only_source
  CHECK (cardinality(page_photos) = 0 OR (storage_path IS NULL AND source_url IS NULL));

-- Storage: upload page photos to your own pages/ folder.
DROP POLICY IF EXISTS "recipe-pdfs: authenticated users can upload to own path" ON storage.objects;
CREATE POLICY "recipe-pdfs: authenticated users can upload to own path"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'recipe-pdfs'
    AND (
      name LIKE ('recipes/' || auth.uid()::text || '/%')
      OR name LIKE ('covers/' || auth.uid()::text || '/%')
      OR name LIKE ('steps/' || auth.uid()::text || '/%')
      OR name LIKE ('pages/' || auth.uid()::text || '/%')
    )
  );

-- Storage: the uploader can delete a recipe's page photos (as its PDF, cover, step and page images).
DROP POLICY IF EXISTS "recipe-pdfs: uploaders can delete their own files" ON storage.objects;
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
      )
      OR EXISTS (
        SELECT 1 FROM public.recipe_step_images
        JOIN public.recipes ON recipes.id = recipe_step_images.recipe_id
        WHERE recipe_step_images.storage_path = storage.objects.name
        AND recipes.uploaded_by = auth.uid()
      )
    )
  );

-- Rollback (run manually, then `supabase migration repair --status reverted 20261129000001`).
-- Delete cookbook-photo recipes and their files first (they would break recipes_pdf_or_link), then:
-- DROP POLICY "recipe-pdfs: uploaders can delete their own files" ON storage.objects;
-- CREATE POLICY "recipe-pdfs: uploaders can delete their own files" ON storage.objects FOR DELETE TO authenticated
--   USING (bucket_id = 'recipe-pdfs' AND (
--     EXISTS (SELECT 1 FROM public.recipes WHERE (recipes.storage_path = storage.objects.name OR recipes.cover_path = storage.objects.name
--             OR storage.objects.name = ANY (recipes.page_images)) AND recipes.uploaded_by = auth.uid())
--     OR EXISTS (SELECT 1 FROM public.recipe_step_images JOIN public.recipes ON recipes.id = recipe_step_images.recipe_id
--                WHERE recipe_step_images.storage_path = storage.objects.name AND recipes.uploaded_by = auth.uid())));
-- DROP POLICY "recipe-pdfs: authenticated users can upload to own path" ON storage.objects;
-- CREATE POLICY "recipe-pdfs: authenticated users can upload to own path" ON storage.objects FOR INSERT TO authenticated
--   WITH CHECK (bucket_id = 'recipe-pdfs' AND (name LIKE ('recipes/' || auth.uid()::text || '/%')
--     OR name LIKE ('covers/' || auth.uid()::text || '/%') OR name LIKE ('steps/' || auth.uid()::text || '/%')));
-- ALTER TABLE public.recipes DROP CONSTRAINT recipes_photos_only_source, DROP CONSTRAINT recipes_has_source;
-- ALTER TABLE public.recipes ADD CONSTRAINT recipes_pdf_or_link CHECK (storage_path IS NOT NULL OR source_url IS NOT NULL);
-- ALTER TABLE public.recipes DROP CONSTRAINT recipes_page_photos_own_folder,
--   DROP COLUMN cookbook_page, DROP COLUMN cookbook_title, DROP COLUMN page_photos;
-- DROP FUNCTION private.paths_start_with(text[], text);
