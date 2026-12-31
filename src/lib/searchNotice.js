// Wording for the Recipes search box (idea-no-match-notice). When no ingredient matches what is typed, the box
// used to say "No matching ingredients", which read as "no results" while recipes matched by name and course.
// Pure: tested in src/tests/searchNotice.test.js.

/** "1 recipe", "14 recipes". */
export function recipeCountText(count) {
  return `${count} ${count === 1 ? 'recipe' : 'recipes'}`
}

/** The message under the search box when no ingredient matches: how many recipes match the typed text. null when unknown. */
export function searchNotice({ query, count } = {}) {
  const text = typeof query === 'string' ? query.trim() : ''
  if (!text || typeof count !== 'number') return null
  if (count === 0) return `No recipes match "${text}".`
  if (count === 1) return `1 recipe matches "${text}". Tap to see it.`
  return `${count} recipes match "${text}". Tap to see them.`
}

/** The count line above the recipe list while a search or ingredient filter is on. */
export function resultsLine(count) {
  if (count === 0) return 'No recipes match'
  return `${recipeCountText(count)} ${count === 1 ? 'matches' : 'match'}`
}
