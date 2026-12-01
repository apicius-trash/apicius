import { describe, it, expect } from 'vitest'
import { initialScaleState, servingsFromScale, newPick } from '../lib/listServings'

describe('initialScaleState', () => {
  it('starts at the list servings when the recipe is in the list', () => {
    expect(initialScaleState({ servings: 2 }, { servings: 4 })).toEqual({ mode: 'servings', targetServings: 4 })
  })
  it('keeps fractional list servings', () => {
    expect(initialScaleState({ servings: 2 }, { servings: 0.5 })).toEqual({ mode: 'servings', targetServings: 0.5 })
  })
  it("starts at the card's servings when not in the list", () => {
    expect(initialScaleState({ servings: 2 }, null)).toEqual({ mode: 'servings', targetServings: 2 })
  })
  it('has no scaling when the card has no servings', () => {
    expect(initialScaleState({ servings: null }, { servings: 3 })).toEqual({ mode: null })
    expect(initialScaleState({}, null)).toEqual({ mode: null })
  })
})

describe('servingsFromScale', () => {
  it("is the card's servings times the factor", () => {
    expect(servingsFromScale({ servings: 2 }, 2)).toBe(4)
    expect(servingsFromScale({ servings: 4 }, 0.75)).toBe(3)
  })
  it('rounds to 2 decimals', () => {
    expect(servingsFromScale({ servings: 2 }, 1 / 3)).toBe(0.67)
  })
  it('never goes below 0.1', () => {
    expect(servingsFromScale({ servings: 2 }, 0.01)).toBe(0.1)
  })
  it('is null without a usable factor or card servings', () => {
    expect(servingsFromScale({ servings: 2 }, null)).toBeNull()
    expect(servingsFromScale({ servings: 2 }, 0)).toBeNull()
    expect(servingsFromScale({ servings: 2 }, Number.NaN)).toBeNull()
    expect(servingsFromScale({ servings: null }, 2)).toBeNull()
  })
})

describe('newPick', () => {
  const recipe = { id: 'r1', servings: 2 }
  it("uses the card's servings by default", () => {
    expect(newPick(recipe)).toEqual({ recipe_id: 'r1', servings: 2 })
  })
  it('uses 2 when the card has none', () => {
    expect(newPick({ id: 'r1', servings: null })).toEqual({ recipe_id: 'r1', servings: 2 })
  })
  it('uses the servings chosen on the recipe screen', () => {
    expect(newPick(recipe, null, 5)).toEqual({ recipe_id: 'r1', servings: 5 })
  })
  it('ignores unusable chosen servings', () => {
    expect(newPick(recipe, null, 0)).toEqual({ recipe_id: 'r1', servings: 2 })
    expect(newPick(recipe, null, null)).toEqual({ recipe_id: 'r1', servings: 2 })
  })
  it('keeps the swap', () => {
    expect(newPick(recipe, { swap_id: 's1', swap_mode: 'half' }, 3))
      .toEqual({ recipe_id: 'r1', servings: 3, swap_id: 's1', swap_mode: 'half' })
  })
})
