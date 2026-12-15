// Email the admins that something was reported (docs/adr/0017, step f part 3).
//
// POST {} → { sent: number }   (sent = emails to admins; 0 when there was nothing new to announce)
//
// The app calls this right after a report succeeds. The caller proves who they are with their login;
// the function never takes a report id from the request. It claims the caller's reports that have
// no notified_at yet (recipe_reports and content_reports, one atomic update each), so repeated calls
// cannot send extra emails, and sends one email per claimed report (at most 10, the daily report
// limit) to every admin, one message each. The email holds no names, reasons or content (_shared/reportEmail.ts).
// If sending fails, the claim is undone so the next report from that person retries.
//
// Secrets (Supabase secrets, per project): RESEND_API_KEY, REPORT_EMAIL_FROM (for example
// "Apicius <reports@your-domain>"), APP_URL (the site's address). Without them nothing is claimed or sent.
// Admin addresses are read from the auth system here and never leave this function except to Resend.
// Logs hold counts only.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { buildReportEmail, cleanRecipients, resendPayload } from '../_shared/reportEmail.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const FROM = Deno.env.get('REPORT_EMAIL_FROM')
const APP_URL = Deno.env.get('APP_URL')

const MAX_PER_CALL = 10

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

  if (!RESEND_API_KEY || !FROM || !APP_URL) {
    console.warn('notify-report: email secrets are not set; nothing sent')
    return json(200, { sent: 0 })
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const now = new Date().toISOString()

  // Claim this person's unannounced reports: the update only touches rows still without notified_at.
  const claimed: { table: string; ids: string[] }[] = []
  for (const table of ['recipe_reports', 'content_reports']) {
    const { data, error } = await admin.from(table).update({ notified_at: now })
      .eq('reporter_id', user.id).is('notified_at', null).select('id')
    if (error) { console.error('notify-report claim failed', table, error.message); continue }
    if (data && data.length > 0) claimed.push({ table, ids: data.map((r: { id: string }) => r.id) })
  }
  const total = claimed.reduce((n, c) => n + c.ids.length, 0)
  if (total === 0) return json(200, { sent: 0 })

  const undo = async () => {
    for (const c of claimed) await admin.from(c.table).update({ notified_at: null }).in('id', c.ids)
  }

  try {
    const { data: roles, error: rolesError } = await admin.from('user_roles').select('user_id').eq('is_admin', true)
    if (rolesError) throw new Error('roles')
    const addresses: unknown[] = []
    for (const r of roles ?? []) {
      const { data } = await admin.auth.admin.getUserById(r.user_id)
      addresses.push(data?.user?.email)
    }
    const recipients = cleanRecipients(addresses)
    if (recipients.length === 0) { await undo(); return json(200, { sent: 0 }) }

    const mail = buildReportEmail(APP_URL)
    const messages = Array.from({ length: Math.min(total, MAX_PER_CALL) }, () => resendPayload(FROM, recipients, mail)).flat()
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`resend ${res.status}`)
    console.log(`notify-report: ${messages.length} email(s) sent for ${total} report(s)`)
    return json(200, { sent: messages.length })
  } catch (err) {
    await undo()
    console.error('notify-report failed', err instanceof Error ? err.message : 'unknown')
    return json(502, { error: 'email_failed' })
  }
})
