import { describe, it, expect } from 'vitest'
import { mergeIngredients, ingredientKey, groupSameIngredient, shoppingName } from '@/lib/ingredientMerge'

// Each recipe serves 2 and is selected at 2 servings unless a test says otherwise.
function merge(recipes, prefs) {
  const selections = recipes.map(r => ({ recipe_id: r.id, servings: r.selected ?? 2 }))
  const ingredientsMap = Object.fromEntries(recipes.map(r => [r.id, r.ingredients]))
  const recipesMap = Object.fromEntries(recipes.map(r => [r.id, { id: r.id, name: r.name ?? r.id, servings: r.servings ?? 2 }]))
  return mergeIngredients(selections, ingredientsMap, recipesMap, prefs)
}

const METRIC = { volume_unit: 'metric', mass_unit: 'metric' }
const US = { volume_unit: 'us', mass_unit: 'us' }

const ing = (name, quantity, unit = null) => ({ name, quantity, unit, preparation: null })

describe('mergeIngredients: real duplicates from the shopping list', () => {
  it('merges olive oil given as TBSP, tsp and T into one tablespoon line', () => {
    const items = merge([
      { id: 'a', name: 'Recipe A', ingredients: [ing('Olive Oil', 1, 'TBSP')] },
      { id: 'b', name: 'Recipe B', ingredients: [ing('Olive oil', 6, 'tsp')] },
      { id: 'c', name: 'Recipe C', ingredients: [ing('Olive Oil', 3, 'T')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ name: 'Olive Oil', unit: 'tbsp', computedQty: 6 })
    // Each recipe's share is shown in the merged line's unit
    expect(items[0].contributions.map(c => [c.recipeName, c.scaledQty])).toEqual([
      ['Recipe A', 1], ['Recipe B', 2], ['Recipe C', 3],
    ])
  })

  it('merges singular and plural names', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Sweet Potato', 1)] },
      { id: 'b', ingredients: [ing('Sweet Potatoes', 2)] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ name: 'Sweet Potato', unit: null, computedQty: 3 })
  })

  it('merges "veggie" and "vegetable"', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Vegetable Stock Concentrate', 1)] },
      { id: 'b', ingredients: [ing('Veggie Stock Concentrate', 0.5)] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ name: 'Vegetable Stock Concentrate', computedQty: 1.5 })
  })
})

describe('mergeIngredients: other variations that should merge', () => {
  it('merges singular and plural count units', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Garlic', 2, 'clove')] },
      { id: 'b', ingredients: [ing('Garlic', 1, 'cloves')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ unit: 'clove', computedQty: 3 })
  })

  it('treats "unit", "piece", "whole" and a blank unit as the same count', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Lime', 1, 'unit')] },
      { id: 'b', ingredients: [ing('Lime', 1, null)] },
      { id: 'c', ingredients: [ing('Lime', 1, 'whole')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ unit: null, computedQty: 3 })
  })

  it('ignores case and stray spaces in names', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Ginger ', 1, 'tbsp')] },
      { id: 'b', ingredients: [ing(' fresh  ginger', 1, 'tbsp')] },
      { id: 'c', ingredients: [ing('GINGER', 1, 'tbsp')] },
    ])
    expect(items.map(i => i.name)).toEqual(['fresh ginger', 'Ginger'])
    expect(items.find(i => i.name === 'Ginger').computedQty).toBe(2)
  })

  it('treats plural endings on the last word only', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Green Beans', 200, 'g'), ing('Cherry Tomatoes', 4), ing('Mixed Berries', 100, 'g')] },
      { id: 'b', ingredients: [ing('Green Bean', 100, 'g'), ing('Cherry Tomato', 2), ing('Mixed Berry', 50, 'g')] },
    ])
    expect(items).toHaveLength(3)
  })

  it('adds metric units of the same kind', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Butter', 100, 'g')] },
      { id: 'b', ingredients: [ing('Butter', 0.2, 'kg')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ unit: 'g', computedQty: 300 })
  })
})

describe('mergeIngredients: things that must stay separate', () => {
  it('keeps volume and weight of the same ingredient apart', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Flour', 1, 'cup')] },
      { id: 'b', ingredients: [ing('Flour', 100, 'g')] },
    ])
    expect(items).toHaveLength(2)
  })

  it('keeps different cuts and varieties apart', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Chicken Breast', 300, 'g')] },
      { id: 'b', ingredients: [ing('Chicken Thighs', 300, 'g')] },
    ])
    expect(items).toHaveLength(2)
  })

  it('keeps a measured amount and a count apart', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Garlic', 2, 'clove')] },
      { id: 'b', ingredients: [ing('Garlic', 1, 'tsp')] },
    ])
    expect(items).toHaveLength(2)
  })
})

