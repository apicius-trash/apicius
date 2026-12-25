// Join form on a share link page (docs/adr/0020) or a menu link page (docs/adr/0031). No login: deployed with --no-verify-jwt.
//
// POST { token, email } → { message }
//
// The token is a recipe link's or a menu link's; the invite comes from whoever made that link.
// The visitor types their email; this makes a normal invite from the person who shared the link
// (public.create_invite_for: same rules and the same 5-a-day limit as inviting by hand) and emails it
// (_shared/inviteEmail.ts). The answer is the same message whether the address was invited, already had
// an invite, already has an account, or the sharer is over their limit, so the form cannot be used to
// find out who has an account. A dead link answers 404. Each address may send 5 requests an hour.
// If the email fails to send, the claim is undone and the same message is returned (the next try sends it).
//
// Secrets (shared with send-invite-email): RESEND_API_KEY, REPORT_EMAIL_FROM, APP_URL.
// Logs hold counts only: no addresses, tokens or names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { buildInviteEmail } from '../_shared/inviteEmail.ts'
import { resendPayload } from '../_shared/reportEmail.ts'
import {
  RATE_LIMITS, PUBLIC_HEADERS, JOIN_REPLY, clientAddress, rateKey, parseJoinBody, linkState,
} from '../_shared/sharedRecipe.ts'
import { menuLinkState } from '../_shared/sharedMenu.ts'
import { visibleMenuEntries } from '../_shared/menuData.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const FROM = Deno.env.get('REPORT_EMAIL_FROM')
const APP_URL = Deno.env.get('APP_URL')

const headers = {
  ...PUBLIC_HEADERS,
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey, x-client-info',
  'Content-Type': 'application/json',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
const reply = () => json(200, { message: JOIN_REPLY })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  const { data: allowed, error: limitError } = await admin.rpc('hit_rate_limit', {
    p_key: rateKey('join', clientAddress(req.headers)),
    p_max: RATE_LIMITS.join.max,
    p_seconds: RATE_LIMITS.join.seconds,
  })
  if (limitError) { console.error('invite-from-link rate limit failed', limitError.message); return json(502, { error: 'failed' }) }
  if (allowed === false) return json(429, { error: 'too_many' })

  let raw: unknown
  try { raw = await req.json() } catch { return json(400, { error: 'bad_request' }) }
  const body = parseJoinBody(raw)
  if (!body) return json(400, { error: 'bad_request' })

  // Who made the link, if it works: a recipe link or a menu link.
  let inviter: string | null = null
  let via: 'recipe' | 'menu' = 'recipe'
  let label: string | null = null
  const { data: link } = await admin.from('recipe_links')
    .select('created_by, recipe_id, expires_at, revoked_at').eq('token', body.token).maybeSingle()
  if (link) {
    const { data: recipe } = await admin.from('recipes').select('status, uploaded_by, name').eq('id', link.recipe_id).maybeSingle()
    let ownerSuspended = false
    if (recipe) {
      const { data: suspension } = await admin.from('suspensions').select('user_id').eq('user_id', recipe.uploaded_by).maybeSingle()
      ownerSuspended = !!suspension
    }
    if (linkState(link, recipe ? { status: recipe.status, owner_suspended: ownerSuspended } : null, Date.now()) !== 'ok') {
      return json(404, { state: 'unavailable' })
    }
    inviter = link.created_by
    label = recipe?.name ?? null
  } else {
    const { data: menuLink } = await admin.from('menu_links')
      .select('created_by, menu_id, expires_at, revoked_at').eq('token', body.token).maybeSingle()
    if (!menuLink) return json(404, { state: 'unavailable' })
    const visible = await visibleMenuEntries(admin, menuLink.menu_id)
    if (menuLinkState(menuLink, visible.length, Date.now()) !== 'ok') return json(404, { state: 'unavailable' })
    inviter = menuLink.created_by
    via = 'menu'
    const { data: menu } = await admin.from('menus').select('name').eq('id', menuLink.menu_id).maybeSingle()
    label = menu?.name ?? null
  }

  const { data: outcome, error: inviteError } = await admin.rpc('create_invite_for', { p_inviter: inviter, p_email: body.email, p_via: via, p_label: label })
  if (inviteError) { console.error('invite-from-link invite failed', inviteError.message); return json(502, { error: 'failed' }) }

  // Only a fresh or never-emailed invite sends an email.
  if ((outcome === 'created' || outcome === 'exists') && RESEND_API_KEY && FROM && APP_URL) {
    const { data: claimed, error: claimError } = await admin.from('invites')
      .update({ emailed_at: new Date().toISOString() })
      .eq('invited_by', inviter).eq('email', body.email)
      .is('emailed_at', null).is('accepted_at', null).is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .select('id')
    if (claimError) console.error('invite-from-link claim failed', claimError.message)
    if (claimed && claimed.length > 0) {
      try {
        const { data: profile } = await admin.from('profiles').select('display_name').eq('id', inviter).maybeSingle()
        const mail = buildInviteEmail(APP_URL, profile?.display_name)
        const res = await fetch('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(resendPayload(FROM, [body.email], mail)),
          signal: AbortSignal.timeout(15_000),
        })
        if (!res.ok) throw new Error(`resend ${res.status}`)
        console.log('invite-from-link: 1 email sent')
      } catch (err) {
        await admin.from('invites').update({ emailed_at: null }).eq('id', claimed[0].id)
        console.error('invite-from-link email failed', err instanceof Error ? err.message : 'unknown')
      }
    }
  } else if (outcome === 'created' || outcome === 'exists') {
    console.warn('invite-from-link: email secrets are not set; nothing sent')
  }
  return reply()
})
