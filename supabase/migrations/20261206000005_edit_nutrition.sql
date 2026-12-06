-- Recipe editing, step (d) of ADR 0015: nutrition re-estimated after the ingredients change.
--
-- private.nutrition_estimate_usage  one row per re-estimate (who, when), to cap Gemini calls
-- public.take_nutrition_estimate(user, recipe)  for the estimate-nutrition Edge Function only
--   (service role): true when this person may re-estimate this recipe now — it is ready, they
--   own it (their own recipe or their own copy), they edited it themselves in the last 15
--   minutes, and they have used fewer than 30 re-estimates in the last 24 hours. A true answer
--   counts one use. Rows older than 2 days are cleared on the way.

CREATE TABLE private.nutrition_estimate_usage (
  user_id uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX nutrition_estimate_usage_user_at_idx ON private.nutrition_estimate_usage (user_id, at);
ALTER TABLE private.nutrition_estimate_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.nutrition_estimate_usage FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.take_nutrition_estimate(p_user uuid, p_recipe uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.recipes
    WHERE id = p_recipe AND status = 'ready' AND uploaded_by = p_user
      AND edited_by = p_user AND edited_at > now() - interval '15 minutes'
  ) THEN
    RETURN false;
  END IF;
  DELETE FROM private.nutrition_estimate_usage WHERE at < now() - interval '2 days';
  IF (SELECT count(*) FROM private.nutrition_estimate_usage
      WHERE user_id = p_user AND at > now() - interval '24 hours') >= 30 THEN
    RETURN false;
  END IF;
  INSERT INTO private.nutrition_estimate_usage (user_id) VALUES (p_user);
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.take_nutrition_estimate(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_nutrition_estimate(uuid, uuid) TO service_role;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261206000005`):
-- DROP FUNCTION public.take_nutrition_estimate(uuid, uuid);
-- DROP TABLE private.nutrition_estimate_usage;
