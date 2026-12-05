-- Albert Heijn self opt-in (3 Dec 2026; ADR 0005 note): the household owner switches AH on
-- and off themselves, instead of an admin. Before this, ah_enabled and send_enabled were
-- admin-only (dashboard / service role).
--
-- public.households
--   ah_switched_on_by / ah_switched_on_at  who switched AH on, and when (they confirmed they
--                                          understand what linking does)
--   first_preview_at                       when a member first opened the weekly preview
--                                          (set by retailer-week); sending can be turned on
--                                          only after that
-- set_ah_enabled(on, confirmed)  owner only. Off also turns sending off. The AH link itself is
--                                kept (the AH card always offers Unlink).
-- set_send_enabled(on)           owner only; on needs AH on and first_preview_at.
-- Admins can still switch both off for a household, and RETAILER_AH_ENABLED stays the
-- server-wide kill switch.

ALTER TABLE public.households
  ADD COLUMN ah_switched_on_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN ah_switched_on_at timestamptz,
  ADD COLUMN first_preview_at  timestamptz;

-- Errors: not_signed_in, not_owner, confirm_needed.
CREATE FUNCTION public.set_ah_enabled(p_on boolean, p_confirmed boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE hid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT household_id INTO hid FROM public.household_members WHERE user_id = auth.uid() AND role = 'owner';
  IF hid IS NULL THEN RAISE EXCEPTION 'not_owner'; END IF;
  IF p_on THEN
    IF p_confirmed IS NOT TRUE THEN RAISE EXCEPTION 'confirm_needed'; END IF;
    UPDATE public.households
    SET ah_enabled = true, ah_switched_on_by = auth.uid(), ah_switched_on_at = now()
    WHERE id = hid AND ah_enabled = false;
  ELSE
    UPDATE public.households SET ah_enabled = false, send_enabled = false WHERE id = hid;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_ah_enabled(boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ah_enabled(boolean, boolean) TO authenticated;

-- Errors: not_signed_in, not_owner, ah_off, preview_first.
CREATE FUNCTION public.set_send_enabled(p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hid uuid;
  h   record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT household_id INTO hid FROM public.household_members WHERE user_id = auth.uid() AND role = 'owner';
  IF hid IS NULL THEN RAISE EXCEPTION 'not_owner'; END IF;
  IF p_on THEN
    SELECT ah_enabled, first_preview_at INTO h FROM public.households WHERE id = hid;
    IF NOT h.ah_enabled THEN RAISE EXCEPTION 'ah_off'; END IF;
    IF h.first_preview_at IS NULL THEN RAISE EXCEPTION 'preview_first'; END IF;
  END IF;
  UPDATE public.households SET send_enabled = p_on WHERE id = hid;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_send_enabled(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_send_enabled(boolean) TO authenticated;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261203000002`):
-- DROP FUNCTION public.set_send_enabled(boolean), public.set_ah_enabled(boolean, boolean);
-- ALTER TABLE public.households DROP COLUMN first_preview_at, DROP COLUMN ah_switched_on_at, DROP COLUMN ah_switched_on_by;
