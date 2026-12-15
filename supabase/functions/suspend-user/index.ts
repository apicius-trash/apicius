// Suspend or lift an account (docs/adr/0017, step f part 3b).
//
// POST { userId, action: 'suspend' | 'lift', note? } → { ok: true }  or  { error: 'invalid' | 'forbidden' | 'self' | 'admin' | 'ban_failed' }
//
// Admins only (checked here with the service role, from the caller's login). Never yourself, and an admin
// cannot be suspended. Suspending records the person in public.suspensions (record_suspension, which also
// writes the audit event) and then bans them in Supabase Auth so they cannot sign in again; if the ban
// fails the record is undone, so nothing is half done. Lifting removes the ban first, then the record.
// A session that is already open keeps working until its token expires (about an hour); it cannot be renewed.
// Hiding the person's recipes, photos and comments is done by the read policies (migration 20261210000002).
// Logs hold no names or addresses.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { checkSuspendRequest, parseSuspendRequest } from '../_shared/suspension.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

// About 100 years: a ban with no end date, until an admin lifts it.
const BAN = '876000h'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'unauthorized' })
  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return json(401, { error: 'unauthorized' })

  let raw: unknown
  try { raw = await req.json() } catch { return json(400, { error: 'invalid' }) }
  const parsed = parseSuspendRequest(raw)
  if (!parsed.ok) return json(400, { error: parsed.error })

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: roles, error: rolesError } = await admin.from('user_roles').select('user_id, is_admin').in('user_id', [user.id, parsed.userId])
  if (rolesError) return json(502, { error: 'failed' })
  const isAdmin = (id: string) => (roles ?? []).some((r: { user_id: string; is_admin: boolean }) => r.user_id === id && r.is_admin)
  if (!isAdmin(user.id)) return json(403, { error: 'forbidden' })

  const check = checkSuspendRequest({ actor: user.id, target: parsed.userId, action: parsed.action, targetIsAdmin: isAdmin(parsed.userId) })
  if (!check.ok) return json(403, { error: check.error })

  if (parsed.action === 'suspend') {
    const { error: recordError } = await admin.rpc('record_suspension', { p_actor: user.id, p_target: parsed.userId, p_action: 'suspend', p_note: parsed.note })
    if (recordError) { console.error('suspend-user record failed', recordError.message); return json(502, { error: 'failed' }) }
    const { error: banError } = await admin.auth.admin.updateUserById(parsed.userId, { ban_duration: BAN })
    if (banError) {
      console.error('suspend-user ban failed', banError.message)
      await admin.rpc('record_suspension', { p_actor: user.id, p_target: parsed.userId, p_action: 'undo', p_note: null })
      return json(502, { error: 'ban_failed' })
    }
    console.log('suspend-user: suspended 1 account')
    return json(200, { ok: true })
  }

  const { error: unbanError } = await admin.auth.admin.updateUserById(parsed.userId, { ban_duration: 'none' })
  if (unbanError) { console.error('suspend-user unban failed', unbanError.message); return json(502, { error: 'ban_failed' }) }
  const { error: liftError } = await admin.rpc('record_suspension', { p_actor: user.id, p_target: parsed.userId, p_action: 'lift', p_note: null })
  if (liftError) { console.error('suspend-user lift failed', liftError.message); return json(502, { error: 'failed' }) }
  console.log('suspend-user: lifted 1 account')
  return json(200, { ok: true })
})
