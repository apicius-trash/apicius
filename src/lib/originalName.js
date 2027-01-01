// A recipe's original name (its title in the source's own language), shown in round brackets under the English name,
// with how it sounds when it is in another script. Pure; tested in src/tests/originalName.test.js. What is stored is
// cleaned by cleanOriginalName and cleanRomanized (supabase/functions/_shared/recipeOutput.ts).
import { normalizeSearchText } from '@/lib/recipeSearch'

/** "(Seco de pollo)" or "(แกงป่า, kaeng pa)"; null when the recipe has no original name. */
export function originalNameLabel(recipe) {
  const text = recipe?.original_name?.trim()
  if (!text) return null
  const sounds = recipe.original_name_romanized?.trim()
  const repeats = normalizeSearchText(sounds) === normalizeSearchText(recipe.name)
  return sounds && !repeats ? `(${text}, ${sounds})` : `(${text})`
}

/** True for a name with letters that are not Latin (the same rule as needsRomanized in recipeOutput.ts). */
export function needsRomanized(name) {
  return /(?!\p{Script=Latin})\p{L}/u.test(name ?? '')
}
