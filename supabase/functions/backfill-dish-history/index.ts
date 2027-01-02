// Adds the history of the dish to older recipes (docs/adr/0039). Admins only.
//
// POST {}                     → { updated, found, remaining }
// POST { remove: { title, text } } → { removed }   takes a wrong history off every recipe that has it
//
// Takes up to DISH_BATCH ready recipes nobody looked up yet. Each is done once (dish_history_checked_at), also when
// there is no known dish or nothing to tell. One Google or Wikipedia could not answer stays for the next call, so
// `remaining` can stay above zero; the app stops when a call updates nothing. Logs hold counts only.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { DISH_BATCH, HISTORY_LIMITS, type DishItem } from '../_shared/dishHistory.ts'
import { addDishHistories } from '../_shared/dishHistoryLookup.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

// Well inside the function's 150 s limit.
const BUDGET_MS = 100_000

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  const startedAt = Date.now()
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'unauthorized' })
  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return json(401, { error: 'unauthorized' })

  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: role } = await db.from('user_roles').select('is_admin').eq('user_id', user.id).maybeSingle()
  if (!role?.is_admin) return json(403, { error: 'forbidden' })

  const { remove } = await req.json().catch(() => ({})) ?? {}
  if (remove !== undefined) {
    const { title, text } = (remove ?? {}) as { title?: unknown; text?: unknown }
    if (typeof title !== 'string' || !title || title.length > 300 || typeof text !== 'string' || !text || text.length > HISTORY_LIMITS.max) {
      return json(400, { error: 'bad_request' })
    }
    // The recipes stay marked as looked up, so the next run does not bring it back.
    const { data, error } = await db.from('recipes').update({ dish_history: null })
      .eq('dish_history->>title', title).eq('dish_history->>text', text).select('id')
    if (error) { console.error('backfill-dish-history remove failed', error.message); return json(502, { error: 'failed' }) }
    return json(200, { removed: data?.length ?? 0 })
  }

  const open = () => db.from('recipes').select('id, name, original_name, cuisine', { count: 'exact' })
    .eq('status', 'ready').not('name', 'is', null).is('dish_history_checked_at', null)
  const { data: rows, count, error } = await open().order('created_at').limit(DISH_BATCH)
  if (error) { console.error('backfill-dish-history read failed', error.message); return json(502, { error: 'failed' }) }

  const items = (rows ?? []) as DishItem[]
  const { checked, found } = items.length > 0
    ? await addDishHistories(db, items, { apiKey: GEMINI_API_KEY, deadline: startedAt + BUDGET_MS })
    : { checked: 0, found: 0 }

  const remaining = Math.max(0, (count ?? items.length) - checked)
  console.log(`backfill-dish-history: asked ${items.length}, checked ${checked}, found ${found}, remaining ${remaining}`)
  return json(200, { updated: checked, found, remaining })
})
