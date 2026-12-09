-- Admin review of held food photos (docs/adr/0017, step (e) part 2, 9 Dec 2026). A photo Gemini
-- flagged is 'held' (migration 20261209000003): kept as it is, readable by its owner and admins only.
-- An admin now decides: approve (it becomes 'ok' and shows to the people it is shared with) or
-- remove ('removed': the files are deleted at once; the row stays, readable by its owner only, so
-- the uploader sees "Removed" and can delete the tile). Every decision goes in the audit log.
-- No separate hold: a held photo is never cleaned up automatically, so it stays until decided.

ALTER TABLE public.food_photos DROP CONSTRAINT food_photos_check_status_check;
ALTER TABLE public.food_photos
  ADD CONSTRAINT food_photos_check_status_check CHECK (check_status IN ('pending', 'ok', 'held', 'removed'));

-- True when a file belongs to a photo an admin removed (a function, because admins cannot read
-- removed rows through the table policy).
CREATE FUNCTION private.food_photo_file_removed(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.food_photos p
                 WHERE p.check_status = 'removed' AND (p.photo_path = p_name OR p.thumb_path = p_name))
$$;
REVOKE EXECUTE ON FUNCTION private.food_photo_file_removed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.food_photo_file_removed(text) TO authenticated;

-- Admins may delete the files of a removed photo, and only those.
CREATE POLICY "food-photos: admins delete files of removed photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'food-photos'
    AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = (SELECT auth.uid()) AND u.is_admin)
    AND private.food_photo_file_removed(name)
  );

CREATE FUNCTION public.review_food_photo(p_photo uuid, p_decision text, p_note text DEFAULT NULL)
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
    UPDATE public.food_photos SET check_status = 'ok' WHERE id = p_photo;
  ELSE
    UPDATE public.food_photos SET check_status = 'removed' WHERE id = p_photo;
    files := ARRAY[f.photo_path, f.thumb_path];
  END IF;

  INSERT INTO private.audit_events (actor_id, action, detail)
  VALUES (me, 'food_photo.review_' || p_decision,
          jsonb_build_object('photo_id', p_photo, 'owner_id', f.owner_id, 'note', note));
  RETURN files;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.review_food_photo(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_food_photo(uuid, text, text) TO authenticated;

-- Rollback (by hand):
-- DROP FUNCTION public.review_food_photo(uuid, text, text);
-- DROP POLICY "food-photos: admins delete files of removed photos" ON storage.objects;
-- DROP FUNCTION private.food_photo_file_removed(text);
-- UPDATE public.food_photos SET check_status = 'held' WHERE check_status = 'removed';
-- ALTER TABLE public.food_photos DROP CONSTRAINT food_photos_check_status_check;
-- ALTER TABLE public.food_photos ADD CONSTRAINT food_photos_check_status_check CHECK (check_status IN ('pending', 'ok', 'held'));
