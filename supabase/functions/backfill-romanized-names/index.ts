// Adds how an original name sounds, in Latin letters (แกงป่า → kaeng pa), to older recipes. Admins only.
//
// POST {} → { updated, remaining }
//
// Takes up to ROMANIZE_BATCH ready recipes whose original name is in another script and has no romanized spelling yet,
// and sends Gemini their names only: no file, page or person. A name Gemini did not answer stays empty, so `remaining`
// can stay above zero; the app stops when a call updates nothing. Logs hold counts only, never recipe names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { needsRomanized } from '../_shared/recipeOutput.ts'
import { ROMANIZE_BATCH, parseRomanizedBatch, romanizePrompt, type RomanizeItem } from '../_shared/originalNames.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

// Spellings are knowledge, not reading, so the stronger model goes first here; Flash-Lite when Google is busy.
const MODELS = [
  { id: 'gemini-3.8-flash', thinkingLevel: 'low' },
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
]
const ATTEMPT_TIMEOUT_MS = 60_000

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

function listPart(text: string): string {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

async function askGemini(items: RomanizeItem[]): Promise<Record<string, string>> {
  if (!GEMINI_API_KEY) return {}
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: romanizePrompt(items) }] }],
          generationConfig: { response_mime_type: 'application/json', temperature: 0.1, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`backfill-romanized-names: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return {}
      }
      const data = await res.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try {
        const results = parseRomanizedBatch(JSON.parse(listPart(text)), items)
        if (Object.keys(results).length > 0) return results
      } catch { console.warn(`backfill-romanized-names: ${model.id} gave invalid JSON`) }
    } catch (err) {
      console.warn(`backfill-romanized-names: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return {}
}

Deno.serve(async (req) => {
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

  const { data: rows, error } = await db.from('recipes')
    .select('id, name, original_name')
    .eq('status', 'ready').not('original_name', 'is', null).is('original_name_romanized', null).order('created_at').limit(1000)
  if (error) { console.error('backfill-romanized-names read failed', error.message); return json(502, { error: 'failed' }) }

  const todo = ((rows ?? []) as RomanizeItem[]).filter((r) => needsRomanized(r.original_name))
  const items = todo.slice(0, ROMANIZE_BATCH)
  let updated = 0
  if (items.length > 0) {
    const results = await askGemini(items)
    for (const item of items) {
      const romanized = results[item.id]
      if (!romanized) continue
      // Only if the original name is still the one that was sent.
      const { data: saved, error: updateError } = await db.from('recipes').update({ original_name_romanized: romanized })
        .eq('id', item.id).eq('original_name', item.original_name).select('id')
      if (updateError) console.error('backfill-romanized-names update failed', updateError.message)
      else updated += saved?.length ?? 0
    }
  }

  const remaining = todo.length - updated
  console.log(`backfill-romanized-names: asked ${items.length}, updated ${updated}, remaining ${remaining}`)
  return json(200, { updated, remaining })
})
