// Public data for a menu link (docs/adr/0031). No login: deployed with --no-verify-jwt.
//
// POST { token }          → { state: 'ok', menu, days_left } or { state: 'unavailable' }
// POST { token, item: n } → { state: 'ok', menu: { name, guests }, recipe, days_left } for the recipe at position n
//
// The token is the only thing that opens a menu. A wrong, stopped or ended token, and a menu with no recipe left to
// show (held, removed, owner suspended), all answer the same 404 with { state: 'unavailable' }. The menu goes
// through publicMenuView and each recipe through publicRecipeView (whitelists: no ids, files, household, uploader or
// other people); covers are one-hour signed links. A visitor can only open the recipes on this menu, by position.
// Each address may open 60 pages a minute (the same limit as recipe links). The Vercel function behind chat previews
// (ADR 0032) sends { token, purpose: 'preview' } and has its own limit (600 a minute), since Supabase sees all of its
// calls from Vercel's addresses. Logs hold no tokens, addresses or names.

import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'
import {
  RATE_LIMITS, PUBLIC_HEADERS, clientAddress, rateKey, isLinkToken, daysLeft, publicRecipeView, viewPurpose,
} from '../_shared/sharedRecipe.ts'
import { publicMenuView, menuLinkState } from '../_shared/sharedMenu.ts'
import { visibleMenuEntries, coverUrls } from '../_shared/menuData.ts'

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
  let item: unknown
  let purpose: 'view' | 'preview' = 'view'
  try { const body = await req.json(); token = body?.token; item = body?.item; purpose = viewPurpose(body?.purpose) } catch { /* no body: the token check below answers */ }

  const { data: allowed, error: limitError } = await admin.rpc('hit_rate_limit', {
    p_key: rateKey(purpose, clientAddress(req.headers)),
    p_max: RATE_LIMITS[purpose].max,
    p_seconds: RATE_LIMITS[purpose].seconds,
  })
  if (limitError) { console.error('shared-menu rate limit failed', limitError.message); return json(502, { error: 'failed' }) }
  if (allowed === false) return json(429, { error: 'too_many' })
  if (!isLinkToken(token)) return unavailable()

  const { data: link, error: linkError } = await admin.from('menu_links')
    .select('menu_id, expires_at, revoked_at').eq('token', token).maybeSingle()
  if (linkError) { console.error('shared-menu link lookup failed', linkError.message); return json(502, { error: 'failed' }) }
  if (!link) return unavailable()

  const { data: menu, error: menuError } = await admin.from('menus').select('name, note, guests').eq('id', link.menu_id).maybeSingle()
  if (menuError) { console.error('shared-menu menu lookup failed', menuError.message); return json(502, { error: 'failed' }) }
  if (!menu) return unavailable()

  const visible = await visibleMenuEntries(admin, link.menu_id)
  const now = Date.now()
  if (menuLinkState(link, visible.length, now) !== 'ok') return unavailable()
  const left = daysLeft(link.expires_at, now)

  // One recipe of the menu, by its position on the menu.
  if (item !== undefined && item !== null) {
    const entry = Number.isInteger(item) ? visible.find((e) => e.position === item) : undefined
    if (!entry) return unavailable()
    const recipe = entry.recipe
    const { data: ingredients } = await admin.from('ingredients')
      .select('name, quantity, unit, preparation, display_order, weight_g').eq('recipe_id', recipe.id)
    const { data: swaps, error: swapsError } = await admin.from('recipe_swaps')
      .select('direction, batch, position, title, summary, changes, steps_all, steps_half').eq('recipe_id', recipe.id)
    if (swapsError) console.error('shared-menu swaps lookup failed', swapsError.message)
    const covers = await coverUrls(admin, [recipe])
    const { name, guests } = publicMenuView(menu, [])
    return json(200, {
      state: 'ok',
      menu: { name, guests },
      recipe: publicRecipeView(recipe, ingredients, covers.get(recipe.id) ?? null, swaps),
      days_left: left,
    })
  }

  // The menu page.
  const covers = await coverUrls(admin, visible.map((e) => e.recipe))
  const items = visible.map((e) => ({ position: e.position, course: e.course, recipe: e.recipe, coverUrl: covers.get(e.recipe.id) ?? null }))
  return json(200, { state: 'ok', menu: publicMenuView(menu, items), days_left: left })
})
