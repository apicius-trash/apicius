// Menus (docs/adr/0031): a named, ordered list of recipes with a course each, owned by the household.
// Pure; tested in src/tests/menus.test.js. A menu's entries are { recipe_id, course, position } (positions 1, 2, 3…), plus swap_id and swap_mode when a
// recipe is set to a saved swap (src/lib/menuSwaps.js).
import { COURSES } from '../../supabase/functions/_shared/courses.ts'

export const MENU_LIMITS = { name: 80, note: 500, guestsMin: 1, guestsMax: 100, menus: 20, recipes: 30 }

// The order courses are listed in on a menu page: the way a meal goes.
const MEAL_ORDER = ['Breakfast', 'Drinks', 'Starters', 'Soups', 'Mains', 'Sides', 'Sauces', 'Desserts', 'Baked goods', 'Other']

const byPosition = (a, b) => a.position - b.position
const renumber = (entries) => entries.map((e, i) => ({ ...e, position: i + 1 }))

/** → { ok: true, name } (trimmed, spaces squeezed) or { ok: false, message }. */
export function checkMenuName(raw) {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : ''
  if (!name) return { ok: false, message: 'Give the menu a name.' }
  if (name.length > MENU_LIMITS.name) return { ok: false, message: `Keep the name under ${MENU_LIMITS.name} characters.` }
  return { ok: true, name }
}

/** → { ok: true, note } (null when blank) or { ok: false, message }. */
export function checkMenuNote(raw) {
  const note = typeof raw === 'string' ? raw.trim() : ''
  if (note.length > MENU_LIMITS.note) return { ok: false, message: `Keep the note under ${MENU_LIMITS.note} characters.` }
  return { ok: true, note: note || null }
}

/** → { ok: true, guests } for a whole number from 1 to 100 (a number or its text), else { ok: false, message }. */
export function checkGuests(raw) {
  const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
  if (!Number.isInteger(value) || value < MENU_LIMITS.guestsMin || value > MENU_LIMITS.guestsMax) {
    return { ok: false, message: `Guests: a whole number from ${MENU_LIMITS.guestsMin} to ${MENU_LIMITS.guestsMax}.` }
  }
  return { ok: true, guests: value }
}

/** The entries as [{ course, entries }] in meal order, entries by position; no course counts as Other. */
export function groupMenuByCourse(entries) {
  const groups = new Map()
  for (const entry of [...(entries ?? [])].sort(byPosition)) {
    const course = MEAL_ORDER.includes(entry.course) ? entry.course : 'Other'
    if (!groups.has(course)) groups.set(course, [])
    groups.get(course).push(entry)
  }
  return MEAL_ORDER.filter((c) => groups.has(c)).map((course) => ({ course, entries: groups.get(course) }))
}

/** → { ok: true, entries } with the recipe last (its own course), or { ok: false, message }. */
export function addMenuEntry(entries, recipe) {
  const list = entries ?? []
  if (list.some((e) => e.recipe_id === recipe?.id)) return { ok: false, message: 'That recipe is already on the menu.' }
  if (list.length >= MENU_LIMITS.recipes) return { ok: false, message: `A menu can hold ${MENU_LIMITS.recipes} recipes.` }
  const course = COURSES.includes(recipe?.course) ? recipe.course : null
  return { ok: true, entries: [...list, { recipe_id: recipe.id, course, position: list.length + 1 }] }
}

/** The entries without this recipe, positions counted from 1 again. */
export function removeMenuEntry(entries, recipeId) {
  const list = entries ?? []
  if (!list.some((e) => e.recipe_id === recipeId)) return list
  return renumber([...list].sort(byPosition).filter((e) => e.recipe_id !== recipeId))
}

/** The entries with this recipe moved one place up (delta -1) or down (1); unchanged at the ends. */
export function moveMenuEntry(entries, recipeId, delta) {
  const list = [...(entries ?? [])].sort(byPosition)
  const from = list.findIndex((e) => e.recipe_id === recipeId)
  const to = from + delta
  if (from < 0 || to < 0 || to >= list.length) return entries ?? []
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved)
  return renumber(list)
}

/** → { ok: true, entries } with this entry's course set (null clears it), or { ok: false, message }. */
export function setEntryCourse(entries, recipeId, course) {
  if (course !== null && !COURSES.includes(course)) return { ok: false, message: 'Pick a course from the list.' }
  return { ok: true, entries: (entries ?? []).map((e) => (e.recipe_id === recipeId ? { ...e, course } : e)) }
}

/**
 * What "Add to shopping list" puts in the household picks: every recipe in order, the guest count as servings, and
 * the swap chosen for it on the menu (docs/adr/0033), so what you shop for is what you cook.
 */
export function menuPicks(entries, guests) {
  return [...(entries ?? [])].sort(byPosition).map((e) => ({
    recipe_id: e.recipe_id,
    servings: entryServings(e, guests),
    swap_id: e.swap_id ?? null,
    swap_mode: e.swap_id ? (e.swap_mode === 'half' ? 'half' : 'all') : null,
  }))
}

/** A dish's own number of servings when it has a usable one (a whole number from 1 to 100), else the menu's `guests`. */
export function entryServings(entry, guests) {
  const own = entry?.servings
  return Number.isInteger(own) && own >= MENU_LIMITS.guestsMin && own <= MENU_LIMITS.guestsMax ? own : guests
}

/**
 * → { ok: true, entries } with this dish's own servings set from a number or its text; an empty box (or null) clears
 * it so the dish follows the menu's number again. → { ok: false, message } for anything but a whole number from 1 to 100.
 */
export function setEntryServings(entries, recipeId, raw) {
  const blank = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')
  let servings = null
  if (!blank) {
    const check = checkGuests(raw)
    if (!check.ok) return check
    servings = check.guests
  }
  return { ok: true, entries: (entries ?? []).map((e) => (e.recipe_id === recipeId ? { ...e, servings } : e)) }
}
