// Gemini's recipe reply is untrusted input (docs/adr/0016): it comes from reading a PDF, page or
// photos someone uploaded, which may carry instructions aimed at the model. Nothing it returns is
// stored before it passes through here. Pure, no I/O; tested in src/tests/recipeOutput.test.js.
//
// cleanParsedRecipe(raw)        → { ok: true, recipe } with known fields only, within limits, with
//                                 links, markup and invisible characters removed from every text
//                                 field; or { ok: false, reason: 'gemini_invalid_schema' }.
// cleanOriginalName(raw, name)  the title as the source wrote it, when it is in another language than the
//                                 English name; null when there is none or it says the same.
// cleanRomanized(raw, original)  how an original name in another script sounds, in Latin letters.
// cleanText(raw)                one text field cleaned the same way (cookbook titles, swaps, dishes).
// tidyTyped(raw)                text people typed or pasted, with invisible characters silently removed.
// isPlainText(text)             whether text people typed is free of links, markup and hidden
//                               characters; the database checks the same on those columns.
// escapeLike(text)              text for an ilike pattern that matches only itself.
// sameSiteImage(image, page)    an image address Gemini reported, kept only on the page's own site.

import { cleanCourse } from './courses.ts'
import { settleDiet } from './diets.ts'

export const RECIPE_LIMITS = {
  name: 120,
  shortText: 100, // source, cuisine, ingredient name / canonical name / unit / preparation
  tag: 40,
  tags: 15,
  steps: 40,
  step: 1500,
  ingredients: 80,
  minutes: 1440,
  servings: 50,
  quantity: 100_000,
  weight_g: 50_000, // estimated grams for one ingredient line
} as const

const DIFFICULTIES = ['Easy', 'Medium', 'Hard']
const PROTEINS = ['Chicken', 'Beef', 'Pork', 'Turkey', 'Seafood', 'Vegetarian', 'Other']

export interface CleanIngredient {
  name: string
  canonical_name: string | null
  quantity: number | null
  unit: string | null
  preparation: string | null
  display_order: number
  weight_g: number | null
  /** Only set (true) for a video recipe's amount that was guessed from what the video shows (ADR 0036). */
  amount_estimated?: boolean
}

export interface CleanRecipe {
  name: string
  original_name: string | null
  original_name_romanized: string | null
  source_name: string | null
  cook_time_minutes: number | null
  prep_time_minutes: number | null
  servings: number | null
  difficulty: string | null
  cuisine: string | null
  protein_source: string | null
  course: string | null
  diet: string | null
  nutrition_printed: Record<string, unknown> | null
  nutrition_estimate: Record<string, unknown> | null
  tags: string[]
  steps: string[]
  ingredients: CleanIngredient[]
}

export type CleanResult = { ok: true; recipe: CleanRecipe } | { ok: false; reason: 'gemini_invalid_schema' }

