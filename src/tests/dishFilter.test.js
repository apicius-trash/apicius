// The time and diet choices on "Get dish ideas" also filter the recipe list (docs/adr/0038, decision 10). Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { recipeMinutes, fitsDishChoices } from '@/lib/dishFilter'

describe('recipeMinutes', () => {
  it('adds prep and cook time', () => {
    expect(recipeMinutes({ prep_time_minutes: 10, cook_time_minutes: 15 })).toBe(25)
  })
  it('uses the one that is recorded when the other is missing', () => {
    expect(recipeMinutes({ prep_time_minutes: null, cook_time_minutes: 30 })).toBe(30)
    expect(recipeMinutes({ prep_time_minutes: 5 })).toBe(5)
  })
  it('is null when neither is recorded', () => {
    expect(recipeMinutes({ prep_time_minutes: null, cook_time_minutes: null })).toBeNull()
    expect(recipeMinutes({})).toBeNull()
    expect(recipeMinutes(null)).toBeNull()
  })
})

describe('fitsDishChoices: time', () => {
  const recipe = (prep, cook) => ({ prep_time_minutes: prep, cook_time_minutes: cook, protein_source: 'Chicken' })
  it('keeps everything when no limit is chosen', () => {
    expect(fitsDishChoices(recipe(30, 60), {})).toBe(true)
    expect(fitsDishChoices(recipe(null, null), { maxMinutes: null, diet: null })).toBe(true)
    expect(fitsDishChoices(recipe(30, 60))).toBe(true)
  })
  it('keeps a recipe whose prep plus cook time is within the limit, and hides a longer one', () => {
    expect(fitsDishChoices(recipe(10, 10), { maxMinutes: 20 })).toBe(true)
    expect(fitsDishChoices(recipe(10, 11), { maxMinutes: 20 })).toBe(false)
    expect(fitsDishChoices(recipe(10, 40), { maxMinutes: 20 })).toBe(false)
  })
  it('hides a recipe with no time recorded while a limit is set', () => {
    expect(fitsDishChoices(recipe(null, null), { maxMinutes: 60 })).toBe(false)
  })
})

describe('fitsDishChoices: diet', () => {
  const diet = (value, protein) => ({ diet: value, protein_source: protein })
  it('Vegetarian keeps vegetarian and vegan recipes and hides meat', () => {
    expect(fitsDishChoices(diet('vegetarian'), { diet: 'vegetarian' })).toBe(true)
    expect(fitsDishChoices(diet('vegan'), { diet: 'vegetarian' })).toBe(true)
    expect(fitsDishChoices(diet(null, 'Beef'), { diet: 'vegetarian' })).toBe(false)
  })
  it('Vegan keeps only vegan recipes', () => {
    expect(fitsDishChoices(diet('vegan'), { diet: 'vegan' })).toBe(true)
    expect(fitsDishChoices(diet('vegetarian'), { diet: 'vegan' })).toBe(false)
    expect(fitsDishChoices(diet(null, 'Vegetarian'), { diet: 'vegan' })).toBe(false)
  })
  it('uses the Vegetarian protein when the diet is not stored', () => {
    expect(fitsDishChoices(diet(null, 'Vegetarian'), { diet: 'vegetarian' })).toBe(true)
  })
  it('hides a recipe whose diet is unknown while a diet is chosen', () => {
    expect(fitsDishChoices(diet(null, null), { diet: 'vegetarian' })).toBe(false)
  })
  it('needs both the time and the diet to fit', () => {
    const r = { diet: 'vegan', prep_time_minutes: 5, cook_time_minutes: 10 }
    expect(fitsDishChoices(r, { maxMinutes: 20, diet: 'vegan' })).toBe(true)
    expect(fitsDishChoices(r, { maxMinutes: 10, diet: 'vegan' })).toBe(false)
  })
})
