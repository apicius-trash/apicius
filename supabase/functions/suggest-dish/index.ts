// Dish suggestions for a food photo (docs/adr/0012 point 6, F3).
//
// POST { photoId, again?: boolean } → { suggestions: [{ name, cuisine, country, confidence }],
//   extra_suggestions: [[…], …] }  (plate 1's alternatives, then plates 2 to 6; docs/adr/0034)
//
// Owner only. Returns the photo's saved suggestions; when there are none, or with again: true
// ("Suggest again"), sends the photo's 400 px thumbnail (already stripped of metadata) to Gemini
// with DISH_PROMPT and, since 1 Dec 2026, the photo's place name as a hint (never coordinates),
// no Google Search grounding and nothing about the person. Gemini lists every plate it sees (up to 6),
// each with up to 3 alternatives; they are saved in public.food_photo_dish_suggestions, which only
// the owner can read. The most likely alternative of each plate becomes a dish of the photo
// (dish_from 'ai', shown to everyone who may see the photo as "AI estimate"); dishes the owner
// picked or typed stay (dishPlan, saved in one step by public.set_food_photo_dishes). Limit: 400
// requests per person a day (public.use_dish_suggest). Logs hold counts and timing, never the photo or the dish names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { checkDishPlates, dishPlan, dishPrompt, platesFromSaved, type Dish, type DishPlan, type PhotoDish } from '../_shared/dishes.ts'
import { blockedVerdict, photoVerdict, safetySettings } from '../_shared/moderation.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

const BUCKET = 'food-photos'
const PER_USER_PER_DAY = 400
const MAX_THUMB_BYTES = 1_000_000
// Naming a dish from a photo is a quick look, so Flash-Lite goes first; 3.8 Flash is the
// fallback when Google is overloaded or the reply is unusable.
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
const AGAIN = 'Something went wrong. Try again.'

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function jsonPart(text: string): string {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

// Gemini's parsed JSON reply (null when every model failed) and, when Gemini withheld its reply for
// its content, the reason (ADR 0017 step e: that photo is held for an admin).
type Asked = { reply: unknown | null; why: string | null }

async function askGemini(imageBase64: string, prompt: string): Promise<Asked> {
  if (!GEMINI_API_KEY) return { reply: null, why: null }
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [
            { inline_data: { mime_type: 'image/jpeg', data: imageBase64 } },
            { text: prompt },
          ] }],
          safetySettings: safetySettings(false),
          generationConfig: { response_mime_type: 'application/json', temperature: 0.2, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`suggest-dish: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return { reply: null, why: null }
      }
      const data = await res.json()
      const why = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason ?? null
      if (typeof why === 'string' && blockedVerdict(why)) return { reply: null, why }
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try { return { reply: JSON.parse(jsonPart(text)), why: null } } catch { console.warn(`suggest-dish: ${model.id} gave invalid JSON`); continue }
    } catch (err) {
      console.warn(`suggest-dish: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return { reply: null, why: null }
}

// The photo's dishes now: plate 1 on the photo, plates 2 to 6 in food_photo_extra_dishes.
async function currentDishes(db: ReturnType<typeof createClient>, photoId: string): Promise<PhotoDish[]> {
  const { data: first } = await db.from('food_photos')
    .select('dish_name, dish_cuisine, dish_country, dish_from').eq('id', photoId).maybeSingle()
  const { data: extras } = await db.from('food_photo_extra_dishes')
    .select('position, dish_name, dish_cuisine, dish_country, dish_from').eq('photo_id', photoId).order('position')
  const out: PhotoDish[] = []
  if (first?.dish_name) out.push({ position: 1, name: first.dish_name, cuisine: first.dish_cuisine, country: first.dish_country, from: first.dish_from })
  for (const e of extras ?? []) {
    out.push({ position: e.position, name: e.dish_name, cuisine: e.dish_cuisine, country: e.dish_country, from: e.dish_from })
  }
  return out
}

