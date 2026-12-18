// Food map, phase F3 (docs/adr/0012 point 6): Gemini suggests the dish in a food photo from
// its thumbnail, without Google Search grounding; the owner picks one or types their own.
// Pure: used by the suggest-dish Edge Function and the app.

import { cleanText, isPlainText, tidyTyped } from './recipeOutput.ts'

export const MAX_DISH_SUGGESTIONS = 3
const MAX_NAME = 80
const MAX_CUISINE = 40
const MAX_COUNTRY = 60

export const MAX_PLATES = 6

export const DISH_PROMPT = `This is a photo of food. Find every separately served dish or drink in it, most prominent first, at most ${MAX_PLATES}. For each one (a plate), give the 3 most likely dishes it could be, most likely first.
Describe only the food. Do not describe or mention any people, faces, hands, places or text in the photo.
Reply with JSON only, exactly in this shape:
{"not_food": false, "content_ok": true, "personal_data": false, "plates": [{"dishes": [{"name": "dish name in English, as it is commonly known (e.g. Pad Thai, Bitterballen)", "cuisine": "the cuisine, e.g. Thai", "country": "the country the dish comes from, in English", "confidence": a number from 0 to 1}]}]}
If there is only one plate, "plates" has one entry. If there is no food or drink in the photo, reply {"not_food": true, "content_ok": true, "personal_data": false, "plates": []}.
Set "content_ok" to false if the photo shows nudity or sexual content, graphic violence or injury, or hateful symbols or text, whatever else is in it; otherwise true.
Set "personal_data" to true if the photo clearly shows an ID card, passport or driving licence, a bank card or payment card, a bill, letter or other document with a name, or a readable phone number, email address or home address. Faces and people alone do not count: do not set it for them. Otherwise false.`

/**
 * The prompt with the photo's place as a hint (F3 auto-tag, 1 Dec 2026): only the place name
 * already on the photo ("Bangkok, Thailand"), never coordinates. One line, no quotes, ≤120 chars.
 */
