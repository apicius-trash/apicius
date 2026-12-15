import { describe, it, expect } from 'vitest'
import { savedPickFor, weekRecipeLabel, savedWhenText } from '../lib/weekRecipes'

describe('savedPickFor', () => {
  it('turns a saved row into a pick for the recipe screen', () => {
    expect(savedPickFor({ recipe_id: 'r1', servings: 4, swap_id: 's1', swap_mode: 'half', saved_at: 'x' }))
      .toEqual({ recipe_id: 'r1', servings: 4, swap_id: 's1', swap_mode: 'half' })
  })
  it('reads numeric servings sent as text', () => {
    expect(savedPickFor({ recipe_id: 'r1', servings: '2.5' }).servings).toBe(2.5)
  })
  it('drops a swap mode without a swap', () => {
    expect(savedPickFor({ recipe_id: 'r1', servings: 2, swap_id: null, swap_mode: 'all' }))
      .toEqual({ recipe_id: 'r1', servings: 2, swap_id: null, swap_mode: null })
  })
  it('is null without a row', () => {
    expect(savedPickFor(null)).toBeNull()
  })
})

describe('weekRecipeLabel', () => {
  const meat = { protein_source: 'Chicken' }
  const veg = { protein_source: 'Vegetarian' }
  it('gives the servings', () => {
    expect(weekRecipeLabel({ servings: 4 }, meat)).toBe('4 servings')
    expect(weekRecipeLabel({ servings: 1 }, meat)).toBe('1 serving')
    expect(weekRecipeLabel({ servings: 1.5 }, meat)).toBe('1.5 servings')
    expect(weekRecipeLabel({ servings: 0.67 }, meat)).toBe('0.67 servings')
  })
  it('adds the swap in the words the recipe screen uses', () => {
    expect(weekRecipeLabel({ servings: 2, swap_id: 's', swap_mode: 'all' }, meat)).toBe('2 servings · All vegetarian')
    expect(weekRecipeLabel({ servings: 2, swap_id: 's', swap_mode: 'all' }, veg)).toBe('2 servings · All with meat')
    expect(weekRecipeLabel({ servings: 2, swap_id: 's', swap_mode: 'half' }, meat)).toBe('2 servings · Half & half')
  })
  it('names the swap exactly when its option is known (vegan swaps)', () => {
    const row = { servings: 2, swap_id: 's', swap_mode: 'all' }
    expect(weekRecipeLabel(row, meat, { direction: 'to_vegan' })).toBe('2 servings · All vegan')
    expect(weekRecipeLabel({ ...row, swap_mode: 'half' }, meat, { direction: 'to_vegan' })).toBe('2 servings · Meat + vegan')
    expect(weekRecipeLabel({ ...row, swap_mode: 'half' }, veg, { direction: 'mixed_meat_vegan' })).toBe('2 servings · Meat + vegan')
    expect(weekRecipeLabel({ servings: 2 }, meat, { direction: 'to_vegan' })).toBe('2 servings')
  })
  it('leaves out a swap whose recipe protein is unknown, or with no swap', () => {
    expect(weekRecipeLabel({ servings: 2, swap_id: 's', swap_mode: 'all' }, {})).toBe('2 servings')
    expect(weekRecipeLabel({ servings: 2, swap_id: null, swap_mode: 'all' }, meat)).toBe('2 servings')
  })
})

describe('savedWhenText', () => {
  const at = '2026-12-01T14:30:00Z' // Tue 1 Dec in Amsterdam
  it('says it came from the AH send', () => {
    expect(savedWhenText(at, 'ah_send', 'Europe/Amsterdam')).toBe('Saved when your list was sent to AH, Tue 1 Dec')
  })
  it('says it was saved from the shopping list', () => {
    expect(savedWhenText(at, 'manual', 'Europe/Amsterdam')).toBe('Saved from your shopping list, Tue 1 Dec')
  })
  it('uses the time zone for the day', () => {
    expect(savedWhenText('2026-11-30T23:30:00Z', 'manual', 'Europe/Amsterdam')).toBe('Saved from your shopping list, Tue 1 Dec')
  })
  it('is empty without a date', () => {
    expect(savedWhenText(null, 'manual')).toBe('')
  })
})