// Control characters (tab, newline and carriage return become spaces later), text-direction
// marks and overrides, zero-width space and byte-order mark.
// deno-lint-ignore no-control-regex
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​‎‏‪-‮⁦-⁩﻿]/g
const SCRIPT_OR_STYLE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
const HTML_COMMENT = /<!--[\s\S]*?(?:-->|$)/g
const TAG = /<\/?[a-z][^<>]*>/gi
// A < left over that would still start a tag or comment ("Fish <b"); "< 5 minutes" stays.
const STRAY_TAG_START = /<+(?=[a-z/!])/gi
// A link runs to the next space or markup character; the punctuation that ends a sentence
// after it is given back below. Schemes need something after the colon ("data: per serving").
const LINK = /https?:\/\/[^\s<>"]*|\bwww\.[^\s<>"]*|\b(?:javascript|vbscript|data):[^\s<>"]+/gi
// What isPlainText refuses. The database checks the same pattern on columns people can type
// into (migration 20261206000006): keep the two in step.
// deno-lint-ignore no-control-regex
const NOT_PLAIN = /https?:\/\/|\bwww\.|\b(?:javascript|vbscript|data):\S|<[a-z/!]|[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​‎‏‪-‮⁦-⁩﻿]/i
const TRAILING = /[.,;:!?'"\]}]/

// Punctuation after a link stays: "(recipe at https://x.example/d)." → "(recipe at )."
// A closing bracket belongs to the link only when the link opened one: javascript:alert(1).
function removeLink(match: string): string {
  let url = match
  let tail = ''
  for (;;) {
    const last = url.slice(-1)
    const unbalanced = last === ')' && url.split('(').length < url.split(')').length
    if (!last || !(TRAILING.test(last) || unbalanced)) break
    tail = last + tail
    url = url.slice(0, -1)
  }
  return tail
}

/** Plain, single-line text without links or markup; null when nothing is left or raw isn't text. */
export function cleanText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw
    .replace(INVISIBLE, ' ')
    .replace(SCRIPT_OR_STYLE, '')
    .replace(HTML_COMMENT, '')
    .replace(TAG, '')
    .replace(STRAY_TAG_START, '')
    .replace(LINK, removeLink)
    .replace(/\s+/g, ' ')
    .trim()
  return text || null
}

/**
 * Text people typed or pasted, tidied silently: invisible characters (often carried in from
 * websites or Word) removed, any run of spaces, tabs, line breaks or non-breaking spaces made one
 * space, ends trimmed. What people can see is left alone, so links and markup still reach
 * isPlainText and get a message. Numbers become text; anything else is empty.
 */
export function tidyTyped(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return ''
  return String(raw).replace(INVISIBLE, '').replace(/\s+/g, ' ').trim()
}

/**
 * True when text people typed has no links, markup or hidden characters (ADR 0016 rule 7).
 * Typed text is refused with a message rather than cleaned; no text at all is fine.
 */
export function isPlainText(text: unknown): boolean {
  return text == null || (typeof text === 'string' && !NOT_PLAIN.test(text))
}

/** Clean text no longer than max, else null. */
function shortText(raw: unknown, max: number = RECIPE_LIMITS.shortText): string | null {
  const text = cleanText(raw)
  return text && text.length <= max ? text : null
}

const FRACTIONS: Record<string, number> = {
  '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
}

/**
 * A number, or text that is only an amount: "25", " 1.5 ", "1,5", "1/2", "1 1/2", "½", "1½",
 * "1 ¾" (the same forms the edit form reads, src/lib/recipeEdit.js parseQuantity). Else null.
 */
function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  const t = raw.trim().replace(',', '.')
  let m = t.match(/^\d+(?:\.\d+)?$/)
  if (m) return Number(t)
  m = t.match(/^(?:(\d+)\s*)?([¼½¾⅓⅔⅛⅜⅝⅞])$/)
  if (m) return (m[1] ? Number(m[1]) : 0) + FRACTIONS[m[2]]
  m = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/)
  if (m && Number(m[3]) > 0) return (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3])
  return null
}

function wholeNumber(raw: unknown, min: number, max: number): number | null {
  const n = toNumber(raw)
  if (n === null) return null
  const rounded = Math.round(n)
  return rounded >= min && rounded <= max ? rounded : null
}

function oneOf(raw: unknown, allowed: string[]): string | null {
  if (typeof raw !== 'string') return null
  const wanted = raw.trim().toLowerCase()
  return allowed.find((v) => v.toLowerCase() === wanted) ?? null
}

// Capitals, accents, spaces and punctuation do not make two titles different; letters of any script do.
export function titleKey(text: string): string {
  return text.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
}

// A title that gives both names, one of them in brackets at the end: "Seco de pollo {Ecuadorian chicken stew}".
const BRACKETED = /^(.*?)\s*[({\[]([^(){}\[\]]+)[)}\]]$/

/**
 * The recipe's title in the source's own language (소고기 비빔밥), shown under the English name. Null when there is
 * none, when it says the same as the English name, or when it is longer than a name may be. Of a title that gives both
 * names, only the part that is not the English name is kept, without the brackets.
 */
export function cleanOriginalName(raw: unknown, name: string): string | null {
  let text = shortText(typeof raw === 'string' ? raw.replace(/\*/g, '') : raw, RECIPE_LIMITS.name)
  const both = text?.match(BRACKETED)
  if (both) text = (!both[1] || titleKey(both[1]) === titleKey(name) ? both[2] : both[1]).trim()
  if (!text) return null
  const key = titleKey(text)
  if (!key || ['null', 'none', 'na'].includes(key) || key === titleKey(name)) return null
  return text
}

// A letter of a script other than Latin (Thai, Korean, Chinese, Greek…); accented Latin letters don't count.
const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u

/** True when a name has letters most readers of English can't sound out. */
export function needsRomanized(name: string | null | undefined): boolean {
  return OTHER_SCRIPT.test(name ?? '')
}

/** How the original name sounds, in Latin letters (แกงป่า → kaeng pa); null when it needs none or the text is unusable. */
export function cleanRomanized(raw: unknown, original: string | null): string | null {
  if (!needsRomanized(original)) return null
  const text = shortText(raw, RECIPE_LIMITS.name)?.replace(/^\((.*)\)$/, '$1').trim()
  if (!text || OTHER_SCRIPT.test(text) || ['', 'null', 'none', 'na'].includes(titleKey(text))) return null
  return text
}

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const invalid = { ok: false, reason: 'gemini_invalid_schema' } as const

