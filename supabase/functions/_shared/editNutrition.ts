// Recipe editing, step (d) of ADR 0015 (used by estimate-nutrition): after someone changes a
// recipe's ingredients, Gemini re-estimates the eight per-serving values from the new list.
// Pure, so it is tested in src/tests/editNutrition.test.js. Gemini gets only the recipe's name,
// servings and ingredients — nothing about the person.

export const NUTRITION_KEYS = [
  'calories_kcal', 'fat_g', 'saturated_fat_g', 'carbs_g', 'sugar_g', 'fibre_g', 'protein_g', 'salt_g',
] as const
export type NutritionKey = typeof NUTRITION_KEYS[number]

// Anything above these per serving is a misreading, not a meal.
export const NUTRITION_MAX: Record<NutritionKey, number> = {
  calories_kcal: 5000, fat_g: 400, saturated_fat_g: 200, carbs_g: 800, sugar_g: 500, fibre_g: 150, protein_g: 400, salt_g: 40,
}

interface Ingredient { name: string; quantity: number | null; unit: string | null; preparation: string | null }

function line(i: Ingredient): string {
  const amount = [i.quantity, i.unit].filter((x) => x != null && x !== '').join(' ')
  const text = `${amount ? `${amount} ` : ''}${i.name}${i.preparation ? `, ${i.preparation}` : ''}`
  return `- ${text}${i.quantity == null ? ' (to taste)' : ''}`
}

export function nutritionPrompt(recipe: { name: string | null; servings: number | null; ingredients: Ingredient[] }): string {
  const servings = recipe.servings && recipe.servings > 0 ? `Servings: ${recipe.servings}` : 'Servings: not given — assume 1'
  return `Estimate the nutrition PER SERVING of this recipe from its ingredient list.

Recipe: ${recipe.name || 'Recipe'}
${servings}
Ingredients (for all servings):
${recipe.ingredients.map(line).join('\n')}

Return only JSON with exactly these eight keys, each a plain number per serving (no units) or null if you really cannot tell:
{ ${NUTRITION_KEYS.map((k) => `"${k}": number`).join(', ')} }
- Round calories to a whole number and grams to one decimal place.
- "to taste" items (no amount) add little; count salt added to taste as about 1 g per serving.
- Use typical values for raw ingredients as listed; ignore water.`
}

function toValue(raw: unknown, key: NutritionKey): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
  if (!Number.isFinite(n) || n < 0 || n > NUTRITION_MAX[key]) return null
  return key === 'calories_kcal' ? Math.round(n) : Math.round(n * 10) / 10
}

/** Gemini's reply → { values, estimated } (every value it gave is an estimate), or null when nothing is usable. */
export function checkNutrition(reply: unknown): { values: Record<NutritionKey, number | null>; estimated: NutritionKey[] } | null {
  if (!reply || typeof reply !== 'object') return null
  const obj = (reply as Record<string, unknown>).nutrition && typeof (reply as Record<string, unknown>).nutrition === 'object'
    ? (reply as Record<string, Record<string, unknown>>).nutrition
    : (reply as Record<string, unknown>)
  const values = {} as Record<NutritionKey, number | null>
  const estimated: NutritionKey[] = []
  for (const key of NUTRITION_KEYS) {
    values[key] = toValue(obj[key], key)
    if (values[key] != null) estimated.push(key)
  }
  return estimated.length ? { values, estimated } : null
}
