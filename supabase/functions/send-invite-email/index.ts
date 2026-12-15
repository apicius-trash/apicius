// Email an invited address (10 Dec 2026).
//
// POST { inviteId } → { sent: 0 | 1 }
//
// The app calls this right after create_invite() succeeds. The caller proves who they are with their
// login and may only send their own invites: the function claims the invite (one atomic update that sets
// emailed_at, and only if it is the caller's, still open, not expired and not emailed yet), so repeated
// calls cannot send a second email. One email goes to the invited address through Resend: the inviter's
// name, a login link, the terms and privacy links and a list of features (_shared/inviteEmail.ts).
// If sending fails, the claim is undone so the next try can send it. create_invite() already limits
// each person to 5 invites per 24 hours.
//
// Secrets (Supabase secrets, per project, shared with notify-report): RESEND_API_KEY, REPORT_EMAIL_FROM, APP_URL.
// Without them nothing is claimed or sent. The invited address is only read here and sent to Resend; logs hold counts only.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { buildInviteEmail } from '../_shared/inviteEmail.ts'
import { resendPayload } from '../_shared/reportEmail.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const FROM = Deno.env.get('REPORT_EMAIL_FROM')
const APP_URL = Deno.env.get('APP_URL')

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'unauthorized' })
  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return json(401, { error: 'unauthorized' })

  let body: { inviteId?: unknown }
  try { body = await req.json() } catch { return json(400, { error: 'bad_request' }) }
  const inviteId = typeof body.inviteId === 'string' ? body.inviteId : ''
  if (!UUID.test(inviteId)) return json(400, { error: 'bad_request' })

  if (!RESEND_API_KEY || !FROM || !APP_URL) {
    console.warn('send-invite-email: email secrets are not set; nothing sent')
    return json(200, { sent: 0 })
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: claimed, error: claimError } = await admin.from('invites')
    .update({ emailed_at: new Date().toISOString() })
    .eq('id', inviteId).eq('invited_by', user.id)
    .is('emailed_at', null).is('accepted_at', null).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('email')
  if (claimError) { console.error('send-invite-email claim failed', claimError.message); return json(502, { error: 'failed' }) }
  if (!claimed || claimed.length === 0) return json(200, { sent: 0 })

  const undo = () => admin.from('invites').update({ emailed_at: null }).eq('id', inviteId)

  try {
    const { data: profile } = await admin.from('profiles').select('display_name').eq('id', user.id).maybeSingle()
    const mail = buildInviteEmail(APP_URL, profile?.display_name)
    const messages = resendPayload(FROM, [claimed[0].email], mail)
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`resend ${res.status}`)
    console.log('send-invite-email: 1 email sent')
    return json(200, { sent: 1 })
  } catch (err) {
    await undo()
    console.error('send-invite-email failed', err instanceof Error ? err.message : 'unknown')
    return json(502, { error: 'email_failed' })
  }
})
