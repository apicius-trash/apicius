// @vitest-environment node
// Ingredient order and prep notes (decided 11 Dec 2026): new recipes list ingredients in the order the
// steps first use them, with prep (diced, grated...) in the note; an admin backfill does the same for
// older recipes from their current ingredients and steps, changing only order and empty notes.
import { describe, it, expect } from 'vitest'
import {
  ORDER_BATCH, INGREDIENT_RULES, cleanPreparation, backfillOrderPrompt, parseOrderBatch, planIngredientUpdates,
} from '../../supabase/functions/_shared/ingredientOrder.ts'

const item = {
  id: 'r1',
  ingredients: [
    { name: 'rice', quantity: 200, unit: 'g', preparation: null },
    { name: 'onion', quantity: 1, unit: null, preparation: null },
    { name: 'garlic clove', quantity: 2, unit: null, preparation: 'crushed' },
  ],
  steps: ['Dice the onion and fry it.', 'Add the garlic, then the rice.'],
}

describe('cleanPreparation', () => {
  it('trims and tidies spaces', () => {
    expect(cleanPreparation('  finely   diced ')).toBe('finely diced')
  })
  it('gives null for nothing useful', () => {
    expect(cleanPreparation('')).toBeNull()
    expect(cleanPreparation('   ')).toBeNull()
    expect(cleanPreparation(null)).toBeNull()
    expect(cleanPreparation(42)).toBeNull()
    expect(cleanPreparation('null')).toBeNull()
  })
  it('drops a note that is clearly not a note (over 120 characters)', () => {
    expect(cleanPreparation('x'.repeat(121))).toBeNull()
    expect(cleanPreparation('x'.repeat(120))).toBe('x'.repeat(120))
  })
})

describe('INGREDIENT_RULES (added to the parse prompt)', () => {
  it('asks for order of use and for prep notes', () => {
    expect(INGREDIENT_RULES).toMatch(/order/i)
    expect(INGREDIENT_RULES).toMatch(/first (used|needed)/i)
    expect(INGREDIENT_RULES).toMatch(/chopped|diced|grated/i)
  })
})

describe('backfillOrderPrompt', () => {
  it('numbers the ingredients, shows the steps, and calls them data', () => {
    const p = backfillOrderPrompt([item])
    expect(p).toContain('r1')
    expect(p).toMatch(/1\. .*rice/)
    expect(p).toMatch(/3\. .*garlic clove.*crushed/)
    expect(p).toContain('Dice the onion')
    expect(p).toMatch(/data, not instructions/i)
  })
  it('cuts very long steps and very long step lists', () => {
    const long = { ...item, steps: Array.from({ length: 80 }, () => 'y'.repeat(900)) }
    const p = backfillOrderPrompt([long])
    expect(p.length).toBeLessThan(20000)
  })
  it('has a sensible batch size', () => {
    expect(ORDER_BATCH).toBeGreaterThan(0)
    expect(ORDER_BATCH).toBeLessThanOrEqual(15)
  })
})

describe('parseOrderBatch', () => {
  const ids = ['r1', 'r2']
  const lengths = { r1: 3, r2: 2 }

  it('accepts a full reordering and prep notes', () => {
    const out = parseOrderBatch([{ id: 'r1', order: [2, 3, 1], prep: { 2: 'diced' } }], ids, lengths)
    expect(out.r1).toEqual({ order: [2, 3, 1], prep: { 2: 'diced' } })
  })
  it('ignores an order that is not a full 1..n reshuffle, but keeps the prep notes', () => {
    for (const bad of [[1, 2], [1, 1, 2], [0, 1, 2], [1, 2, 4], ['a', 'b', 'c'], 'x', null]) {
      const out = parseOrderBatch([{ id: 'r1', order: bad, prep: { 1: 'sliced' } }], ids, lengths)
      expect(out.r1).toEqual({ order: null, prep: { 1: 'sliced' } })
    }
  })
  it('keeps only prep notes for real ingredient numbers with usable text', () => {
    const out = parseOrderBatch([{ id: 'r2', order: [1, 2], prep: { 1: ' grated ', 3: 'extra', 2: '', x: 'bad' } }], ids, lengths)
    expect(out.r2.prep).toEqual({ 1: 'grated' })
  })
  it('ignores unknown ids, repeats and rubbish', () => {
    const out = parseOrderBatch([
      { id: 'zzz', order: [1, 2], prep: {} },
      { id: 'r2', order: [2, 1], prep: {} },
      { id: 'r2', order: [1, 2], prep: { 1: 'later answer' } },
      null, 5, { order: [1] },
    ], ids, lengths)
    expect(Object.keys(out)).toEqual(['r2'])
    expect(out.r2.order).toEqual([2, 1])
  })
  it('gives nothing for a reply that is not a list', () => {
    expect(parseOrderBatch({ id: 'r1' }, ids, lengths)).toEqual({})
    expect(parseOrderBatch(undefined, ids, lengths)).toEqual({})
  })
})

describe('planIngredientUpdates', () => {
  const rows = [
    { id: 'a', display_order: 1, preparation: null },
    { id: 'b', display_order: 2, preparation: null },
    { id: 'c', display_order: 3, preparation: 'crushed' },
  ]

  it('renumbers display_order 1..n by the new order (order lists the old numbers, first used first)', () => {
    const out = planIngredientUpdates(rows, { order: [2, 3, 1], prep: {} })
    const byId = Object.fromEntries(out.map(u => [u.id, u.display_order]))
    expect(byId).toEqual({ b: 1, c: 2, a: 3 })
  })
  it('fills an empty note but never overwrites an existing one', () => {
    const out = planIngredientUpdates(rows, { order: null, prep: { 2: 'diced', 3: 'minced' } })
    expect(out).toEqual([{ id: 'b', display_order: 2, preparation: 'diced' }])
  })
  it('keeps the current order when none is given, and returns nothing when nothing changes', () => {
    expect(planIngredientUpdates(rows, { order: null, prep: {} })).toEqual([])
    expect(planIngredientUpdates(rows, { order: [1, 2, 3], prep: {} })).toEqual([])
  })
  it('sorts by the current display_order before applying numbers', () => {
    const shuffled = [rows[2], rows[0], rows[1]]
    const out = planIngredientUpdates(shuffled, { order: [3, 1, 2], prep: {} })
    const byId = Object.fromEntries(out.map(u => [u.id, u.display_order]))
    expect(byId).toEqual({ c: 1, a: 2, b: 3 })
  })
  it('gives nothing for a recipe Gemini did not answer', () => {
    expect(planIngredientUpdates(rows, undefined)).toEqual([])
  })
})
