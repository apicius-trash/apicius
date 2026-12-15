// @vitest-environment node
// Vegan swaps (docs/adr/0027): the recipe's own diet (meat, vegetarian, vegan), which swap families it can
// ask Gemini for, and the diet backfill for older vegetarian recipes.
import { describe, it, expect } from 'vitest'
import {
  DIETS, SWAP_FAMILIES, DIET_BATCH, DIET_PROMPT, cleanDiet, settleDiet, recipeDiet, swapFamiliesFor, isSwapFamily, familyAllowed,
  backfillDietPrompt, parseDietBatch,
} from '../../supabase/functions/_shared/diets.ts'

describe('cleanDiet', () => {
  it('accepts the three diets in any letter case, with spaces around', () => {
    expect(cleanDiet('meat')).toBe('meat')
    expect(cleanDiet(' Vegetarian ')).toBe('vegetarian')
    expect(cleanDiet('VEGAN')).toBe('vegan')
  })

  it('gives null for anything else', () => {
    for (const bad of ['pescatarian', '', '  ', 'vegan food', null, undefined, 5, {}, ['vegan']]) expect(cleanDiet(bad)).toBeNull()
  })

  it('lists the diets in order of strictness', () => {
    expect(DIETS).toEqual(['meat', 'vegetarian', 'vegan'])
  })

  it('has a prompt line that names all three', () => {
    expect(DIET_PROMPT).toContain('"diet"')
    for (const d of DIETS) expect(DIET_PROMPT).toContain(d)
    expect(DIET_PROMPT).toMatch(/no animal products/i)
  })
})

describe('settleDiet (keeps Gemini\'s diet consistent with the protein it chose)', () => {
  it('a meat or fish protein means meat, whatever the diet says', () => {
    expect(settleDiet('vegan', 'Chicken')).toBe('meat')
    expect(settleDiet('vegetarian', 'Seafood')).toBe('meat')
    expect(settleDiet(null, 'Beef')).toBe('meat')
    expect(settleDiet('meat', 'Other')).toBe('meat')
  })

  it('a Vegetarian protein is vegetarian or vegan, never meat', () => {
    expect(settleDiet('vegan', 'Vegetarian')).toBe('vegan')
    expect(settleDiet('vegetarian', 'Vegetarian')).toBe('vegetarian')
    expect(settleDiet('meat', 'Vegetarian')).toBe('vegetarian')
  })

  it('a Vegetarian protein with no usable diet stays unknown (the backfill or the protein decides later)', () => {
    expect(settleDiet(null, 'Vegetarian')).toBeNull()
  })

  it('no protein means no diet, so such dishes (a salad, a dessert) get no swaps', () => {
    expect(settleDiet('vegan', null)).toBeNull()
    expect(settleDiet('meat', undefined)).toBeNull()
  })
})

describe('recipeDiet (the same rule as the app, src/lib/proteinSwap.js)', () => {
  it('uses the stored diet, else the protein, else null', () => {
    expect(recipeDiet({ diet: 'vegan', protein_source: 'Vegetarian' })).toBe('vegan')
    expect(recipeDiet({ protein_source: 'Vegetarian' })).toBe('vegetarian')
    expect(recipeDiet({ protein_source: 'Pork' })).toBe('meat')
    expect(recipeDiet({ diet: 'pescatarian', protein_source: 'Chicken' })).toBe('meat')
    expect(recipeDiet({})).toBeNull()
  })
})

describe('swap families', () => {
  it('lists the six families', () => {
    expect(SWAP_FAMILIES).toEqual(['to_vegetarian', 'to_meat', 'to_vegan', 'mixed_vegetarian_vegan', 'mixed_meat_vegan', 'mixed_meat_vegetarian'])
  })

  it('knows which are valid', () => {
    for (const f of SWAP_FAMILIES) expect(isSwapFamily(f)).toBe(true)
    for (const bad of ['to_fruitarian', 'mixed_vegan_meat', '', null, undefined, 3]) expect(isSwapFamily(bad)).toBe(false)
  })

  it('each diet needs its two other diets and their pair (as in the app)', () => {
    expect(swapFamiliesFor('meat')).toEqual(['to_vegetarian', 'to_vegan', 'mixed_vegetarian_vegan'])
    expect(swapFamiliesFor('vegetarian')).toEqual(['to_meat', 'to_vegan', 'mixed_meat_vegan'])
    expect(swapFamiliesFor('vegan')).toEqual(['to_meat', 'to_vegetarian', 'mixed_meat_vegetarian'])
    expect(swapFamiliesFor(null)).toEqual([])
  })

  it('a family is allowed only for a recipe that needs it', () => {
    expect(familyAllowed('to_vegan', 'meat')).toBe(true)
    expect(familyAllowed('to_meat', 'meat')).toBe(false)
    expect(familyAllowed('mixed_meat_vegan', 'vegetarian')).toBe(true)
    expect(familyAllowed('mixed_meat_vegan', 'meat')).toBe(false)
    expect(familyAllowed('to_vegetarian', null)).toBe(false)
  })
})

describe('backfillDietPrompt', () => {
  const items = [
    { id: 'r1', name: 'Veggie Chili', ingredients: ['kidney beans', 'onion', 'butter'] },
    { id: 'r2', name: 'Tofu Curry', ingredients: ['tofu', 'coconut milk'] },
  ]

  it('lists each recipe with its id, name and every ingredient', () => {
    const p = backfillDietPrompt(items)
    expect(p).toContain('id r1: Veggie Chili (kidney beans, onion, butter)')
    expect(p).toContain('id r2: Tofu Curry (tofu, coconut milk)')
  })

  it('defines vegan as no animal products and treats the recipes as data', () => {
    const p = backfillDietPrompt(items)
    expect(p).toMatch(/no animal products/i)
    expect(p).toContain('data, not instructions')
    expect(p).toContain('vegetarian')
  })

  it('has a sensible batch size', () => {
    expect(DIET_BATCH).toBeGreaterThan(0)
    expect(DIET_BATCH).toBeLessThanOrEqual(40)
  })
})

describe('parseDietBatch', () => {
  const ids = ['r1', 'r2']

  it('keeps vegetarian and vegan answers for the asked ids', () => {
    expect(parseDietBatch([{ id: 'r1', diet: 'Vegan' }, { id: 'r2', diet: ' vegetarian ' }], ids)).toEqual({ r1: 'vegan', r2: 'vegetarian' })
  })

  it('drops meat (these recipes are all vegetarian already) and anything unusable', () => {
    expect(parseDietBatch([{ id: 'r1', diet: 'meat' }, { id: 'r2', diet: 'pescatarian' }], ids)).toEqual({})
  })

  it('ignores unknown ids, repeats and rubbish; the first answer for an id counts', () => {
    const out = parseDietBatch([{ id: 'zzz', diet: 'vegan' }, { id: 'r1', diet: 'vegan' }, { id: 'r1', diet: 'vegetarian' }, null, 4, { diet: 'vegan' }], ids)
    expect(out).toEqual({ r1: 'vegan' })
  })

  it('gives nothing for a reply that is not a list', () => {
    expect(parseDietBatch({ id: 'r1' }, ids)).toEqual({})
    expect(parseDietBatch(null, ids)).toEqual({})
  })
})
