// The "Scale recipe" panel's choice (by servings or by one ingredient's amount) turned into a scale factor.
// Shared by the recipe page and the public share-link page.
import { describe, it, expect } from 'vitest'
import { scaleFactorFromState } from '@/lib/scaleState'

const ingredients = [
  { id: 'a', name: 'flour', quantity: 2, unit: 'cup' },
  { id: 'b', name: 'butter', quantity: 200, unit: 'g' },
  { id: 'c', name: 'salt', quantity: null, unit: null },
]

describe('scaleFactorFromState', () => {
  it('scales by servings: wanted over the card', () => {
    expect(scaleFactorFromState({ mode: 'servings', targetServings: 6 }, ingredients, 4)).toBe(1.5)
    expect(scaleFactorFromState({ mode: 'servings', targetServings: 4 }, ingredients, 4)).toBe(1)
  })
  it('has no factor when the card has no servings or the target is not usable', () => {
    expect(scaleFactorFromState({ mode: 'servings', targetServings: 6 }, ingredients, null)).toBeNull()
    expect(scaleFactorFromState({ mode: 'servings', targetServings: '' }, ingredients, 4)).toBeNull()
    expect(scaleFactorFromState({ mode: 'servings', targetServings: 0 }, ingredients, 4)).toBeNull()
  })
  it('scales by one ingredient: wanted amount over the written amount', () => {
    expect(scaleFactorFromState({ mode: 'ingredient', ingredientId: 'b', targetQuantity: 300, targetUnit: 'g' }, ingredients, 4)).toBe(1.5)
    expect(scaleFactorFromState({ mode: 'ingredient', ingredientId: 'a', targetQuantity: 1, targetUnit: 'cup' }, ingredients, 4)).toBe(0.5)
  })
  it('compares amounts in different units of the same kind', () => {
    const factor = scaleFactorFromState({ mode: 'ingredient', ingredientId: 'b', targetQuantity: 0.4, targetUnit: 'kg' }, ingredients, 4)
    expect(factor).toBeCloseTo(2)
  })
  it('has no factor for an unknown ingredient, an unusable amount or an unrelated unit', () => {
    expect(scaleFactorFromState({ mode: 'ingredient', ingredientId: 'zzz', targetQuantity: 3, targetUnit: 'g' }, ingredients, 4)).toBeNull()
    expect(scaleFactorFromState({ mode: 'ingredient', ingredientId: 'b', targetQuantity: '', targetUnit: 'g' }, ingredients, 4)).toBeNull()
    expect(scaleFactorFromState({ mode: 'ingredient', ingredientId: 'b', targetQuantity: 3, targetUnit: 'cup' }, ingredients, 4)).toBeNull()
    expect(scaleFactorFromState({ mode: 'ingredient', ingredientId: 'c', targetQuantity: 3, targetUnit: 'g' }, ingredients, 4)).toBeNull()
  })
  it('has no factor with no mode', () => {
    expect(scaleFactorFromState({ mode: null }, ingredients, 4)).toBeNull()
    expect(scaleFactorFromState(undefined, ingredients, 4)).toBeNull()
  })
})