describe('mergeIngredients: existing behaviour kept', () => {
  it('scales by selected servings, in the merged unit', () => {
    const items = merge([
      { id: 'a', selected: 4, ingredients: [ing('Olive Oil', 1, 'tbsp')] },   // ×2 → 2 tbsp
      { id: 'b', ingredients: [ing('Olive Oil', 3, 'tsp')] },                 // ×1 → 1 tbsp
    ])
    expect(items[0]).toMatchObject({ unit: 'tbsp', computedQty: 3 })
    expect(items[0].contributions[0]).toMatchObject({ scaledQty: 2, baseQty: 1, scaleFactor: 2 })
    expect(items[0].contributions[1]).toMatchObject({ scaledQty: 1, baseQty: 1, scaleFactor: 1 })
  })

  it('shows no total when any recipe gives no quantity', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Salt', 1, 'tsp')] },
      { id: 'b', ingredients: [ing('Salt', null, 'tsp')] },
    ])
    expect(items[0].computedQty).toBeNull()
  })

  it('sorts lines alphabetically by name', () => {
    const items = merge([{ id: 'a', ingredients: [ing('Zucchini', 1), ing('apple', 1), ing('Basil', 1)] }])
    expect(items.map(i => i.name)).toEqual(['apple', 'Basil', 'Zucchini'])
  })

  it('gives variants of the same line the same key', () => {
    const one = merge([{ id: 'a', ingredients: [ing('Sweet Potatoes', 1)] }])[0].key
    const two = merge([{ id: 'a', ingredients: [ing('sweet potato', 1, 'unit')] }])[0].key
    expect(one).toBe(two)
  })
})

describe("mergeIngredients: shown in the user's unit preference", () => {
  const oliveOil = [
    { id: 'a', name: 'Recipe A', ingredients: [ing('Olive Oil', 1, 'TBSP')] },
    { id: 'b', name: 'Recipe B', ingredients: [ing('Olive oil', 6, 'tsp')] },
    { id: 'c', name: 'Recipe C', ingredients: [ing('Olive Oil', 3, 'T')] },
  ]
  const butter = [
    { id: 'a', ingredients: [ing('Butter', 100, 'g')] },
    { id: 'b', ingredients: [ing('Butter', 0.2, 'kg')] },
  ]

  it('converts US volumes to metric for a metric user, line and breakdown alike', () => {
    const [item] = merge(oliveOil, METRIC)
    expect(item).toMatchObject({ name: 'Olive Oil', unit: 'mL', computedQty: 90 })
    expect(item.contributions.map(c => c.scaledQty)).toEqual([15, 30, 45])
  })

  it('leaves amounts already in the preferred system in the first recipe\'s unit', () => {
    expect(merge(oliveOil, US)[0]).toMatchObject({ unit: 'tbsp', computedQty: 6 })
    expect(merge(butter, METRIC)[0]).toMatchObject({ unit: 'g', computedQty: 300 })
  })

  it('converts metric weights to US units for a US user', () => {
    const [item] = merge(butter, US)
    expect(item.unit).toBe('oz')
    expect(item.computedQty).toBeCloseTo(300 / 28.35)
  })

  it('moves up to a larger unit when the total is big enough', () => {
    const [item] = merge([{ id: 'a', ingredients: [ing('Stock', 6, 'cups')] }], METRIC)
    expect(item.unit).toBe('L')
    expect(item.computedQty).toBeCloseTo(1.44)
  })

  it('converts the recipe amount and the scaled amount in the breakdown', () => {
    const [item] = merge([{ id: 'a', selected: 4, ingredients: [ing('Olive Oil', 1, 'tbsp')] }], METRIC)
    expect(item.contributions[0]).toMatchObject({ baseQty: 15, scaledQty: 30, scaleFactor: 2 })
  })

  it('does not touch counts', () => {
    const [item] = merge([{ id: 'a', ingredients: [ing('Garlic', 2, 'cloves')] }], METRIC)
    expect(item).toMatchObject({ unit: 'clove', computedQty: 2 })
  })

  it('gives measured lines a different key per unit system, so saved ticks are not misread', () => {
    expect(merge(butter, METRIC)[0].key).not.toBe(merge(butter, US)[0].key)
    const garlic = [{ id: 'a', ingredients: [ing('Garlic', 2, 'cloves')] }]
    expect(merge(garlic, METRIC)[0].key).toBe(merge(garlic, US)[0].key)
  })
})

