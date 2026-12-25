// Shopping list filter by recipe (25 Dec 2026): pick one or several of the list's recipes and the
// list shows only the lines they need. A line shared with other recipes shows only the picked
// recipes' share. Ticking a line still ticks it on the full list (same key); amounts to buy are
// shown as the same share of what is still to buy.

/** The picked recipe ids after tapping one: added when not picked, removed when picked. */
export function toggleRecipe(ids, id) {
  return ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
}

/** The picked ids that are still recipes on the list (a recipe may have been removed since). */
export function pruneFilter(ids, recipeIds) {
  const valid = new Set(recipeIds)
  return ids.filter(id => valid.has(id))
}

const sum = (contributions) => contributions.reduce((total, c) => total + (c.scaledQty ?? 0), 0)

/**
 * The merged lines the picked recipes need. With nothing picked, the same list. Each line keeps
 * its key and carries only the picked recipes' contributions; computedQty becomes their share of
 * the line, fullQty is the whole line's amount, filtered is true.
 */
export function itemsForRecipes(items, recipeIds) {
  if (!recipeIds.length) return items
  const picked = new Set(recipeIds)
  return items.flatMap(item => {
    const contributions = item.contributions.filter(c => picked.has(c.recipeId))
    if (!contributions.length) return []
    const all = sum(item.contributions)
    const share = item.computedQty == null ? null
      : all > 0 ? (item.computedQty * sum(contributions)) / all
      : item.computedQty
    return [{ ...item, contributions, computedQty: share, fullQty: item.computedQty, filtered: true }]
  })
}

/** What to buy for a filtered line: the same share of the line's amount still to buy. Full-list lines are unchanged. */
export function shareOfBuyQty(buyQty, item) {
  if (!item.filtered || buyQty == null || !item.fullQty) return buyQty
  return (buyQty * item.computedQty) / item.fullQty
}