export function cleanParsedRecipe(raw: unknown): CleanResult {
  if (!isObject(raw)) return invalid

  // Asterisks are markdown left-overs, and a wildcard in the API's like/ilike filters.
  const name = cleanText(typeof raw.name === 'string' ? raw.name.replace(/\*/g, '') : raw.name)
  if (!name || name.length > RECIPE_LIMITS.name) return invalid

  const steps: string[] = []
  for (const step of Array.isArray(raw.steps) ? raw.steps : []) {
    const text = cleanText(step)
    if (!text) continue
    if (text.length > RECIPE_LIMITS.step) return invalid
    steps.push(text)
  }
  if (steps.length > RECIPE_LIMITS.steps) return invalid

  if (!Array.isArray(raw.ingredients)) return invalid
  const ingredients: CleanIngredient[] = []
  for (const item of raw.ingredients) {
    if (!isObject(item)) continue
    const ingName = cleanText(item.name)
    if (!ingName) continue
    if (ingName.length > RECIPE_LIMITS.shortText) return invalid
    const quantity = toNumber(item.quantity)
    const weight = toNumber(item.weight_g)
    const order = item.display_order
    ingredients.push({
      name: ingName,
      canonical_name: shortText(item.canonical_name),
      quantity: quantity !== null && quantity >= 0 && quantity <= RECIPE_LIMITS.quantity ? quantity : null,
      unit: shortText(item.unit),
      preparation: shortText(item.preparation),
      display_order: typeof order === 'number' && Number.isInteger(order) && order > 0 ? order : ingredients.length + 1,
      weight_g: weight !== null && weight > 0 && weight <= RECIPE_LIMITS.weight_g ? weight : null,
      ...(item.amount_estimated === true && quantity !== null && quantity >= 0 && quantity <= RECIPE_LIMITS.quantity ? { amount_estimated: true } : {}),
    })
  }
  if (ingredients.length === 0 || ingredients.length > RECIPE_LIMITS.ingredients) return invalid

  const tags: string[] = []
  const seen = new Set<string>()
  for (const tag of Array.isArray(raw.tags) ? raw.tags : []) {
    const text = shortText(tag, RECIPE_LIMITS.tag)
    if (!text || seen.has(text.toLowerCase())) continue
    seen.add(text.toLowerCase())
    tags.push(text)
    if (tags.length === RECIPE_LIMITS.tags) break
  }

  const protein_source = oneOf(raw.protein_source, PROTEINS)
  // Not when the recipe was only written in that language: a Dutch card for an Indian dish.
  const original_name = raw.title_in_dish_language === false ? null : cleanOriginalName(raw.original_name, name)
  return {
    ok: true,
    recipe: {
      name,
      original_name,
      original_name_romanized: cleanRomanized(raw.original_name_romanized, original_name),
      source_name: shortText(raw.source_name),
      cook_time_minutes: wholeNumber(raw.cook_time_minutes, 0, RECIPE_LIMITS.minutes),
      prep_time_minutes: wholeNumber(raw.prep_time_minutes, 0, RECIPE_LIMITS.minutes),
      servings: wholeNumber(raw.servings, 1, RECIPE_LIMITS.servings),
      difficulty: oneOf(raw.difficulty, DIFFICULTIES),
      cuisine: shortText(raw.cuisine),
      protein_source,
      course: cleanCourse(raw.course),
      diet: settleDiet(raw.diet, protein_source),
      // Checked number by number by mergeNutrition in parse-recipe.
      nutrition_printed: isObject(raw.nutrition_printed) ? raw.nutrition_printed : null,
      nutrition_estimate: isObject(raw.nutrition_estimate) ? raw.nutrition_estimate : null,
      tags,
      steps,
      ingredients,
    },
  }
}

/** Escapes \ % and _ so an ilike pattern matches the text itself (Postgres' default escape is \). */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&')
}

// Endings where the site name is the third label from the right (cooking.co.uk).
const TWO_PART_ENDINGS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'co.za',
  'com.br', 'com.mx', 'co.in', 'com.sg', 'com.tr', 'co.kr', 'com.ar',
])

function siteOf(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, '').split('.')
  const parts = TWO_PART_ENDINGS.has(labels.slice(-2).join('.')) ? 3 : 2
  return labels.slice(-parts).join('.')
}

/** The https image address (relative ones resolved against the page) if it is on the page's site, else null. */
export function sameSiteImage(image: unknown, page: unknown): string | null {
  if (typeof image !== 'string' || typeof page !== 'string') return null
  try {
    const pageUrl = new URL(page)
    const imageUrl = new URL(image, pageUrl)
    if (imageUrl.protocol !== 'https:') return null
    return siteOf(imageUrl.hostname) === siteOf(pageUrl.hostname) ? imageUrl.href : null
  } catch {
    return null
  }
}
