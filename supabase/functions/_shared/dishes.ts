// Food map, phase F3 (docs/adr/0012 point 6): Gemini suggests the dish in a food photo from
// its thumbnail, without Google Search grounding; the owner picks one or types their own.
// Pure: used by the suggest-dish Edge Function and the app.

import { cleanText, isPlainText, tidyTyped } from './recipeOutput.ts'

export const MAX_DISH_SUGGESTIONS = 3
const MAX_NAME = 80
const MAX_CUISINE = 40
const MAX_COUNTRY = 60

export const DISH_PROMPT = `This is a photo of food. Identify the dish and give the 3 most likely dishes it could be, most likely first.
Describe only the food. Do not describe or mention any people, faces, hands, places or text in the photo.
Reply with JSON only, exactly in this shape:
{"not_food": false, "content_ok": true, "personal_data": false, "dishes": [{"name": "dish name in English, as it is commonly known (e.g. Pad Thai, Bitterballen)", "cuisine": "the cuisine, e.g. Thai", "country": "the country the dish comes from, in English", "confidence": a number from 0 to 1}]}
If there is no food or drink in the photo, reply {"not_food": true, "content_ok": true, "personal_data": false, "dishes": []}.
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

/** Gemini's reply → up to 3 clean suggestions, most likely first; [] for no food or a broken reply. */
export function checkDishSuggestions(reply: unknown): Dish[] {
  const r = reply && typeof reply === 'object' ? (reply as Record<string, unknown>) : {}
  if (r.not_food === true || !Array.isArray(r.dishes)) return []
  const seen = new Set<string>()
  const out: Dish[] = []
  for (const item of r.dishes) {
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
