// The time and diet choices on "Get dish ideas" also filter the recipe list (docs/adr/0038, decision 10).
// Pure: no I/O; tested in src/tests/dishFilter.test.js. Cuisine does not filter: recipes have no reliable cuisine.
import { recipeDiet } from '@/lib/proteinSwap'

/** Prep plus cook time in minutes; null when neither is recorded. */
export function recipeMinutes(recipe) {
  const prep = recipe?.prep_time_minutes
  const cook = recipe?.cook_time_minutes
  if (prep == null && cook == null) return null
  return (prep ?? 0) + (cook ?? 0)
}

/**
 * Does the recipe fit the chosen limits ({ maxMinutes, diet })? Nothing chosen fits everything. With a limit set, a
 * recipe with no time (or no known diet) is hidden. Vegetarian also keeps vegan recipes.
 */
export function fitsDishChoices(recipe, { maxMinutes = null, diet = null } = {}) {
  if (maxMinutes != null) {
    const minutes = recipeMinutes(recipe)
    if (minutes == null || minutes > maxMinutes) return false
  }
  if (diet === 'vegetarian' || diet === 'vegan') {
    const own = recipeDiet(recipe)
    if (diet === 'vegan' ? own !== 'vegan' : own !== 'vegetarian' && own !== 'vegan') return false
  }
  return true
}
