import { supabase } from '@/lib/supabase'

// Emails the invited address (send-invite-email Edge Function). Called right after create_invite()
// succeeds. Resolves true when an email went out, false when not (secrets not set, already sent, or a
// failure); never throws, because the invite itself is already saved and the inviter can still send the message themselves.
export async function sendInviteEmail(inviteId) {
  try {
    const { data, error } = await supabase.functions.invoke('send-invite-email', { body: { inviteId } })
    return !error && data?.sent === 1
  } catch {
    return false
  }
}
