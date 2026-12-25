// Public data for a menu link (docs/adr/0031). No login: deployed with --no-verify-jwt.
//
// POST { token }          → { state: 'ok', menu, days_left } or { state: 'unavailable' }
// POST { token, item: n } → { state: 'ok', menu: { name, guests }, recipe, swap, servings, days_left } for the recipe at position n
//                           (`servings` is the dish's own number on the menu, or null = the menu's guests)
// POST { token, cook: true } → { state: 'ok', menu: { name, guests }, recipes: [{ n, course, recipe, swap, servings }], days_left }
//                              every recipe for the cook page (docs/adr/0033), at most 30, no covers
// `swap` is the option the menu chose for that recipe, as { index, mode } into recipe.swaps, or null for as written.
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
  RATE_LIMITS, PUBLIC_HEADERS, clientAddress, rateKey, isLinkToken, daysLeft, publicRecipeView, viewPurpose, sharerFirstName,
} from '../_shared/sharedRecipe.ts'
import { publicMenuView, menuLinkState, publicMenuRecipe, publicCookView, MAX_COOK_RECIPES } from '../_shared/sharedMenu.ts'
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
  let cook = false
  let purpose: 'view' | 'preview' = 'view'
  try { const body = await req.json(); token = body?.token; item = body?.item; cook = body?.cook === true; purpose = viewPurpose(body?.purpose) } catch { /* no body: the token check below answers */ }

  const { data: allowed, error: limitError } = await admin.rpc('hit_rate_limit', {
    p_key: rateKey(purpose, clientAddress(req.headers)),
    p_max: RATE_LIMITS[purpose].max,
    p_seconds: RATE_LIMITS[purpose].seconds,
  })
  if (limitError) { console.error('shared-menu rate limit failed', limitError.message); return json(502, { error: 'failed' }) }
  if (allowed === false) return json(429, { error: 'too_many' })
  if (!isLinkToken(token)) return unavailable()

  const { data: link, error: linkError } = await admin.from('menu_links')
    .select('menu_id, created_by, expires_at, revoked_at').eq('token', token).maybeSingle()
  if (linkError) { console.error('shared-menu link lookup failed', linkError.message); return json(502, { error: 'failed' }) }
  if (!link) return unavailable()

  const { data: menu, error: menuError } = await admin.from('menus').select('name, note, guests').eq('id', link.menu_id).maybeSingle()
  if (menuError) { console.error('shared-menu menu lookup failed', menuError.message); return json(502, { error: 'failed' }) }
  if (!menu) return unavailable()

  const visible = await visibleMenuEntries(admin, link.menu_id)
  const now = Date.now()
  if (menuLinkState(link, visible.length, now) !== 'ok') return unavailable()
  const left = daysLeft(link.expires_at, now)

  // The sharer's first name, for the join box on the page (not needed for chat previews).
  let sharedBy: string | null = null
  if (purpose === 'view') {
    const { data: sharer } = await admin.from('profiles').select('display_name').eq('id', link.created_by).maybeSingle()
    sharedBy = sharerFirstName(sharer?.display_name)
  }

  // One recipe of the menu, by its position on the menu.
  if (item !== undefined && item !== null) {
    const entry = Number.isInteger(item) ? visible.find((e) => e.position === item) : undefined
    if (!entry) return unavailable()
    const recipe = entry.recipe
    const { data: ingredients } = await admin.from('ingredients')
      .select('name, quantity, unit, preparation, display_order, weight_g').eq('recipe_id', recipe.id)
    const { data: swaps, error: swapsError } = await admin.from('recipe_swaps')
      .select('id, direction, batch, position, title, summary, changes, steps_all, steps_half').eq('recipe_id', recipe.id)
    if (swapsError) console.error('shared-menu swaps lookup failed', swapsError.message)
    const covers = await coverUrls(admin, [recipe])
    const { name, guests } = publicMenuView(menu, [])
    const shown = publicMenuRecipe({
      position: entry.position, course: entry.course, recipe, ingredients, swapRows: swaps, choice: entry, coverUrl: covers.get(recipe.id) ?? null,
    })
    return json(200, { state: 'ok', menu: { name, guests }, recipe: shown.recipe, swap: shown.swap, servings: shown.servings, shared_by: sharedBy, days_left: left })
  }

  // Every recipe, for the cook page: no covers, and one lookup of ingredients and swaps for all of them.
  if (cook) {
    const entries = visible.slice(0, MAX_COOK_RECIPES)
    const ids = entries.map((e) => e.recipe.id)
    const { data: ingredients, error: ingredientsError } = await admin.from('ingredients')
      .select('recipe_id, name, quantity, unit, preparation, display_order, weight_g').in('recipe_id', ids)
    if (ingredientsError) { console.error('shared-menu ingredients lookup failed', ingredientsError.message); return json(502, { error: 'failed' }) }
    const { data: swaps, error: swapsError } = await admin.from('recipe_swaps')
      .select('id, recipe_id, direction, batch, position, title, summary, changes, steps_all, steps_half').in('recipe_id', ids)
    if (swapsError) console.error('shared-menu swaps lookup failed', swapsError.message)
    const recipes = entries.map((e) => publicMenuRecipe({
      position: e.position,
      course: e.course,
      recipe: e.recipe,
      ingredients: (ingredients ?? []).filter((i: { recipe_id: string }) => i.recipe_id === e.recipe.id),
      swapRows: (swaps ?? []).filter((s: { recipe_id: string }) => s.recipe_id === e.recipe.id),
      choice: e,
    }))
    return json(200, { state: 'ok', ...publicCookView(menu, recipes), shared_by: sharedBy, days_left: left })
  }

  // The menu page.
  const covers = await coverUrls(admin, visible.map((e) => e.recipe))
  const items = visible.map((e) => ({ position: e.position, course: e.course, recipe: e.recipe, coverUrl: covers.get(e.recipe.id) ?? null }))
  return json(200, { state: 'ok', menu: publicMenuView(menu, items), shared_by: sharedBy, days_left: left })
})
