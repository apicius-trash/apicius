-- Food map: how many people viewed a food photo (docs/adr/0012, 9 Dec 2026 amendment).
--
-- public.food_photo_views  one row per person per photo: who opened it (photo_id, viewer_id).
--   Nobody can read this table: there is no SELECT policy and no SELECT grant, so the owner sees
--   only the number, never the names. The owner's own views are not recorded, and only people
--   who may see the photo can add a row (the subquery runs under food_photos' own RLS).
-- public.food_photos.view_count  the number of rows above, kept by a trigger. Read like the
--   rest of the photo row: by whoever may see the photo.
-- public.record_food_photo_view(photo)  what the app calls when someone opens a photo. A second
--   open by the same person changes nothing.
-- Erasure: deleting the photo or the viewer's account deletes the rows (CASCADE); the count on
--   a photo stays as it was when a viewer's account goes.

ALTER TABLE public.food_photos ADD COLUMN view_count integer NOT NULL DEFAULT 0;

CREATE TABLE public.food_photo_views (
  photo_id  uuid        NOT NULL REFERENCES public.food_photos(id) ON DELETE CASCADE,
  viewer_id uuid        NOT NULL REFERENCES auth.users(id)         ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (photo_id, viewer_id)
);
CREATE INDEX food_photo_views_viewer_idx ON public.food_photo_views (viewer_id);

ALTER TABLE public.food_photo_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.food_photo_views FROM anon, authenticated;
GRANT INSERT ON public.food_photo_views TO authenticated;

-- Insert only: my own view of someone else's photo that I may see. No SELECT, UPDATE or DELETE.
CREATE POLICY "people who may see a photo can record their view of it"
  ON public.food_photo_views FOR INSERT TO authenticated
  WITH CHECK (
    viewer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.food_photos f WHERE f.id = photo_id AND f.owner_id <> (SELECT auth.uid()))
  );

-- Keeps food_photos.view_count in step (the viewer cannot update the photo row themselves).
CREATE FUNCTION private.food_photo_view_counted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.food_photos SET view_count = view_count + 1 WHERE id = NEW.photo_id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.food_photo_view_counted() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER food_photo_view_counted
  AFTER INSERT ON public.food_photo_views
  FOR EACH ROW EXECUTE FUNCTION private.food_photo_view_counted();

-- Runs as the caller, so the policy above decides. ON CONFLICT without a target needs no read
-- access to the table.
CREATE FUNCTION public.record_food_photo_view(p_photo uuid)
RETURNS void LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.food_photo_views (photo_id, viewer_id)
  VALUES (p_photo, (SELECT auth.uid()))
  ON CONFLICT DO NOTHING
$$;
REVOKE EXECUTE ON FUNCTION public.record_food_photo_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_food_photo_view(uuid) TO authenticated;

-- Rollback (by hand):
-- DROP FUNCTION public.record_food_photo_view(uuid);
-- DROP TABLE public.food_photo_views;
-- DROP FUNCTION private.food_photo_view_counted();
-- ALTER TABLE public.food_photos DROP COLUMN view_count;
