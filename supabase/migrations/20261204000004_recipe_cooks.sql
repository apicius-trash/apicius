-- Cooked counts and ratings, step 1 (ADR 0014): possible cooks noticed on the recipe page.
--
-- public.recipe_cooks  one row per possible cook: who, their household, which recipe, when, how it
--   was detected (wake_lock / long_view) and the numbers behind it for tuning (minutes visible,
--   minutes with the screen kept on, interaction windows, in this week's list, phone/computer).
--   No viewing history. status: possible → yes / no / expired (step 2 adds answering, rating).
--   A person reads only their own rows; rows are added only by record_possible_cook().
--   Deleted with the person or the recipe; the household reference goes if the household does.
-- record_possible_cook(...)  adds one, unless that person already has a possible or confirmed
--   cook of the recipe in the last 12 hours (then returns null). Errors: not_signed_in,
--   not_ready, invalid_cook.

CREATE TABLE public.recipe_cooks (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id        uuid        REFERENCES public.households(id) ON DELETE SET NULL,
  recipe_id           uuid        NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  detected_at         timestamptz NOT NULL DEFAULT now(),
  method              text        NOT NULL CHECK (method IN ('wake_lock', 'long_view')),
  visible_minutes     numeric(5,1) NOT NULL CHECK (visible_minutes BETWEEN 0 AND 600),
  wake_lock_minutes   numeric(5,1) NOT NULL CHECK (wake_lock_minutes BETWEEN 0 AND 600),
  interaction_windows smallint    NOT NULL CHECK (interaction_windows BETWEEN 0 AND 100),
  in_this_week        boolean     NOT NULL DEFAULT false,
  device              text        NOT NULL CHECK (device IN ('phone', 'computer')),
  status              text        NOT NULL DEFAULT 'possible' CHECK (status IN ('possible', 'yes', 'no', 'expired')),
  shown_count         smallint    NOT NULL DEFAULT 0 CHECK (shown_count >= 0),
  answered_at         timestamptz,
  rating              smallint    CHECK (rating BETWEEN 1 AND 5)
);
CREATE INDEX recipe_cooks_user_recipe_idx ON public.recipe_cooks (user_id, recipe_id, detected_at DESC);
CREATE INDEX recipe_cooks_recipe_idx ON public.recipe_cooks (recipe_id) WHERE status <> 'no';

ALTER TABLE public.recipe_cooks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recipe_cooks FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.recipe_cooks FROM authenticated;

CREATE POLICY "people read their own cooks"
  ON public.recipe_cooks FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.record_possible_cook(
  p_recipe uuid, p_method text, p_visible_minutes numeric, p_wake_lock_minutes numeric,
  p_interaction_windows integer, p_in_this_week boolean, p_device text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me  uuid := auth.uid();
  cid uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  IF p_method IS NULL OR p_method NOT IN ('wake_lock', 'long_view')
     OR p_device IS NULL OR p_device NOT IN ('phone', 'computer')
     OR p_visible_minutes IS NULL OR p_visible_minutes NOT BETWEEN 0 AND 600
     OR p_wake_lock_minutes IS NULL OR p_wake_lock_minutes NOT BETWEEN 0 AND 600
     OR p_interaction_windows IS NULL OR p_interaction_windows NOT BETWEEN 0 AND 100 THEN
    RAISE EXCEPTION 'invalid_cook';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recipes WHERE id = p_recipe AND status = 'ready') THEN
    RAISE EXCEPTION 'not_ready';
  END IF;
  IF EXISTS (SELECT 1 FROM public.recipe_cooks
             WHERE user_id = me AND recipe_id = p_recipe AND status IN ('possible', 'yes')
               AND detected_at > now() - interval '12 hours') THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.recipe_cooks (user_id, household_id, recipe_id, method, visible_minutes, wake_lock_minutes,
                                   interaction_windows, in_this_week, device)
  VALUES (me, (SELECT household_id FROM public.household_members WHERE user_id = me), p_recipe, p_method,
          round(p_visible_minutes, 1), round(p_wake_lock_minutes, 1), p_interaction_windows,
          coalesce(p_in_this_week, false), p_device)
  RETURNING id INTO cid;
  RETURN cid;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_possible_cook(uuid, text, numeric, numeric, integer, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_possible_cook(uuid, text, numeric, numeric, integer, boolean, text) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261204000004`):
-- DROP FUNCTION public.record_possible_cook(uuid, text, numeric, numeric, integer, boolean, text);
-- DROP TABLE public.recipe_cooks;