export function dishPrompt(place: string | null | undefined): string {
  const p = (typeof place === 'string' ? place : '').replace(/["\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!p) return DISH_PROMPT
  return `${DISH_PROMPT}\nHint: taken in or near ${p}. Use it only to tell apart dishes that look alike.`
}

export type Dish = { name: string; cuisine: string | null; country: string | null; confidence: number | null }

// Typed or pasted text: invisible characters dropped silently (docs/adr/0016).
const tidy = (v: unknown): string => (typeof v === 'string' ? tidyTyped(v) : '')
// Gemini's words, shown to everyone who may see the photo: cleaned like recipe text (docs/adr/0016).
const capped = (v: unknown, max: number): string | null => { const t = cleanText(v); return t && t.length <= max ? t : null }

// One plate's list of alternatives → up to 3 clean suggestions, most likely first.
function cleanDishes(list: unknown[]): Dish[] {
  const seen = new Set<string>()
  const out: Dish[] = []
  for (const item of list) {
    const d = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    const name = capped(d.name, MAX_NAME)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const c = typeof d.confidence === 'number' && Number.isFinite(d.confidence)
      ? Math.round(Math.min(1, Math.max(0, d.confidence)) * 100) / 100
      : null
    out.push({ name, cuisine: capped(d.cuisine, MAX_CUISINE), country: capped(d.country, MAX_COUNTRY), confidence: c })
  }
  return out
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (b.d.confidence ?? -1) - (a.d.confidence ?? -1) || a.i - b.i)
    .slice(0, MAX_DISH_SUGGESTIONS)
    .map(({ d }) => d)
}

/** Gemini's reply (old shape: `dishes` at the top) → up to 3 clean suggestions, most likely first; [] for no food or a broken reply. */
export function checkDishSuggestions(reply: unknown): Dish[] {
  const r = reply && typeof reply === 'object' ? (reply as Record<string, unknown>) : {}
  if (r.not_food === true || !Array.isArray(r.dishes)) return []
  return cleanDishes(r.dishes)
}

/**
 * Gemini's reply → one list of up to 3 clean alternatives per plate (docs/adr/0034), plates in the
 * order Gemini gave them (most prominent first), at most MAX_PLATES; a plate with no usable dish is
 * dropped. The old reply shape (`dishes` at the top) counts as a single plate. [] for no food or a
 * broken reply.
 */
export function checkDishPlates(reply: unknown): Dish[][] {
  const r = reply && typeof reply === 'object' ? (reply as Record<string, unknown>) : {}
  if (r.not_food === true) return []
  if (Array.isArray(r.plates)) {
    return r.plates
      .map((p) => {
        const plate = p && typeof p === 'object' ? (p as Record<string, unknown>) : {}
        return Array.isArray(plate.dishes) ? cleanDishes(plate.dishes) : []
      })
      .filter((dishes) => dishes.length > 0)
      .slice(0, MAX_PLATES)
  }
  if (Array.isArray(r.dishes)) {
    const dishes = cleanDishes(r.dishes)
    return dishes.length > 0 ? [dishes] : []
  }
  return []
}

export type PhotoDish = { position: number; name: string; cuisine: string | null; country: string | null; from: string | null }

/**
 * What a photo's dishes become when suggestions run (docs/adr/0034 point 6). `current` is the photo's
 * dishes now (plate 1 and the extra plates, with `from` 'ai', 'suggestion' or 'own'); `plates` is
 * checkDishPlates(). The owner's dishes (not 'ai') stay, in their order, and come first; the old AI
 * estimates are dropped; each plate's top alternative follows as a new AI estimate, skipping a dish
 * already in the list. At most MAX_PLATES in all, positions 1, 2, 3… with no gaps.
 */
export function planDishes(current: PhotoDish[], plates: Dish[][]): PhotoDish[] {
  const kept = [...current]
    .filter((d) => d.from !== 'ai')
    .sort((a, b) => a.position - b.position)
    .map((d) => ({ name: d.name, cuisine: d.cuisine ?? null, country: d.country ?? null, from: d.from }))
  const seen = new Set(kept.map((d) => d.name.toLowerCase()))
  const fresh: { name: string; cuisine: string | null; country: string | null; from: string | null }[] = []
  for (const plate of plates) {
    const top = plate[0]
    if (!top || seen.has(top.name.toLowerCase())) continue
    seen.add(top.name.toLowerCase())
    fresh.push({ name: top.name, cuisine: top.cuisine ?? null, country: top.country ?? null, from: 'ai' })
  }
  return [...kept, ...fresh].slice(0, MAX_PLATES).map((d, i) => ({ position: i + 1, ...d }))
}

export type DishPlan = { dishes: PhotoDish[]; suggestions: Dish[]; extraSuggestions: Dish[][] }

/**
 * What suggest-dish saves for a photo (docs/adr/0034): the photo's dishes (planDishes) and the
 * alternatives lined up with them. `suggestions` is plate 1's, `extraSuggestions[i]` belongs to
 * plate i + 2. An AI estimate gets the alternatives of the plate it came from. A dish the owner
 * chose or typed gets those of the plate that lists it, if any. When Gemini finds a single plate and
 * the photo already has a dish of the owner's, that plate is taken to be the owner's dish: its new
 * alternatives are offered for it and no second dish is added (so "Suggest again" on a one-plate
 * photo still offers other dishes to pick).
 */
export function dishPlan(current: PhotoDish[], plates: Dish[][]): DishPlan {
  if (plates.length === 1 && current.some((d) => d.from !== 'ai')) {
    const dishes = planDishes(current, [])
    return { dishes, suggestions: plates[0], extraSuggestions: dishes.slice(1).map((): Dish[] => []) }
  }
  const dishes = planDishes(current, plates)
  const claimed = new Set<Dish[]>()
  const lists: Dish[][] = dishes.map(() => [])
  dishes.forEach((d, i) => {
    if (d.from !== 'ai') return
    const plate = plates.find((p) => !claimed.has(p) && p[0]?.name.toLowerCase() === d.name.toLowerCase())
    if (plate) { claimed.add(plate); lists[i] = plate }
  })
  dishes.forEach((d, i) => {
    if (d.from === 'ai') return
    const plate = plates.find((p) => !claimed.has(p) && p.some((x) => x.name.toLowerCase() === d.name.toLowerCase()))
    if (plate) { claimed.add(plate); lists[i] = plate }
  })
  return { dishes, suggestions: lists[0] ?? [], extraSuggestions: lists.slice(1) }
}

/** A saved food_photo_dish_suggestions row → plates (plate 1 first), skipping any with no alternatives. */
export function platesFromSaved(row: unknown): Dish[][] {
  const r = row && typeof row === 'object' ? (row as Record<string, unknown>) : {}
  const lists = [r.suggestions, ...(Array.isArray(r.extra_suggestions) ? r.extra_suggestions : [])]
  return lists.filter((l): l is Dish[] => Array.isArray(l) && l.length > 0)
}

/** A picked or typed dish, tidied: { ok: true, name, cuisine, country } or { ok: false, message }. */
export function checkDishChoice(input: { name?: unknown; cuisine?: unknown; country?: unknown }):
  { ok: true; name: string; cuisine: string | null; country: string | null } | { ok: false; message: string } {
  const name = tidy(input?.name)
  const cuisine = tidy(input?.cuisine)
  const country = tidy(input?.country)
  if (!name) return { ok: false, message: 'Type the name of the dish.' }
  if (name.length > MAX_NAME) return { ok: false, message: `Keep the dish name under ${MAX_NAME} characters.` }
  if (cuisine.length > MAX_CUISINE) return { ok: false, message: `Keep the cuisine under ${MAX_CUISINE} characters.` }
  if (country.length > MAX_COUNTRY) return { ok: false, message: `Keep the country under ${MAX_COUNTRY} characters.` }
  if (![name, cuisine, country].every(isPlainText)) return { ok: false, message: 'Remove links and code from the dish.' }
  return { ok: true, name, cuisine: cuisine || null, country: country || null }
}

/** "Look up on TasteAtlas": a Google search limited to tasteatlas.com (built by the app; nothing is fetched from TasteAtlas). */
export function tasteAtlasLink(dishName: string): string {
  return `https://www.google.com/search?${new URLSearchParams({ q: `site:tasteatlas.com ${tidy(dishName)}` })}`
}
