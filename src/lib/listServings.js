// Servings for this week's list chosen on the recipe screen (fix, 1 Dec 2026): "Scale recipe"
// on a recipe in the list shows and changes its list servings, and "Add to this week" takes
// the servings (and protein swap) set there. Pure.

const usable = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0

/** Scale state for the recipe screen: the list servings when in the list, else the card's. */
export function initialScaleState(recipe, pick) {
  if (!recipe?.servings) return { mode: null }
  return { mode: 'servings', targetServings: usable(pick?.servings) ? pick.servings : recipe.servings }
}

/** List servings for a scale factor (2 decimals, at least 0.1), or null. */
export function servingsFromScale(recipe, factor) {
  if (!recipe?.servings || !usable(factor)) return null
  return Math.max(0.1, Math.round(recipe.servings * factor * 100) / 100)
}

/** A new list pick: chosen servings if usable, else the card's (2 if none); with the swap if any. */
export function newPick(recipe, swap = null, servings = null) {
  const pick = { recipe_id: recipe.id, servings: usable(servings) ? servings : (recipe.servings ?? 2) }
  return swap?.swap_id ? { ...pick, swap_id: swap.swap_id, swap_mode: swap.swap_mode } : pick
}
