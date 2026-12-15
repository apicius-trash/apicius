// Tells vegan from vegetarian for older recipes (docs/adr/0027): the one-off backfill for vegetarian recipes
// added before diets existed. Admins only.
//
// POST {} → { updated, remaining }
//
// Takes up to DIET_BATCH ready recipes whose protein is Vegetarian and whose diet is empty, sends Gemini each
// one's name and ingredient names (nothing about people), and stores 'vegan' or 'vegetarian'. Recipes with a
// meat protein need no backfill: the app reads them as meat. A recipe Gemini did not answer stays empty, so
// `remaining` can stay above zero; the app stops when a call updates nothing. Logs hold counts only, never
// recipe names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { DIET_BATCH, backfillDietPrompt, parseDietBatch } from '../_shared/diets.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

// A short text task: Flash-Lite first, 3.8 Flash when Google is busy or the reply is unusable.
const MODELS = [
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  { id: 'gemini-3.8-flash', thinkingLevel: 'low' },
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

async function askGemini(prompt: string, ids: string[]): Promise<Record<string, string>> {
  if (!GEMINI_API_KEY) return {}
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { response_mime_type: 'application/json', temperature: 0.1, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`backfill-recipe-diet: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return {}
      }
      const data = await res.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try {
        const results = parseDietBatch(JSON.parse(listPart(text)), ids)
        if (Object.keys(results).length > 0) return results
      } catch { console.warn(`backfill-recipe-diet: ${model.id} gave invalid JSON`) }
    } catch (err) {
      console.warn(`backfill-recipe-diet: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return {}
}

type Row = { id: string; name: string | null; ingredients: { name: string; display_order: number | null }[] | null }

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
    .select('id, name, ingredients(name, display_order)')
    .eq('status', 'ready').eq('protein_source', 'Vegetarian').is('diet', null).order('created_at').limit(DIET_BATCH)
  if (error) { console.error('backfill-recipe-diet read failed', error.message); return json(502, { error: 'failed' }) }

  const items = ((rows ?? []) as Row[]).map((r) => ({
    id: r.id,
    name: r.name ?? 'Recipe',
    ingredients: [...(r.ingredients ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)).map((i) => i.name),
  }))

  let updated = 0
  if (items.length > 0) {
    const results = await askGemini(backfillDietPrompt(items), items.map((i) => i.id))
    for (const [id, diet] of Object.entries(results)) {
      const { error: updateError } = await db.from('recipes').update({ diet }).eq('id', id).is('diet', null)
      if (updateError) console.error('backfill-recipe-diet update failed', updateError.message)
      else updated++
    }
  }

  const { count } = await db.from('recipes').select('id', { count: 'exact', head: true })
    .eq('status', 'ready').eq('protein_source', 'Vegetarian').is('diet', null)
  console.log(`backfill-recipe-diet: asked ${items.length}, updated ${updated}, remaining ${count ?? '?'}`)
  return json(200, { updated, remaining: count ?? 0 })
})
