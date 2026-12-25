// Public data for a share link (docs/adr/0020). No login: deployed with --no-verify-jwt.
//
// POST { token } → { state: 'ok', recipe, shared_by, days_left } or { state: 'unavailable' }
//
// The token is the only thing that opens a recipe. A wrong, revoked or expired token, a recipe that is
// not ready (held, flagged, still being read) and a suspended owner all answer the same 404 with
// { state: 'unavailable' }. The recipe goes through publicRecipeView (a whitelist: no ids, files, uploader
// or other people; the one exception is shared_by, the sharer's first name for the join box) and the cover is a one-hour signed link. The recipe's saved swap options go with it (ADR 0029). Each address may open 60 links a minute.
// The Vercel function behind chat previews (ADR 0032) sends { token, purpose: 'preview' } and has its own limit (600 a minute).
// Logs hold no tokens, addresses or recipe names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import {
  RATE_LIMITS, PUBLIC_HEADERS, clientAddress, rateKey, isLinkToken, linkState, daysLeft, publicRecipeView, viewPurpose, sharerFirstName,
} from '../_shared/sharedRecipe.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const headers = {
  ...PUBLIC_HEADERS,
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey, x-client-info',
  'Content-Type': 'application/json',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
const unavailable = () => json(404, { state: 'unavailable' })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  let token: unknown
  let purpose: 'view' | 'preview' = 'view'
  try {
    const body = await req.json()
    token = body?.token
    purpose = viewPurpose(body?.purpose)
  } catch { return unavailable() }

  const { data: allowed, error: limitError } = await admin.rpc('hit_rate_limit', {
    p_key: rateKey(purpose, clientAddress(req.headers)),
    p_max: RATE_LIMITS[purpose].max,
    p_seconds: RATE_LIMITS[purpose].seconds,
  })
  if (limitError) { console.error('shared-recipe rate limit failed', limitError.message); return json(502, { error: 'failed' }) }
  if (allowed === false) return json(429, { error: 'too_many' })

  if (!isLinkToken(token)) return unavailable()

  const { data: link, error: linkError } = await admin.from('recipe_links')
    .select('recipe_id, created_by, expires_at, revoked_at').eq('token', token).maybeSingle()
  if (linkError) { console.error('shared-recipe link lookup failed', linkError.message); return json(502, { error: 'failed' }) }
  if (!link) return unavailable()

  const { data: recipe, error: recipeError } = await admin.from('recipes').select('*').eq('id', link.recipe_id).maybeSingle()
  if (recipeError) { console.error('shared-recipe recipe lookup failed', recipeError.message); return json(502, { error: 'failed' }) }

  let ownerSuspended = false
  if (recipe) {
    const { data: suspension } = await admin.from('suspensions').select('user_id').eq('user_id', recipe.uploaded_by).maybeSingle()
    ownerSuspended = !!suspension
  }

  const now = Date.now()
  if (linkState(link, recipe ? { status: recipe.status, owner_suspended: ownerSuspended } : null, now) !== 'ok') return unavailable()

  const { data: ingredients } = await admin.from('ingredients')
    .select('name, quantity, unit, preparation, display_order, weight_g, amount_estimated').eq('recipe_id', recipe.id)

  // The saved swap options (docs/adr/0029): only what exists, never asked from Gemini here. publicSwapOptions keeps
  // the whitelisted fields; no ids, batches or people reach the page.
  const { data: swaps, error: swapsError } = await admin.from('recipe_swaps')
    .select('direction, batch, position, title, summary, changes, steps_all, steps_half').eq('recipe_id', recipe.id)
  if (swapsError) console.error('shared-recipe swaps lookup failed', swapsError.message)

  // An edited copy has no cover of its own; it shows the cover of the recipe it was copied from.
  let coverPath: string | null = recipe.cover_path ?? null
  if (!coverPath && recipe.copied_from) {
    const { data: original } = await admin.from('recipes').select('cover_path').eq('id', recipe.copied_from).maybeSingle()
    coverPath = original?.cover_path ?? null
  }
  let coverUrl: string | null = null
  if (coverPath) {
    const { data: signed } = await admin.storage.from('recipe-pdfs').createSignedUrl(coverPath, 3600)
    coverUrl = signed?.signedUrl ?? null
  }

  // The sharer's first name, for the join box on the page (not needed for chat previews).
  let sharedBy: string | null = null
  if (purpose === 'view') {
    const { data: sharer } = await admin.from('profiles').select('display_name').eq('id', link.created_by).maybeSingle()
    sharedBy = sharerFirstName(sharer?.display_name)
  }

  return json(200, { state: 'ok', recipe: publicRecipeView(recipe, ingredients, coverUrl, swaps), shared_by: sharedBy, days_left: daysLeft(link.expires_at, now) })
})
