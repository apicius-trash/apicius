// The "Scale recipe" choice (by servings, or by one ingredient's amount) turned into a scale factor.
// Used by the recipe page and the public share-link page. Pure; see src/lib/scaling.js for the maths.
import { computeScaleFactorFromServings, computeScaleFactorFromIngredient } from '@/lib/scaling'

/** The factor to multiply amounts by, or null when there is nothing to scale or the input is unusable. */
export function scaleFactorFromState(scaleState, ingredients, baseServings) {
  if (scaleState?.mode === 'servings') {
    return computeScaleFactorFromServings(scaleState.targetServings, baseServings)
  }
  if (scaleState?.mode === 'ingredient') {
    const chosen = (ingredients ?? []).find(ing => ing.id === scaleState.ingredientId)
    return computeScaleFactorFromIngredient(chosen, scaleState.targetQuantity, scaleState.targetUnit)
  }
  return null
}
