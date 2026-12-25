// The cook page of a menu (docs/adr/0033): each recipe with its swap applied, steps scaled to the guests, the
// timeline as rows to show, and the ticks. Pure; tested in src/tests/cookPage.test.js. The page (src/components/CookPlan.jsx)
// only draws; prepPlan and cookTimeline (src/lib/cookPlan.js) do the planning.
import { applySwap, recipeDiet, swapLabel } from './proteinSwap'
import { computeScaleFactorFromServings, scaleStepText } from './scaling'
import { cookTimeline, parseClock, formatClock, normalizePrep } from './cookPlan'
import { checkGuests } from './menus'

/**
 * One recipe as the plan needs it: its swap applied (swap is a saved option row or null; mode 'all' or 'half').
 * → { id, name, course, servings, menu_servings, prep_time_minutes, cook_time_minutes, ingredients, steps }.
 * `menu_servings` is the dish's own number of servings on the menu (null = the menu's).
 */
export function cookRecipe({ recipe, ingredients, swap, mode, menuServings = null }) {
  const swapped = applySwap({
    ingredients: ingredients ?? [], steps: recipe?.steps ?? [], swap: swap ?? null, mode, diet: recipeDiet(recipe),
  })
  return {
    id: recipe.id,
    name: recipe.name ?? null,
    course: recipe.course ?? null,
    servings: recipe.servings ?? null,
    menu_servings: Number.isInteger(menuServings) ? menuServings : null,
    prep_time_minutes: recipe.prep_time_minutes ?? null,
    cook_time_minutes: recipe.cook_time_minutes ?? null,
    ingredients: swapped.ingredients ?? [],
    steps: swapped.steps ?? [],
  }
}

/** The recipe's steps with their amounts scaled from its own servings to `guests`; as written when it can't be scaled. */
export function cookSteps(recipe, guests, prefs) {
  const steps = recipe?.steps ?? []
  const factor = computeScaleFactorFromServings(guests, recipe?.servings)
  return factor == null ? [...steps] : steps.map((step) => scaleStepText(step, factor, prefs))
}

/** What a recipe is cooked with, in words ("All vegetarian – Tofu"), or null for the recipe as written. */
export function swapNote(swap, mode, recipe) {
  if (!swap || (mode !== 'all' && mode !== 'half')) return null
  const words = swapLabel(swap.direction, mode, recipeDiet(recipe))
  const title = typeof swap.title === 'string' ? swap.title.trim() : ''
  return title ? `${words} – ${title}` : words
}

/** The timeline for a serving time ("19:00") and optional times per course; null without a serving time. */
export function timelineFor(recipes, serveText, courseTexts) {
  const serve = parseClock(serveText)
  if (serve == null) return null
  const courseServe = {}
  for (const [course, text] of Object.entries(courseTexts ?? {})) {
    const minutes = parseClock(text)
    if (minutes != null) courseServe[course] = minutes
  }
  return cookTimeline(recipes, serve, courseServe)
}

const KIND_ORDER = { prep: 0, cook: 1, serve: 2 }

const joinNames = (names) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** A timeline as rows to show, in time order: { kind: prep | cook | serve, at: "17:30", text, dayBefore }. */
export function timelineRows(timeline) {
  if (!timeline) return { rows: [], unscheduled: [] }
  const rows = []
  if (timeline.prep) {
    rows.push({ time: timeline.prep.startAt, kind: 'prep', text: `Start the prep (about ${timeline.prep.minutes} min)` })
  }
  for (const s of timeline.starts) {
    rows.push({ time: s.startAt, kind: 'cook', text: `Start cooking ${s.name} (${s.minutes} min)` })
  }
  const serving = new Map()
  for (const s of timeline.starts) {
    if (!serving.has(s.serveAt)) serving.set(s.serveAt, [])
    serving.get(s.serveAt).push(s.name)
  }
  for (const [at, names] of serving) rows.push({ time: at, kind: 'serve', text: `Serve ${joinNames(names)}` })
  rows.sort((a, b) => a.time - b.time || KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
  return {
    rows: rows.map(({ time, kind, text }) => ({ kind, at: formatClock(time), text, dayBefore: time < 0 })),
    unscheduled: timeline.unscheduled.map((u) => u.name),
  }
}

/** The ticked ids with this one added, or taken off when it was there. */
export function toggleTick(ticked, id) {
  const list = ticked ?? []
  return list.includes(id) ? list.filter((t) => t !== id) : [...list, id]
}

/** How many of `ids` are ticked ({ done, total }); ticks for things no longer on the page do not count. */
export function tickProgress(ticked, ids) {
  const have = new Set(ticked ?? [])
  return { done: ids.filter((id) => have.has(id)).length, total: ids.length }
}

/** The ids of tick boxes: a prep line, a measure-out line, and a step of a recipe (by its place in the steps). */
export const tickIds = {
  prep: (line) => `prep:${normalizePrep(line.name)}|${normalizePrep(line.preparation)}`,
  measure: (line) => `measure:${normalizePrep(line.name)}`,
  step: (recipeId, index) => `step:${recipeId}:${index}`,
}

/**
 * The link page's cook answer (the shared-menu function's `recipes`: [{ n, course, recipe, swap: { index, mode } | null }])
 * as the same recipes the app builds, in menu order, each with the menu's chosen swap applied. The public recipe has no
 * id, so each gets "n<position>". A chosen option that is not in the recipe's list leaves the recipe as written.
 */
export function publicCookRecipes(entries) {
  return [...(entries ?? [])].sort((a, b) => a.n - b.n).map((entry) => {
    const recipe = entry.recipe ?? {}
    const option = entry.swap ? (recipe.swaps ?? [])[entry.swap.index] ?? null : null
    const mode = option ? entry.swap.mode : null
    const id = `n${entry.n}`
    const ingredients = (recipe.ingredients ?? []).map((ingredient, i) => ({ ...ingredient, display_order: i + 1 }))
    return {
      ...cookRecipe({ recipe: { ...recipe, id, course: entry.course ?? null }, ingredients, swap: option, mode, menuServings: entry.servings ?? null }),
      note: swapNote(option, mode, recipe),
    }
  })
}

/**
 * The number of servings one dish is cooked for in the plan: what was typed for it there (`overrides`, by recipe id, as
 * text), else its own number on the menu, else the plan's Serves number (`overall`).
 */
export function dishGuests(recipe, overrides, overall) {
  const typed = checkGuests(overrides?.[recipe?.id])
  if (typed.ok) return typed.guests
  const own = recipe?.menu_servings
  return Number.isInteger(own) && checkGuests(own).ok ? own : overall
}

/** { [recipe id]: servings } for every dish in the plan (see dishGuests). */
export function guestMap(recipes, overrides, overall) {
  return Object.fromEntries((recipes ?? []).map((r) => [r.id, dishGuests(r, overrides, overall)]))
}
