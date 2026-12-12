-- Clean-up for share links (docs/adr/0020, step f), so what the privacy policy says is what happens.
--
-- Every night at 03:53 UTC (after hft-place-search-purge at 03:41):
--   * share links are deleted 30 days after they expired or were revoked (recipe_links);
--   * the hashed-address request counts for the public link functions are deleted after a day (public_hits).
-- Each run logs nothing. The function is not callable from the API.

CREATE FUNCTION private.purge_share_link_data()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.recipe_links
  WHERE coalesce(revoked_at, expires_at) < now() - interval '30 days'
     OR expires_at < now() - interval '30 days';
  DELETE FROM public.public_hits WHERE hit_at < now() - interval '1 day';
$$;
REVOKE EXECUTE ON FUNCTION private.purge_share_link_data() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('hft-share-link-purge', '53 3 * * *', 'SELECT private.purge_share_link_data()');

-- Rollback (run manually, then `supabase migration repair --status reverted 20261212000004`):
-- SELECT cron.unschedule('hft-share-link-purge');
-- DROP FUNCTION private.purge_share_link_data();
