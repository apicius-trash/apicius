-- Original PDFs are opened only by their uploader and admins (docs/adr/0017, decision on open
-- question 2, 9 Dec 2026; step (d)). Everyone else sees the extracted recipe, its cover and its
-- step photos, which live under covers/ and steps/ and stay readable as before. A PDF is a
-- program-like file and can carry personal data printed on it, so it is not handed to other users.
--
-- The original PDFs are the files under recipes/<uploader id>/. Files under review stay readable
-- by admins only, as before (migration 20261207000001). Edge Functions read with the service role
-- and are not affected, so Reparse still works.

DROP POLICY "recipe-pdfs: signed-in users read files not under review" ON storage.objects;
CREATE POLICY "recipe-pdfs: read files not under review; original PDFs only their uploader and admins"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'recipe-pdfs'
    AND (
      EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
      OR (
        NOT private.recipe_file_under_review(name)
        AND (
          (storage.foldername(name))[1] IS DISTINCT FROM 'recipes'
          OR (storage.foldername(name))[2] = (SELECT auth.uid())::text
        )
      )
    )
  );

-- Rollback (by hand):
-- DROP POLICY "recipe-pdfs: read files not under review; original PDFs only their uploader and admins" ON storage.objects;
-- CREATE POLICY "recipe-pdfs: signed-in users read files not under review" ON storage.objects FOR SELECT TO authenticated
--   USING (bucket_id = 'recipe-pdfs' AND (NOT private.recipe_file_under_review(name)
--     OR EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)));
