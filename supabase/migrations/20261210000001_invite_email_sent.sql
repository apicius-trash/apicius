-- Invitation email (10 Dec 2026). When a member invites an address, the app calls the
-- send-invite-email Edge Function, which claims the invite by setting emailed_at (service role only)
-- and sends one email through Resend. An invite is emailed at most once, whatever the app does.
-- Invites that are open now count as emailed, so deploying this sends nothing for them.
-- No new table, so no new policy: invites keeps its own-invites-only policies.

ALTER TABLE public.invites ADD COLUMN emailed_at timestamptz;
UPDATE public.invites SET emailed_at = now();

-- Rollback (by hand):
-- ALTER TABLE public.invites DROP COLUMN emailed_at;
