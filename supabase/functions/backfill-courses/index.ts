// Sets the course of recipes that have none (docs/adr/0018): the one-off backfill for recipes added
// before courses existed. Admins only.
//
// POST {} → { updated, remaining }
//
// Takes up to COURSE_BATCH ready recipes with no course, sends Gemini each one's name and first
// ingredients (nothing about people), and stores the courses it gives that are valid. A recipe Gemini
// could not place is left empty, so `remaining` can stay above zero; the app stops when a call
// updates nothing. Logs hold counts only, never recipe names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import { COURSE_BATCH, backfillPrompt, parseCourseBatch } from '../_shared/courses.ts'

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
        console.warn(`backfill-courses: Gemini ${model.id} status ${res.status}`)
        if (res.status >= 500 || res.status === 429) continue
        return {}
      }
      const data = await res.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      try {
        const courses = parseCourseBatch(JSON.parse(listPart(text)), ids)
        if (Object.keys(courses).length > 0) return courses
      } catch { console.warn(`backfill-courses: ${model.id} gave invalid JSON`) }
    } catch (err) {
      console.warn(`backfill-courses: Gemini ${model.id} failed (${(err as Error)?.name})`)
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
    .select('id, name, ingredients(name, display_order)')
    .eq('status', 'ready').is('course', null).order('created_at').limit(COURSE_BATCH)
  if (error) { console.error('backfill-courses read failed', error.message); return json(502, { error: 'failed' }) }

  const items = (rows ?? []).map((r: { id: string; name: string | null; ingredients: { name: string; display_order: number | null }[] | null }) => ({
    id: r.id,
    name: r.name ?? '',
    ingredients: [...(r.ingredients ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)).map((i) => i.name),
  })).filter((it) => it.name)

  let updated = 0
  if (items.length > 0) {
    const courses = await askGemini(backfillPrompt(items), items.map((it) => it.id))
    for (const [id, course] of Object.entries(courses)) {
      const { error: updateError } = await db.from('recipes').update({ course }).eq('id', id).is('course', null)
      if (updateError) console.error('backfill-courses update failed', updateError.message)
      else updated++
    }
  }

  const { count } = await db.from('recipes').select('id', { count: 'exact', head: true }).eq('status', 'ready').is('course', null)
  console.log(`backfill-courses: asked ${items.length}, updated ${updated}, remaining ${count ?? '?'}`)
  return json(200, { updated, remaining: count ?? 0 })
})
