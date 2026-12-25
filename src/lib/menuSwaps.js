// A swap per menu recipe (docs/adr/0033, point 10): each recipe on a menu can be set to one of its saved protein swap
// options, "all" or "half" (half and half). Pure; tested in src/tests/menuSwaps.test.js. A menu entry holds
// { recipe_id, course, position, swap_id, swap_mode }, the last two null (or missing) for the recipe as written.
import { recipeDiet, swapLabel } from './proteinSwap'

const AS_WRITTEN = { value: '', label: 'As written' }

// Families in the order the dropdown lists them. A "to_" option can be cooked for everyone or half and half with the
// original; a "mixed_" option is always half and half.
const FAMILY_ORDER = [
  'to_vegetarian', 'to_meat', 'to_vegan', 'mixed_vegetarian_vegan', 'mixed_meat_vegan', 'mixed_meat_vegetarian',
]

const sameValue = (id, mode) => `${id}:${mode}`

/** The dropdown for one recipe: [{ value, label }], "As written" first. `value` is '' or "<swap id>:<all|half>". */
export function swapChoices(recipe, swapRows) {
  const diet = recipeDiet(recipe)
  const rows = (swapRows ?? [])
    .map((row, index) => ({ row, index, rank: FAMILY_ORDER.indexOf(row?.direction) }))
    .filter((r) => r.row?.id && r.rank >= 0)
    .sort((a, b) => a.rank - b.rank || (Number(a.row.batch) || 0) - (Number(b.row.batch) || 0)
      || (Number(a.row.position) || 0) - (Number(b.row.position) || 0) || a.index - b.index)
  const choices = [AS_WRITTEN]
  for (const { row } of rows) {
    const modes = row.direction.startsWith('mixed_') ? ['half'] : ['all', 'half']
    for (const mode of modes) {
      const words = swapLabel(row.direction, mode, diet)
      const title = typeof row.title === 'string' ? row.title.trim() : ''
      choices.push({ value: sameValue(row.id, mode), label: title ? `${words} – ${title}` : words })
    }
  }
  return choices
}

/** The dropdown value for an entry: its swap, or '' when it has none or the dropdown no longer offers it. */
export function entrySwapValue(entry, choices) {
  if (!entry?.swap_id) return ''
  const value = sameValue(entry.swap_id, entry.swap_mode === 'half' ? 'half' : 'all')
  return (choices ?? []).some((c) => c.value === value) ? value : ''
}

/** The entries with this recipe's swap set from a dropdown value ('' clears it); a value that is not one is ignored. */
export function setEntrySwap(entries, recipeId, value) {
  const list = entries ?? []
  let swap_id = null
  let swap_mode = null
  if (value) {
    const match = /^(.+):(all|half)$/.exec(value)
    if (!match) return list
    swap_id = match[1]
    swap_mode = match[2]
  }
  return list.map((e) => (e.recipe_id === recipeId ? { ...e, swap_id, swap_mode } : e))
}

/** What save_menu receives: every entry in menu order with its course, swap (a swap without a mode means all) and its own servings (null = the menu's). */
export function menuItems(entries) {
  return [...(entries ?? [])].sort((a, b) => a.position - b.position).map((e) => ({
    recipe_id: e.recipe_id,
    course: e.course ?? null,
    swap_id: e.swap_id ?? null,
    swap_mode: e.swap_id ? (e.swap_mode === 'half' ? 'half' : 'all') : null,
    servings: Number.isInteger(e.servings) ? e.servings : null,
  }))
}