// Saves the plan for the plates Gemini found: tags every plate as an AI estimate and saves the
// alternatives, in one step. Dishes the owner chose stay; if they chose one while Gemini was
// answering, the function refuses ('changed') and the plan is made again from what is there now.
// A failure here only means no tag (logged).
async function savePlates(db: ReturnType<typeof createClient>, photoId: string, ownerId: string, plates: Dish[][]): Promise<DishPlan | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const plan = dishPlan(await currentDishes(db, photoId), plates)
    const { error } = await db.rpc('set_food_photo_dishes', {
      p_photo: photoId,
      p_owner: ownerId,
      p_dishes: plan.dishes.map(({ name, cuisine, country, from }) => ({ name, cuisine, country, from })),
      p_suggestions: plan.suggestions,
      p_extra_suggestions: plan.extraSuggestions,
    })
    if (!error) return plan
    if (!error.message.includes('changed')) {
      console.error(`suggest-dish: save failed — ${error.message}`)
      return null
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

  let body: { photoId?: unknown; again?: unknown }
  try { body = await req.json() } catch { return fail(400, 'bad_request', AGAIN) }
  const photoId = typeof body.photoId === 'string' ? body.photoId : ''
  if (!/^[0-9a-f-]{36}$/i.test(photoId)) return fail(400, 'bad_request', AGAIN)

  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: photo } = await db.from('food_photos')
    .select('id, owner_id, thumb_path, place_name, dish_name, check_status').eq('id', photoId).maybeSingle()
  if (!photo || photo.owner_id !== user.id) return fail(404, 'not_found', 'That photo is no longer there.')

  if (body.again !== true) {
    const { data: saved } = await db.from('food_photo_dish_suggestions')
      .select('suggestions, extra_suggestions').eq('photo_id', photoId).maybeSingle()
    // A photo still waiting for its check is looked at again, whatever was saved.
    if (saved && photo.check_status !== 'pending') {
      // Suggestions saved before dishes were tagged automatically (or never tagged): tag them now.
      if (!photo.dish_name) {
        const plates = platesFromSaved(saved)
        if (plates.length > 0) await savePlates(db, photoId, user.id, plates)
      }
      return json(200, { suggestions: saved.suggestions, extra_suggestions: saved.extra_suggestions ?? [] })
    }
  }

  const { data: allowed, error: limitError } = await db.rpc('use_dish_suggest', { p_user: user.id, p_limit: PER_USER_PER_DAY })
  if (limitError) { console.error(`suggest-dish: limit failed — ${limitError.message}`); return fail(500, 'failed', AGAIN) }
  if (allowed !== true) return fail(429, 'daily_limit', 'You have asked for many dish suggestions today. Try again tomorrow.')

  const { data: file, error: fileError } = await db.storage.from(BUCKET).download(photo.thumb_path)
  if (fileError || !file) return fail(404, 'not_found', 'That photo is no longer there.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_THUMB_BYTES) return fail(422, 'bad_photo', "Couldn't read that photo.")

  const started = Date.now()
  const { reply, why } = await askGemini(toBase64(bytes), dishPrompt(photo.place_name))

  // Safety check (ADR 0017 step e). Only a photo that is still pending is judged: a photo an admin
  // approved is never held again. 'unclear' leaves it pending (hidden) and the app asks again.
  if (photo.check_status === 'pending') {
    const verdict = photoVerdict(reply, why)
    if (verdict !== 'unclear') {
      const { error: checkError } = await db.from('food_photos')
        .update({ check_status: verdict === 'ok' ? 'ok' : 'held' }).eq('id', photoId).eq('check_status', 'pending')
      if (checkError) { console.error(`suggest-dish: check failed — ${checkError.message}`); return fail(500, 'failed', AGAIN) }
      console.log(`suggest-dish: photo check ${verdict}`)
    }
    if (verdict === 'flagged') return json(200, { suggestions: [], held: true })
  }
  if (reply === null) return fail(502, 'no_answer', "Couldn't suggest a dish right now. Try again.")
  const plates = checkDishPlates(reply)
  console.log(`suggest-dish: ${plates.length} plates in ${Date.now() - started} ms`)

  const plan = await savePlates(db, photoId, user.id, plates)
  if (!plan) return fail(500, 'save_failed', AGAIN)
  return json(200, { suggestions: plan.suggestions, extra_suggestions: plan.extraSuggestions })
})
