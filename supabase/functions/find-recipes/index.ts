// Recipes for a food photo's dish (docs/adr/0012 point 7, F4).
//
// POST { photoId } → { pages: [{ title, url }] (≤3), suggestionsHtml: string | null }
//
// For a photo with a dish that the caller may see (their own, a friend's or a group's: the photo
// is read with the caller's own login, so the food_photos RLS decides; 7 Dec 2026). Asks Gemini with Google Search grounding for recipe pages
// for the dish (name, cuisine, country; nothing about the person, the photo or its place) and
// returns up to 3 pages as Google gave them, with Google's Search Suggestions to show alongside
// (Gemini API terms). Nothing is stored, and the app never fetches these links: the person opens
// one and imports it by pasting its link into the existing link import. Limit: 50 searches per
// person a day (public.use_recipe_search). Logs hold counts and timing, never the dish.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { recipePagesFrom, recipeSearchPrompt, searchSuggestionsHtml } from '../_shared/recipeSearch.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

const PER_USER_PER_DAY = 50
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash']
const ATTEMPT_TIMEOUT_MS = 30_000

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string, message: string) => json(status, { error, message })

// The first candidate with grounding, or null.
async function searchRecipes(prompt: string): Promise<unknown | null> {
  if (!GEMINI_API_KEY) return null
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.2 },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`find-recipes: Gemini ${model} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return null
      }
      const data = await res.json()
      const candidate = data?.candidates?.[0]
      if (candidate?.groundingMetadata?.groundingChunks?.length) return candidate
      console.warn(`find-recipes: ${model} gave no sources`)
    } catch (err) {
      console.warn(`find-recipes: Gemini ${model} failed (${(err as Error)?.name})`)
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

  let body: { photoId?: unknown; position?: unknown }
  try { body = await req.json() } catch { return fail(400, 'bad_request', 'Something went wrong. Try again.') }
  const photoId = typeof body.photoId === 'string' && /^[0-9a-f-]{36}$/i.test(body.photoId) ? body.photoId : ''
  if (!photoId) return fail(400, 'bad_request', 'Something went wrong. Try again.')

  // Which plate (1 to 6; plate 1 when it is not sent).
  const position = body.position === undefined ? 1 : body.position
  if (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > 6) return fail(400, 'bad_request', 'Something went wrong. Try again.')

  // Read as the caller, not the service role: RLS returns only photos they may see.
  const { data: base } = await supabaseAuth.from('food_photos')
    .select('owner_id, dish_name, dish_cuisine, dish_country').eq('id', photoId).maybeSingle()
  if (!base) return fail(404, 'not_found', 'That photo is no longer there.')
  let photo: { owner_id: string; dish_name: string | null; dish_cuisine: string | null; dish_country: string | null } = base
  if (position > 1) {
    const { data: extra } = await supabaseAuth.from('food_photo_extra_dishes')
      .select('dish_name, dish_cuisine, dish_country').eq('photo_id', photoId).eq('position', position).maybeSingle()
    photo = { owner_id: base.owner_id, dish_name: extra?.dish_name ?? null, dish_cuisine: extra?.dish_cuisine ?? null, dish_country: extra?.dish_country ?? null }
  }
  if (!photo.dish_name) {
    return fail(422, 'no_dish', photo.owner_id === user.id ? 'Pick or type the dish first.' : 'This photo has no dish yet.')
  }

  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  const { data: allowed, error: limitError } = await db.rpc('use_recipe_search', { p_user: user.id, p_limit: PER_USER_PER_DAY })
  if (limitError) { console.error(`find-recipes: limit failed — ${limitError.message}`); return fail(500, 'failed', 'Something went wrong. Try again.') }
  if (allowed !== true) return fail(429, 'daily_limit', 'You have searched for many recipes today. Try again tomorrow.')

  const started = Date.now()
  const candidate = await searchRecipes(recipeSearchPrompt({ name: photo.dish_name, cuisine: photo.dish_cuisine, country: photo.dish_country }))
  const pages = recipePagesFrom(candidate as never)
  console.log(`find-recipes: ${pages.length} pages in ${Date.now() - started} ms`)
  if (!pages.length) return fail(502, 'no_pages', "Couldn't find recipes right now. Try again, or paste a recipe link of your own.")
  return json(200, { pages, suggestionsHtml: searchSuggestionsHtml(candidate as never) })
})
