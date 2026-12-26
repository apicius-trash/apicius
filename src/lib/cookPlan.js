// Cooking a whole menu (docs/adr/0033): the combined prep list and the timeline. Pure: no I/O; tested in
// src/tests/cookPlan.test.js. The page applies protein swaps (applySwap) before calling these.
import { mergeIngredients, groupSameIngredient } from './ingredientMerge'
import { AISLES, aisleFor } from './aisles'

/** A prep note compared the way people write it: lowercase, single spaces; '' when there is none. */
export function normalizePrep(text) {
  return typeof text === 'string' ? text.trim().replace(/\s+/g, ' ').toLowerCase() : ''
}

const aisleRank = (name) => AISLES.indexOf(aisleFor(name))

// `guests` is one number for every recipe, or { [recipe id]: number }; a recipe missing from the map is not scaled.
const guestsFor = (guests, recipe) => (typeof guests === 'number' ? guests : (guests?.[recipe.id] ?? recipe.servings))

// One merged line per ingredient for the ingredients of every recipe that have exactly this prep note.
function linesFor(recipes, guests, prep, prefs) {
  const selections = recipes.map(r => ({ recipe_id: r.id, servings: guestsFor(guests, r) }))
  const ingredientsMap = Object.fromEntries(recipes.map(r => [
    r.id, (r.ingredients ?? []).filter(i => normalizePrep(i.preparation) === prep),
  ]))
  const recipesMap = Object.fromEntries(recipes.map(r => [r.id, { id: r.id, name: r.name, servings: r.servings }]))
  const merged = mergeIngredients(selections, ingredientsMap, recipesMap, prefs)
  return groupSameIngredient(merged).map(group => {
    const from = []
    for (const item of group.items) {
      for (const c of item.contributions) {
        const amount = c.scaledQty != null ? groupSameIngredient([{ name: group.name, computedQty: c.scaledQty, unit: item.unit }])[0].amountText : null
        const seen = from.find(f => f.recipeName === c.recipeName)
        if (seen) seen.amountText = [seen.amountText, amount].filter(Boolean).join(' + ') || null
        else from.push({ recipeName: c.recipeName, amountText: amount })
      }
    }
    return { name: group.name, amountText: group.amountText, from }
  })
}

/** "(All-Purpose Gravy)" or "(Mashed Potatoes, Green Beans)": the recipes a prep or measure line is for, once each; '' when none has a name. */
export function fromRecipes(from) {
  const names = []
  for (const f of from ?? []) {
    const name = typeof f?.recipeName === 'string' ? f.recipeName.trim() : ''
    if (name && !names.includes(name)) names.push(name)
  }
  return names.length ? `(${names.join(', ')})` : ''
}

const byAisleThenName = (a, b) => aisleRank(a.name) - aisleRank(b.name) || a.name.localeCompare(b.name)

/**
 * The prep list for a menu, scaled to `guests` (one number, or a number per recipe id). recipes: [{ id, name, servings, ingredients: [{ name, quantity, unit,
 * preparation }] }] (swaps already applied). → { prep, measure }: `prep` has one line per ingredient and prep note
 * ("Onion", "finely diced", "8", from each recipe), `measure` one line per ingredient with no prep note.
 * Both are in shopping-aisle order. Different wordings of a prep note stay separate lines.
 */
export function prepPlan(recipes, guests, prefs = null) {
  const list = recipes ?? []
  const notes = new Map() // normalized note → the first wording seen
  for (const r of list) {
    for (const i of r.ingredients ?? []) {
      const key = normalizePrep(i.preparation)
      if (key && !notes.has(key)) notes.set(key, i.preparation.trim())
    }
  }
  const prep = [...notes].flatMap(([key, wording]) =>
    linesFor(list, guests, key, prefs).map(line => ({ ...line, preparation: wording })))
  return {
    prep: prep.sort(byAisleThenName),
    measure: linesFor(list, guests, '', prefs).map(line => ({ ...line, preparation: null })).sort(byAisleThenName),
  }
}

/** "18:30" or "7:05" → minutes after midnight; null for anything else. */
export function parseClock(text) {
  const match = typeof text === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(text.trim()) : null
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null
}

/** Minutes after midnight → "07:05"; past midnight in either direction wraps ("-30" → "23:30"). */
export function formatClock(minutes) {
  const day = ((Math.round(minutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`
}

const usable = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0

/**
 * When to start. recipes: [{ id, name, course, prep_time_minutes, cook_time_minutes }]; `serve` and the values of
 * `courseServe` (by course name, optional) are minutes after midnight. Each recipe starts its cooking
 * `cook_time_minutes` before it is served; one prep block (the recipes' prep times added up, one cook) ends when the
 * first cooking starts. → { starts, prep, unscheduled }: `starts` by start time, `prep` { startAt, endAt, minutes }
 * or null, `unscheduled` the recipes with no cook time. Times can be negative (the day before).
 */
export function cookTimeline(recipes, serve, courseServe = {}) {
  const list = recipes ?? []
  const starts = list.filter(r => usable(r.cook_time_minutes)).map(r => {
    const serveAt = courseServe?.[r.course] ?? serve
    return { recipe_id: r.id, name: r.name, startAt: serveAt - r.cook_time_minutes, serveAt, minutes: r.cook_time_minutes }
  }).sort((a, b) => a.startAt - b.startAt || a.name.localeCompare(b.name))
  const unscheduled = list.filter(r => !usable(r.cook_time_minutes)).map(r => ({ recipe_id: r.id, name: r.name }))

  const minutes = list.reduce((sum, r) => sum + (usable(r.prep_time_minutes) ? r.prep_time_minutes : 0), 0)
  const endAt = starts.length > 0 ? starts[0].startAt : serve
  const prep = minutes > 0 ? { startAt: endAt - minutes, endAt, minutes } : null
  return { starts, prep, unscheduled }
}

/** The dishes whose ingredients the prep and measure-out lists show: the picked ones in menu order, or every dish when none is picked. */
export function dishesToShow(recipes, pickedIds) {
  const picked = new Set(pickedIds ?? [])
  const shown = (recipes ?? []).filter(r => picked.has(r.id))
  return shown.length ? shown : recipes
}
