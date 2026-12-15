// Safety check of a photo of a cooked dish (docs/adr/0022 point 7).
//
// POST { photoId } → { status: 'ok' | 'held' | 'pending' }
//
// Owner only. A new photo is 'pending' and seen only by its poster. This sends the photo's 400 px
// thumbnail (already without file metadata) to Gemini with PHOTO_CHECK_PROMPT, which asks only whether
// the content is acceptable and whether it shows personal documents: nothing about the person, no
// dish suggestion. photoVerdict() turns the reply into 'ok' (shown to anyone who can see the recipe),
// 'flagged' (held for an admin) or 'unclear' (stays pending; the app asks again later). Only a photo
// that is still pending is judged, so a photo an admin approved is never held again. Logs hold the
// verdict and timing, never the photo.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { PHOTO_CHECK_PROMPT, blockedVerdict, photoVerdict, safetySettings } from '../_shared/moderation.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

const BUCKET = 'cook-photos'
const MAX_THUMB_BYTES = 1_000_000
// A yes/no safety look is quick, so Flash-Lite goes first; 3.8 Flash is the fallback when Google is
// overloaded or the reply is unusable (as in suggest-dish).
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

type Asked = { reply: unknown | null; why: string | null }

async function askGemini(imageBase64: string): Promise<Asked> {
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
            { text: PHOTO_CHECK_PROMPT },
          ] }],
          safetySettings: safetySettings(false),
          generationConfig: { response_mime_type: 'application/json', temperature: 0, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`check-cook-photo: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return { reply: null, why: null }
      }
      const data = await res.json()
      const why = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason ?? null
      if (typeof why === 'string' && blockedVerdict(why)) return { reply: null, why }
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try { return { reply: JSON.parse(jsonPart(text)), why: null } } catch { console.warn(`check-cook-photo: ${model.id} gave invalid JSON`); continue }
    } catch (err) {
      console.warn(`check-cook-photo: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return { reply: null, why: null }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'unauthorized' })
  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return json(401, { error: 'unauthorized' })

  let body: { photoId?: unknown }
  try { body = await req.json() } catch { return fail(400, 'bad_request', AGAIN) }
  const photoId = typeof body.photoId === 'string' ? body.photoId : ''
  if (!/^[0-9a-f-]{36}$/i.test(photoId)) return fail(400, 'bad_request', AGAIN)

  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const { data: photo } = await db.from('recipe_cook_photos')
    .select('id, owner_id, thumb_path, check_status').eq('id', photoId).maybeSingle()
  if (!photo || photo.owner_id !== user.id) return fail(404, 'not_found', 'That photo is no longer there.')
  // Only a pending photo is judged; anything else keeps the status an earlier check or an admin gave it.
  if (photo.check_status !== 'pending') return json(200, { status: photo.check_status })

  const { data: file, error: fileError } = await db.storage.from(BUCKET).download(photo.thumb_path)
  if (fileError || !file) return fail(404, 'not_found', 'That photo is no longer there.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_THUMB_BYTES) return fail(422, 'bad_photo', "Couldn't read that photo.")

  const started = Date.now()
  const { reply, why } = await askGemini(toBase64(bytes))
  const verdict = photoVerdict(reply, why)
  if (verdict === 'unclear') {
    console.log(`check-cook-photo: unclear in ${Date.now() - started} ms`)
    return json(200, { status: 'pending' })
  }
  const status = verdict === 'ok' ? 'ok' : 'held'
  const { error: checkError } = await db.from('recipe_cook_photos')
    .update({ check_status: status }).eq('id', photoId).eq('check_status', 'pending')
  if (checkError) { console.error(`check-cook-photo: update failed — ${checkError.message}`); return fail(500, 'failed', AGAIN) }
  console.log(`check-cook-photo: ${verdict} in ${Date.now() - started} ms`)
  return json(200, { status })
})
