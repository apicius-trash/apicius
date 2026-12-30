// Pantry photo (docs/adr/0037): the food in up to 5 photos of what is at home.
//
// POST { photos: [base64 JPEG, …] } → { items: ["pasta", …], details: [{ name, category, perishable }, …] }
//
// Signed-in people only. The browser has already shrunk each photo (no file metadata). Nothing is
// stored: the photos go to Gemini with PANTRY_PROMPT (food only; nothing about the person) and are gone
// when it answers. The names are cleaned like any Gemini text (cleanPantryItems, docs/adr/0016) and
// returned; the app shows them as chips the person can edit. Limit: 10 reads per person a day
// (public.hit_rate_limit; one read is one request, up to 5 photos). Logs hold counts and timing, never
// the photos or the names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { PANTRY_PROMPT, PER_USER_PER_DAY, checkPantryRequest, cleanPantryDetails } from '../_shared/pantryPhoto.ts'
import { blockedVerdict, safetySettings } from '../_shared/moderation.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

// Listing the food in a photo is a quick look, so Flash-Lite goes first; 3.8 Flash is the fallback when
// Google is overloaded or the reply is unusable (as in suggest-dish).
const MODELS = [
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  { id: 'gemini-3.8-flash', thinkingLevel: 'low' },
]
const ATTEMPT_TIMEOUT_MS = 40_000

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string, message: string) => json(status, { error, message })
const AGAIN = 'Something went wrong. Try again.'

function jsonPart(text: string): string {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

// Gemini's parsed JSON reply (null when every model failed) and, when it withheld its reply for its content, why.
async function askGemini(photos: string[]): Promise<{ reply: unknown | null; blocked: boolean }> {
  if (!GEMINI_API_KEY) return { reply: null, blocked: false }
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [
            ...photos.map(data => ({ inline_data: { mime_type: 'image/jpeg', data } })),
            { text: PANTRY_PROMPT },
          ] }],
          safetySettings: safetySettings(false),
          generationConfig: { response_mime_type: 'application/json', temperature: 0.2, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`pantry-photo: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return { reply: null, blocked: false }
      }
      const data = await res.json()
      const why = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason ?? null
      if (typeof why === 'string' && blockedVerdict(why)) return { reply: null, blocked: true }
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try { return { reply: JSON.parse(jsonPart(text)), blocked: false } } catch { console.warn(`pantry-photo: ${model.id} gave invalid JSON`); continue }
    } catch (err) {
      console.warn(`pantry-photo: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return { reply: null, blocked: false }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'unauthorized' })
  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return json(401, { error: 'unauthorized' })

  let raw: unknown
  try { raw = await req.json() } catch { return fail(400, 'bad_request', AGAIN) }
  const request = checkPantryRequest(raw)
  if (!request) return fail(400, 'bad_request', "Couldn't read those photos. Choose up to 5 photos and try again.")

  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: allowed, error: limitError } = await db.rpc('hit_rate_limit', {
    p_key: `pantry:${user.id}`, p_max: PER_USER_PER_DAY, p_seconds: 86400,
  })
  if (limitError) { console.error(`pantry-photo: limit failed — ${limitError.message}`); return fail(500, 'failed', AGAIN) }
  if (allowed !== true) return fail(429, 'daily_limit', 'You have used the pantry photo many times today. Try again tomorrow.')

  const started = Date.now()
  const { reply, blocked } = await askGemini(request.photos)
  if (blocked) return fail(422, 'unreadable', "Couldn't read those photos. Try different ones.")
  if (reply === null) return fail(502, 'no_answer', "Couldn't read the photos right now. Try again.")
  const details = cleanPantryDetails(reply)
  const items = details.map(d => d.name)
  console.log(`pantry-photo: ${request.photos.length} photos, ${items.length} items in ${Date.now() - started} ms`)
  return json(200, { items, details })
})
