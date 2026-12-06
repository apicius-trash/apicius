// Recipe editing, step (d) of ADR 0015: re-estimating nutrition after the ingredients changed.
import { describe, it, expect } from 'vitest'
import { NUTRITION_KEYS, NUTRITION_MAX, nutritionPrompt, checkNutrition } from '../../supabase/functions/_shared/editNutrition.ts'

const recipe = {
  name: 'Lentil stew',
  servings: 2,
  ingredients: [
    { name: 'Red lentils', quantity: 200, unit: 'g', preparation: 'rinsed' },
    { name: 'Onion', quantity: 1, unit: null, preparation: null },
    { name: 'Salt', quantity: null, unit: null, preparation: null },
  ],
}

describe('nutritionPrompt', () => {
  it('sends only the recipe: name, servings and the ingredient lines', () => {
    const p = nutritionPrompt(recipe)
    expect(p).toContain('Lentil stew')
    expect(p).toContain('Servings: 2')
    expect(p).toContain('- 200 g Red lentils, rinsed')
    expect(p).toContain('- 1 Onion')
    expect(p).toContain('- Salt (to taste)')
    for (const key of NUTRITION_KEYS) expect(p).toContain(key)
  })
  it('assumes 1 serving when the count is unknown, and says so', () => {
    expect(nutritionPrompt({ ...recipe, servings: null })).toContain('Servings: not given — assume 1')
  })
})

describe('checkNutrition', () => {
  const reply = { calories_kcal: 412.6, fat_g: '9.44', saturated_fat_g: 1.2, carbs_g: 55, sugar_g: 6.04, fibre_g: 12, protein_g: 24.55, salt_g: 1.26 }
  it('rounds: whole calories, grams to one decimal; every value counts as estimated', () => {
    const r = checkNutrition(reply)
    expect(r.values).toEqual({ calories_kcal: 413, fat_g: 9.4, saturated_fat_g: 1.2, carbs_g: 55, sugar_g: 6, fibre_g: 12, protein_g: 24.6, salt_g: 1.3 })
    expect(r.estimated).toEqual([...NUTRITION_KEYS])
  })
  it('drops values that are missing, negative, not numbers or far too big', () => {
    const r = checkNutrition({ ...reply, fat_g: -3, sugar_g: 'lots', salt_g: NUTRITION_MAX.salt_g + 1, fibre_g: undefined })
    expect(r.values.fat_g).toBeNull()
    expect(r.values.sugar_g).toBeNull()
    expect(r.values.salt_g).toBeNull()
    expect(r.values.fibre_g).toBeNull()
    expect(r.estimated).toEqual(['calories_kcal', 'saturated_fat_g', 'carbs_g', 'protein_g'])
  })
  it('reads a reply wrapped in { nutrition: … }', () => {
    expect(checkNutrition({ nutrition: reply }).values.calories_kcal).toBe(413)
  })
  it('is null when nothing usable came back (then nothing is changed)', () => {
    expect(checkNutrition(null)).toBeNull()
    expect(checkNutrition({ calories_kcal: null })).toBeNull()
    expect(checkNutrition('no')).toBeNull()
  })
})
