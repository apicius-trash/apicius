// "Clear search" on the Recipes tab: is anything narrowing the recipe list? Pure; tested in src/tests/clearSearch.test.js.
// The pantry plan and the dish choices (cuisine, time, diet) only apply while there are ingredient chips, so the chips
// cover them.

/** { query, ingredients, owner, equipment, courses } → true when the button has something to clear. */
export function hasActiveSearch({ query = '', ingredients = [], owner = 'all', equipment = [], courses = [] } = {}) {
  return query.trim() !== '' || ingredients.length > 0 || owner !== 'all' || equipment.length > 0 || courses.length > 0
}
