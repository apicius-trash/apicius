// Nutrition after a recipe edit (docs/adr/0015-recipe-editing.md, step d).
//
// POST { recipeId } → { nutrition: { calories_kcal, …, nutrition_estimated } }
//
// Called by the app right after save_recipe_edit() changed a recipe's ingredients. Only the
// person who just edited it, on their own recipe or their own copy, within 15 minutes, and at
// most 30 times a day (take_nutrition_estimate()). Gemini gets only the recipe's name, servings
// and ingredients (_shared/editNutrition.ts); every value it returns is saved as an estimate.
// When Gemini fails, nothing changes and the app says the old values stay.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { NUTRITION_KEYS, checkNutrition, nutritionPrompt } from '../_shared/editNutrition.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

// Arithmetic from a list, like the estimate in parse-recipe: the light model first, Flash as fallback.
const MODELS = [
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  { id: 'gemini-3.8-flash', thinkingLevel: 'low' },
]
const ATTEMPT_TIMEOUT_MS = 30_000

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string, message: string) => json(status, { error, message })

function jsonPart(text: string): string {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

async function askGemini(prompt: string): Promise<unknown | null> {
  if (!GEMINI_API_KEY) return null
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { response_mime_type: 'application/json', temperature: 0.2, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`estimate-nutrition: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return null
      }
      const data = await res.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try { return JSON.parse(jsonPart(text)) } catch { console.warn(`estimate-nutrition: ${model.id} gave invalid JSON`); continue }
    } catch (err) {
      console.warn(`estimate-nutrition: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'unauthorized' })
  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return json(401, { error: 'unauthorized' })

  let body: { recipeId?: unknown }
  try { body = await req.json() } catch { return fail(400, 'bad_request', 'Something went wrong. Try again.') }
  const recipeId = typeof body.recipeId === 'string' ? body.recipeId : ''
  if (!recipeId) return fail(400, 'bad_request', 'Something went wrong. Try again.')

  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: allowed, error: takeError } = await db.rpc('take_nutrition_estimate', { p_user: user.id, p_recipe: recipeId })
  if (takeError) return fail(500, 'server_error', 'Something went wrong. Try again.')
  if (!allowed) return fail(429, 'not_allowed', "Nutrition can only be updated right after you edit your own recipe, up to 30 times a day.")

  const { data: recipe } = await db.from('recipes').select('name, servings').eq('id', recipeId).maybeSingle()
  const { data: ingredients } = await db.from('ingredients')
    .select('name, quantity, unit, preparation').eq('recipe_id', recipeId).order('display_order')
  if (!recipe || !ingredients?.length) return fail(404, 'not_found', 'That recipe is no longer available.')

  const started = Date.now()
  const result = checkNutrition(await askGemini(nutritionPrompt({ name: recipe.name, servings: recipe.servings, ingredients })))
  console.log(`estimate-nutrition: ${result ? result.estimated.length : 0} values in ${Date.now() - started} ms`)
  if (!result) return fail(502, 'no_estimate', "Couldn't update the nutrition right now; the old values stay.")

  const update = { ...result.values, nutrition_estimated: result.estimated }
  const { error: saveError } = await db.from('recipes').update(update).eq('id', recipeId)
  if (saveError) return fail(500, 'server_error', 'Something went wrong. Try again.')
  return json(200, { nutrition: update, keys: NUTRITION_KEYS })
})