// The name part of a merged line's key, on its own: what a household's ingredient
// mapping ("olive oil" → an AH product) is stored under.
describe('ingredientKey', () => {
  it('is the same for spellings the shopping list already merges', () => {
    expect(ingredientKey('Olive Oil')).toBe('olive oil')
    expect(ingredientKey('  olive   oils ')).toBe('olive oil')
    expect(ingredientKey('Sweet Potatoes')).toBe(ingredientKey('sweet potato'))
    expect(ingredientKey('Veggie Stock Concentrate')).toBe(ingredientKey('Vegetable Stock Concentrate'))
  })

  it('keeps different cuts and kinds apart', () => {
    expect(ingredientKey('Chicken Breast')).not.toBe(ingredientKey('Chicken Thighs'))
    expect(ingredientKey('Extra Virgin Olive Oil')).not.toBe(ingredientKey('Olive Oil'))
  })

  it('matches the name part of the merged line key', () => {
    const [item] = mergeIngredients(
      [{ recipe_id: 'a', servings: 2 }],
      { a: [{ name: 'Sweet Potatoes', quantity: 2, unit: null }] },
      { a: { id: 'a', name: 'A', servings: 2 } },
    )
    expect(item.key.split('|')[0]).toBe(ingredientKey('Sweet Potatoes'))
  })

  it('is empty for a missing name', () => {
    expect(ingredientKey('')).toBe('')
    expect(ingredientKey(null)).toBe('')
    expect(ingredientKey(undefined)).toBe('')
  })
})

describe('mergeIngredients: name variants from the shopping list (1 Dec)', () => {
  it('merges cilantro and fresh coriander (the same herb, US and UK names)', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Cilantro', 14.18, 'g')] },
      { id: 'b', ingredients: [ing('fresh coriander', 20, 'g')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].computedQty).toBeCloseTo(34.18)
  })

  it('merges chicken breast whether or not it says boneless and skinless', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Boneless Skinless Chicken Breast', 226.8, 'g')] },
      { id: 'b', ingredients: [ing('Chicken breast', 250, 'g')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].computedQty).toBeCloseTo(476.8)
  })

  it('merges cashewnuts with the Dutch-English "cashewnotes" and with "cashew nuts" / "cashews"', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('Roasted cashewnotes', 40, 'g')] },
      { id: 'b', ingredients: [ing('roasted cashewnuts', 40, 'g')] },
      { id: 'c', ingredients: [ing('Roasted cashew nuts', 10, 'g')] },
      { id: 'd', ingredients: [ing('roasted cashews', 10, 'g')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].computedQty).toBe(100)
  })
})

describe('ingredientKey: name variants (1 Dec)', () => {
  it('reads cilantro as coriander, and ignores "fresh"', () => {
    expect(ingredientKey('Cilantro')).toBe(ingredientKey('fresh coriander'))
    expect(ingredientKey('fresh cilantro')).toBe(ingredientKey('Coriander'))
  })
  it('ignores "fresh" only for herbs', () => {
    expect(ingredientKey('fresh parsley')).toBe(ingredientKey('Parsley'))
    expect(ingredientKey('fresh pasta')).not.toBe(ingredientKey('pasta'))
  })
  it('keeps ground coriander and coriander seeds apart from the herb', () => {
    expect(ingredientKey('ground coriander')).not.toBe(ingredientKey('fresh coriander'))
    expect(ingredientKey('coriander seeds')).not.toBe(ingredientKey('fresh coriander'))
  })
  it('ignores boneless and skinless, but keeps the cut', () => {
    expect(ingredientKey('Boneless, Skinless Chicken Thighs')).toBe(ingredientKey('chicken thigh'))
    expect(ingredientKey('Boneless Skinless Chicken Breast')).not.toBe(ingredientKey('chicken thighs'))
  })
  it('keeps roasted and plain cashews apart', () => {
    expect(ingredientKey('roasted cashews')).not.toBe(ingredientKey('cashews'))
    expect(ingredientKey('cashewnoten')).toBe(ingredientKey('cashew nuts'))
  })
})

