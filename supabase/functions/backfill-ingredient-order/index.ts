// Puts older recipes' ingredients in order of use and fills in prep notes (docs/adr/0019): the one-off
// backfill for recipes added before the new parse rules. Admins only.
//
// POST {} → { updated, remaining }
//
// Takes up to ORDER_BATCH ready recipes whose ingredients_ordered_at is empty, sends Gemini each one's
// ingredients and steps (nothing about people), and applies the order it gives when valid, plus prep notes
// for ingredients that have none (existing notes are never overwritten). A recipe Gemini did not answer
// stays unmarked, so `remaining` can stay above zero; the app stops when a call updates nothing.
// Logs hold counts only, never recipe names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { ORDER_BATCH, backfillOrderPrompt, parseOrderBatch, planIngredientUpdates } from '../_shared/ingredientOrder.ts'
import type { OrderResult } from '../_shared/ingredientOrder.ts'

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

async function askGemini(prompt: string, ids: string[], lengths: Record<string, number>): Promise<Record<string, OrderResult>> {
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
        console.warn(`backfill-ingredient-order: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return {}
      }
      const data = await res.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try {
        const results = parseOrderBatch(JSON.parse(listPart(text)), ids, lengths)
        if (Object.keys(results).length > 0) return results
      } catch { console.warn(`backfill-ingredient-order: ${model.id} gave invalid JSON`) }
    } catch (err) {
      console.warn(`backfill-ingredient-order: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return {}
}

type Row = {
  id: string
  steps: string[] | null
  ingredients: { id: string; name: string; quantity: number | null; unit: string | null; preparation: string | null; display_order: number | null }[] | null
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
    .select('id, steps, ingredients(id, name, quantity, unit, preparation, display_order)')
    .eq('status', 'ready').is('ingredients_ordered_at', null).order('created_at').limit(ORDER_BATCH)
  if (error) { console.error('backfill-ingredient-order read failed', error.message); return json(502, { error: 'failed' }) }

  const recipes = ((rows ?? []) as Row[]).map((r) => ({
    id: r.id,
    steps: r.steps ?? [],
    rows: [...(r.ingredients ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
  }))
  const withIngredients = recipes.filter((r) => r.rows.length > 0)

  let updated = 0
  // A recipe with no ingredients has nothing to order: mark it done so it is not asked about again.
  const empty = recipes.filter((r) => r.rows.length === 0).map((r) => r.id)
  if (empty.length > 0) {
    await db.from('recipes').update({ ingredients_ordered_at: new Date().toISOString() }).in('id', empty)
  }

  if (withIngredients.length > 0) {
    const items = withIngredients.map((r) => ({
      id: r.id,
      steps: r.steps,
      ingredients: r.rows.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, preparation: i.preparation })),
    }))
    const lengths = Object.fromEntries(withIngredients.map((r) => [r.id, r.rows.length]))
    const results = await askGemini(backfillOrderPrompt(items), items.map((i) => i.id), lengths)

    for (const recipe of withIngredients) {
      const result = results[recipe.id]
      if (!result) continue
      let failed = false
      for (const u of planIngredientUpdates(recipe.rows, result)) {
        const { error: updateError } = await db.from('ingredients')
          .update({ display_order: u.display_order, ...(u.preparation ? { preparation: u.preparation } : {}) })
          .eq('id', u.id).eq('recipe_id', recipe.id)
        if (updateError) { console.error('backfill-ingredient-order update failed', updateError.message); failed = true; break }
      }
      if (failed) continue
      const { error: markError } = await db.from('recipes').update({ ingredients_ordered_at: new Date().toISOString() }).eq('id', recipe.id)
      if (markError) console.error('backfill-ingredient-order mark failed', markError.message)
      else updated++
    }
  }

  const { count } = await db.from('recipes').select('id', { count: 'exact', head: true }).eq('status', 'ready').is('ingredients_ordered_at', null)
  console.log(`backfill-ingredient-order: asked ${recipes.length}, updated ${updated + empty.length}, remaining ${count ?? '?'}`)
  return json(200, { updated: updated + empty.length, remaining: count ?? 0 })
})
