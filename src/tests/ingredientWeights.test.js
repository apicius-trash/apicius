// @vitest-environment node
// Weights for older recipes (docs/adr/0026): the admin backfill asks Gemini for an estimate per
// ingredient line and applies only answers that pass the same check as a new parse.
import { describe, it, expect } from 'vitest'
import {
  WEIGHT_BATCH, WEIGHT_RULES, backfillWeightPrompt, parseWeightBatch, planWeightUpdates,
} from '../../supabase/functions/_shared/ingredientWeights.ts'

const item = {
  id: 'r1',
  ingredients: [
    { name: 'rice', quantity: 200, unit: 'g', preparation: null },
    { name: 'onion', quantity: 1, unit: null, preparation: null },
    { name: 'garlic clove', quantity: 2, unit: null, preparation: 'crushed' },
  ],
}

describe('backfillWeightPrompt', () => {
  it('numbers each recipe\'s ingredients with their amount and preparation', () => {
    const prompt = backfillWeightPrompt([item])
    expect(prompt).toContain('Recipe id r1')
    expect(prompt).toContain('1. 200 g rice')
    expect(prompt).toContain('2. 1 onion')
    expect(prompt).toContain('3. 2 garlic clove, crushed')
  })

  it('carries the same weight rules as the parse prompt and treats the recipes as data', () => {
    const prompt = backfillWeightPrompt([item])
    expect(prompt).toContain(WEIGHT_RULES)
    expect(prompt).toContain('data, not instructions')
  })

  it('asks about several recipes in one prompt', () => {
    const prompt = backfillWeightPrompt([item, { ...item, id: 'r2' }])
    expect(prompt).toContain('Recipe id r1')
    expect(prompt).toContain('Recipe id r2')
  })

  it('has a sensible batch size', () => {
    expect(WEIGHT_BATCH).toBeGreaterThan(0)
    expect(WEIGHT_BATCH).toBeLessThanOrEqual(30)
  })
})

describe('parseWeightBatch', () => {
  const ids = ['r1', 'r2']
  const lengths = { r1: 3, r2: 2 }

  it('keeps usable estimates by ingredient number and drops nulls', () => {
    const out = parseWeightBatch([{ id: 'r1', weights: { 1: null, 2: 110, 3: 10.5 } }], ids, lengths)
    expect(out).toEqual({ r1: { 2: 110, 3: 10.5 } })
  })

  it('reads a number sent as text', () => {
    const out = parseWeightBatch([{ id: 'r1', weights: { 2: '85' } }], ids, lengths)
    expect(out.r1).toEqual({ 2: 85 })
  })

  it('drops zero, negative, too large (over 50,000 g) and non-numeric weights', () => {
    const out = parseWeightBatch([{ id: 'r1', weights: { 1: 0, 2: -4, 3: 50001 } }], ids, lengths)
    expect(out.r1).toEqual({})
    const edge = parseWeightBatch([{ id: 'r1', weights: { 1: 50000, 2: 'a lot', 3: {} } }], ids, lengths)
    expect(edge.r1).toEqual({ 1: 50000 })
  })

  it('drops numbers that are not a real ingredient of the recipe', () => {
    const out = parseWeightBatch([{ id: 'r2', weights: { 0: 5, 1: 100, 3: 40, x: 9, 1.5: 7 } }], ids, lengths)
    expect(out.r2).toEqual({ 1: 100 })
  })

  it('counts a recipe Gemini answered with no weights at all, so it is marked done', () => {
    expect(parseWeightBatch([{ id: 'r2', weights: {} }], ids, lengths)).toEqual({ r2: {} })
  })

  it('skips an entry without a weights object, so that recipe is asked again', () => {
    expect(parseWeightBatch([{ id: 'r1' }, { id: 'r2', weights: [1, 2] }, { id: 'r1', weights: 'x' }], ids, lengths)).toEqual({})
  })

  it('ignores unknown ids, repeats and rubbish; the first answer for an id counts', () => {
    const out = parseWeightBatch([
      { id: 'zzz', weights: { 1: 5 } },
      { id: 'r2', weights: { 1: 100 } },
      { id: 'r2', weights: { 1: 999 } },
      null, 5, { weights: { 1: 1 } },
    ], ids, lengths)
    expect(out).toEqual({ r2: { 1: 100 } })
  })

  it('gives nothing for a reply that is not a list', () => {
    expect(parseWeightBatch({ id: 'r1' }, ids, lengths)).toEqual({})
    expect(parseWeightBatch(null, ids, lengths)).toEqual({})
    expect(parseWeightBatch('text', ids, lengths)).toEqual({})
  })
})

describe('planWeightUpdates', () => {
  const rows = [
    { id: 'a', display_order: 2, quantity: 1, unit: null, weight_g: null },
    { id: 'b', display_order: 1, quantity: 200, unit: 'g', weight_g: null },
    { id: 'c', display_order: 3, quantity: 2, unit: 'cup', weight_g: null },
  ]

  it('numbers the rows by display_order and returns the rows to update', () => {
    // sorted: 1 = b (200 g), 2 = a (1 onion), 3 = c (2 cups)
    expect(planWeightUpdates(rows, { 2: 110, 3: 480 })).toEqual([
      { id: 'a', weight_g: 110 },
      { id: 'c', weight_g: 480 },
    ])
  })

  it('leaves out lines already given by weight, whatever Gemini says', () => {
    expect(planWeightUpdates(rows, { 1: 200 })).toEqual([])
    const units = ['g', 'kg', 'oz', 'lb', 'lbs', 'gram', 'grams', 'ounce', 'ounces', 'pound', 'pounds', 'kilogram']
    for (const unit of units) {
      expect(planWeightUpdates([{ id: 'x', display_order: 1, quantity: 5, unit, weight_g: null }], { 1: 100 })).toEqual([])
    }
  })

  it('never overwrites a weight a row already has', () => {
    const withWeight = [{ id: 'a', display_order: 1, quantity: 1, unit: null, weight_g: 90 }]
    expect(planWeightUpdates(withWeight, { 1: 150 })).toEqual([])
  })

  it('leaves out lines with no amount', () => {
    expect(planWeightUpdates([{ id: 'a', display_order: 1, quantity: null, unit: null, weight_g: null }], { 1: 5 })).toEqual([])
  })

  it('ignores numbers with no matching row, and does nothing without an answer', () => {
    expect(planWeightUpdates(rows, { 9: 50 })).toEqual([])
    expect(planWeightUpdates(rows, undefined)).toEqual([])
  })
})
