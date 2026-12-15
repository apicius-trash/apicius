// This week's recipes (1 Dec 2026): the household's saved set — recipes with their servings
// and protein swap, saved from the shopping list or when the list is sent to AH. Pure.

import { SWAP_MODES, recipeDiet, swapLabel, swapModesFor } from './proteinSwap'

/** A saved row as a pick for the recipe screen ({ recipe_id, servings, swap_id, swap_mode }). */
export function savedPickFor(row) {
  if (!row) return null
  const swapId = row.swap_id ?? null
  return { recipe_id: row.recipe_id, servings: Number(row.servings), swap_id: swapId, swap_mode: swapId ? (row.swap_mode ?? null) : null }
}

/**
 * "4 servings · All vegetarian" (the swap as the recipe screen names it). With the saved swap option
 * (swapRow, docs/adr/0027) the words are exact: "All vegan", "Meat + vegetarian"; without it they are read
 * from the recipe alone, which is enough for vegetarian and meat swaps.
 */
export function weekRecipeLabel(row, recipe, swapRow = null) {
  const n = Number(row?.servings)
  const parts = [`${n} serving${n === 1 ? '' : 's'}`]
  const direction = swapModesFor(recipe)?.direction
  const swap = row?.swap_id && swapRow
    ? swapLabel(swapRow.direction, row.swap_mode, recipeDiet(recipe))
    : (row?.swap_id && direction ? SWAP_MODES[direction][row.swap_mode] : null)
  if (swap) parts.push(swap)
  return parts.join(' · ')
}

/** "Saved when your list was sent to AH, Tue 1 Dec" / "Saved from your shopping list, Tue 1 Dec". */
export function savedWhenText(savedAt, source, timeZone = undefined) {
  if (!savedAt) return ''
  const day = new Date(savedAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone })
  return `${source === 'ah_send' ? 'Saved when your list was sent to AH' : 'Saved from your shopping list'}, ${day.replace(',', '')}`
}
