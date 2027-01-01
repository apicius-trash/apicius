// Searching the Recipes tab by recipe name and course (idea-recipe-search, 15 Dec 2026).
// One typed phrase: every word must appear in the recipe's name, original name or course, partial words ok,
// accents, apostrophes and letter case ignored. Pure: no I/O; tested in src/tests/recipeSearch.test.js.

/** Lowercase, no accents or apostrophes, single spaces: "Jalapeño 'N' Cheese" → "jalapeno n cheese". */
export function normalizeSearchText(text) {
  if (typeof text !== 'string') return ''
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’‘`´]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** The words of a typed phrase, normalized; empty for a blank phrase. */
export function searchWords(query) {
  const text = normalizeSearchText(query)
  return text ? text.split(' ') : []
}

/** True when every word of the phrase is part of the recipe's name, original name or course; a blank phrase matches all. */
export function matchesRecipeText(recipe, query) {
  const words = searchWords(query)
  if (words.length === 0) return true
  const haystack = normalizeSearchText(`${recipe?.name ?? ''} ${recipe?.original_name ?? ''} ${recipe?.original_name_romanized ?? ''} ${recipe?.course ?? ''}`)
  return words.every(word => haystack.includes(word))
}

/** The recipes matching the phrase, in their order; the same array when the phrase is blank. */
export function filterByText(recipes, query) {
  if (searchWords(query).length === 0) return recipes
  return recipes.filter(recipe => matchesRecipeText(recipe, query))
}