// Chris's shopping list of 7 Dec 2026: lines that should have added up.
describe('mergeIngredients: shopping list of 7 Dec', () => {
  const line = (items, name) => items.find(i => ingredientKey(i.name) === ingredientKey(name))

  it('merges "extra virgin" and "extra-virgin" olive oil, but keeps plain olive oil apart', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('extra virgin olive oil', 4, 'tbsp'), ing('olive oil', 4, 'tbsp')] },
      { id: 'b', ingredients: [ing('extra-virgin olive oil', 2, 'tbsp')] },
    ])
    expect(items).toHaveLength(2)
    expect(line(items, 'extra virgin olive oil')).toMatchObject({ unit: 'tbsp', computedQty: 6 })
    expect(line(items, 'olive oil')).toMatchObject({ computedQty: 4 })
  })

  it('adds low-sodium and regular vegetable broth, converting pints and cups', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('low-sodium vegetable broth', 1.67, 'pint')] },
      { id: 'b', ingredients: [ing('vegetable broth', 2.25, 'cup')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].unit).toBe('pint')
    expect(items[0].computedQty).toBeCloseTo(1.67 + 2.25 / 2, 2)
  })

  it('reads "boneless, skinless chicken breast" and "chicken breast with Mediterranean spices" as chicken breast', () => {
    expect(ingredientKey('boneless, skinless chicken breast')).toBe('chicken breast')
    expect(ingredientKey('chicken breast with Mediterranean spices')).toBe('chicken breast')
    expect(ingredientKey('chicken thighs')).not.toBe('chicken breast')
  })

  it('counts lime zest as limes (about 2 tsp of zest per lime), rounded up', () => {
    const items = merge([{ id: 'a', ingredients: [ing('lime zest', 0.67, 'tsp')] }])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ name: 'lime', unit: null, computedQty: 1 })
  })

  it('zest and juice share limes: the larger count, not the sum', () => {
    const one = merge([
      { id: 'a', ingredients: [ing('lime zest', 0.67, 'tsp')] },
      { id: 'b', ingredients: [ing('lime', 1)] },
    ])
    expect(one).toHaveLength(1)
    expect(one[0].computedQty).toBe(1)
    const three = merge([
      { id: 'a', ingredients: [ing('lime zest', 6, 'tsp')] },
      { id: 'b', ingredients: [ing('lime', 2)] },
    ])
    expect(three[0].computedQty).toBe(3)
    // Limes for juice in two recipes still add up
    const juice = merge([
      { id: 'a', ingredients: [ing('lime', 1)] },
      { id: 'b', ingredients: [ing('lime', 1)] },
    ])
    expect(juice[0].computedQty).toBe(2)
  })

  it('turns fresh herbs measured by volume into weight (1 cup chopped ≈ 30 g) so they add up', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('fresh flat-leaf parsley', 0.71, 'oz')] },
      { id: 'b', ingredients: [ing('fresh parsley', 0.25, 'cup')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].unit).toBe('oz')
    expect(items[0].computedQty).toBeCloseTo(0.71 + 7.5 / 28.3495, 2)
  })

  it('keeps dried parsley apart from fresh', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('fresh parsley', 0.25, 'cup')] },
      { id: 'b', ingredients: [ing('dried parsley', 1, 'tsp')] },
    ])
    expect(items).toHaveLength(2)
  })

  it('merges adobo sauce with chipotle peppers in adobo sauce', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('adobo sauce', 0.67, 'tbsp')] },
      { id: 'b', ingredients: [ing('chipotle peppers in adobo sauce', 1.33, 'tbsp')] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].computedQty).toBeCloseTo(2, 5)
  })

  it('makes one "salt" and one "black pepper" line, without amounts', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('salt', null), ing('black pepper', null)] },
      { id: 'b', ingredients: [ing('pepper and salt', null)] },
      { id: 'c', ingredients: [ing('salt', 1, 'tsp'), ing('Salt & Pepper', null)] },
    ])
    expect(items.map(i => [i.name, i.computedQty, i.unit])).toEqual([['black pepper', null, null], ['salt', null, null]])
  })

  it('keeps plant-based butter and milk, and salted vs unsalted butter, apart', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('plant-based butter', 4, 'tbsp'), ing('plant-based milk', 2, 'tbsp')] },
      { id: 'b', ingredients: [ing('unsalted butter', 5.33, 'tbsp'), ing('milk', 1.33, 'cup'), ing('salted butter', 1, 'tbsp')] },
    ])
    expect(items).toHaveLength(5)
  })
})

