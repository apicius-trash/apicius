-- Rate limiting for the public share-link functions (docs/adr/0020), which have no login to count against.
--
-- public.public_hits       one row per request that was counted: a SHA-256 hash of "<purpose>:<address>"
--                          and the time. The address itself is never stored. Rows older than a day are
--                          deleted (about 1 in 100 calls does the clean-up).
-- public.hit_rate_limit    service role only. Returns true and counts the hit when the key has made fewer
--                          than p_max hits in the last p_seconds, false when it is over the limit.
--
-- RLS is on with no policies, so neither the browser nor anon can read or write the table.

CREATE TABLE public.public_hits (
  id       bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key_hash text        NOT NULL,
  hit_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX public_hits_key_idx ON public.public_hits (key_hash, hit_at DESC);
CREATE INDEX public_hits_time_idx ON public.public_hits (hit_at);

ALTER TABLE public.public_hits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_hits FROM anon, authenticated;

CREATE FUNCTION public.hit_rate_limit(p_key text, p_max integer, p_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  h text := encode(sha256(convert_to(coalesce(p_key, ''), 'utf8')), 'hex');
BEGIN
  IF p_max < 1 OR p_seconds < 1 OR p_seconds > 86400 THEN RAISE EXCEPTION 'bad_limit'; END IF;
  IF random() < 0.01 THEN
    DELETE FROM public.public_hits WHERE hit_at < now() - interval '1 day';
  END IF;
  IF (SELECT count(*) FROM public.public_hits
      WHERE key_hash = h AND hit_at > now() - make_interval(secs => p_seconds)) >= p_max THEN
    RETURN false;
  END IF;
  INSERT INTO public.public_hits (key_hash) VALUES (h);
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.hit_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(text, integer, integer) TO service_role;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261212000003`):
-- DROP FUNCTION public.hit_rate_limit(text, integer, integer);
-- DROP TABLE public.public_hits;