describe('groupSameIngredient (one shopping-list line per ingredient, 7 Dec)', () => {
  it('shows the same ingredient in two kinds of unit as one line: 1 tbsp + 2', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('garlic', 1, 'tbsp')] },
      { id: 'b', ingredients: [ing('garlic', 2)] },
    ])
    expect(items).toHaveLength(2) // still two amounts: volume and pieces don't add up
    const groups = groupSameIngredient(items)
    expect(groups).toHaveLength(1)
    expect(groups[0].items).toHaveLength(2)
    expect(groups[0].amountText).toBe('1 tbsp + 2')
  })

  it('shows cups, teaspoons and tablespoons as fractions on the shopping list', () => {
    const items = [
      { key: 'flour|volume:us', name: 'flour', computedQty: 1.5, unit: 'cup' },
      { key: 'flour|count:', name: 'flour', computedQty: 2, unit: null },
      { key: 'salt|volume:us', name: 'salt', computedQty: 0.333, unit: 'tsp' },
      { key: 'rice|mass:us', name: 'rice', computedQty: 1.5, unit: 'lb' },
    ]
    const groups = groupSameIngredient(items)
    expect(groups.map(g => g.amountText)).toEqual(['1½ cup + 2', '⅓ tsp', '1.5 lb'])
  })

  it('leaves single items alone', () => {
    const items = merge([{ id: 'a', ingredients: [ing('honey', 4, 'tsp'), ing('lemon', 2)] }])
    const groups = groupSameIngredient(items)
    expect(groups.map(g => [g.name, g.items.length, g.amountText])).toEqual([['honey', 1, '4 tsp'], ['lemon', 1, '2']])
  })
})

// Screenshots of 7 Dec 2026: the list showed preparation notes and stray commas.
describe('shoppingName (what the shopping list shows)', () => {
  it('tidies stray commas and spaces', () => {
    expect(shoppingName('lime, ')).toBe('lime')
    expect(shoppingName('lime, , grated')).toBe('lime, grated')
    expect(shoppingName('  canned chickpeas,  rinsed and drained ')).toBe('canned chickpeas, rinsed and drained')
  })
})

describe('groupSameIngredient names', () => {
  it('uses the plain ingredient name when the spellings differ', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('boneless, skinless chicken breast', 0.5, 'lb')] },
      { id: 'b', ingredients: [ing('chicken breast with Mediterranean spices', 0.25, 'lb')] },
    ])
    expect(groupSameIngredient(items)[0].name).toBe('chicken breast')
  })
  it('keeps the recipe\'s wording when there is one spelling', () => {
    const items = merge([{ id: 'a', ingredients: [ing('Garlic clove', 3), ing('garlic clove', 1, 'tsp')] }])
    expect(groupSameIngredient(items)[0].name).toBe('Garlic clove')
  })
})

describe('lime zest line', () => {
  it('is called "lime", without the zest\'s preparation', () => {
    const items = merge([{ id: 'a', ingredients: [{ name: 'lime zest', quantity: 0.67, unit: 'tsp', preparation: 'grated' }] }])
    expect(items[0].name).toBe('lime')
    expect(items[0].preparation).toBeNull()
  })
})

// 7 Dec 2026 (Chris): "0.5 lb + 2" chicken breasts should be one weight.
describe('chicken breast counted in pieces', () => {
  it('counts each breast as about 225 g, so pieces and weights add up', () => {
    const items = merge([
      { id: 'a', ingredients: [ing('boneless, skinless chicken breast', 0.5, 'lb')] },
      { id: 'b', ingredients: [ing('chicken breast with Mediterranean spices', 2)] },
    ])
    expect(items).toHaveLength(1)
    expect(items[0].unit).toBe('lb')
    expect(items[0].computedQty).toBeCloseTo(0.5 + 450 / 453.6, 2)
    expect(items[0].name).toBe('chicken breast')
  })
  it('shows a recipe that only counts breasts by weight too', () => {
    const items = merge([{ id: 'a', ingredients: [ing('chicken breasts', 2)] }])
    expect(items[0]).toMatchObject({ unit: 'g', computedQty: 450 })
  })
  it('leaves thighs and other cuts as they are', () => {
    const items = merge([{ id: 'a', ingredients: [ing('chicken thighs', 4)] }])
    expect(items[0]).toMatchObject({ unit: null, computedQty: 4 })
  })
})
