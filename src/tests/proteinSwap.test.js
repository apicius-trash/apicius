import { describe, it, expect } from 'vitest'
import {
  SWAP_MODES, swapModesFor, applySwap, swapIngredientsMap, swapThinkingIcon,
  recipeDiet, swapFamiliesFor, swapChoicesFor, sharedApplies,
  swapMenuFor, choiceIdFor, choiceKeepsOption, swapLabel, missingSwapFamilies, offeredSwapMenu, sharedSwapChoice,
  swapFamilyLabel, missingSwapText, swapFillProgressText,
} from '@/lib/proteinSwap'

// A recipe's ingredients as the app loads them (amounts for the recipe's own servings).
const ing = (id, name, quantity, unit = null, extra = {}) => ({
  id, name, canonical_name: name.toLowerCase(), quantity, unit, preparation: null, display_order: Number(id), ...extra,
})
const recipe = {
  ingredients: [
    ing('1', 'Chicken thighs', 500, 'g'),
    ing('2', 'Chicken stock', 500, 'mL'),
    ing('3', 'Onion', 1),
    ing('4', 'Fish sauce', 1, 'tbsp'),
  ],
  steps: ['Brown the chicken.', 'Add the stock and simmer.'],
}

// A saved Gemini option (recipe_swaps row): each change is a "portion" change (the
// protein itself, split in Half & half) or a "shared" change (goes into the whole dish).
const toVeg = {
  direction: 'to_vegetarian',
  changes: [
    { kind: 'portion', replaces: ['Chicken thighs'], add: { name: 'Halloumi', canonical_name: 'halloumi', quantity: 400, unit: 'g', preparation: 'sliced' } },
    { kind: 'shared', replaces: ['Chicken stock'], add: { name: 'Vegetable stock', canonical_name: 'vegetable stock', quantity: 500, unit: 'mL', preparation: null } },
    { kind: 'shared', replaces: ['Fish sauce'], add: { name: 'Soy sauce', canonical_name: 'soy sauce', quantity: 1, unit: 'tbsp', preparation: null } },
  ],
  steps_all: ['Fry the halloumi.', 'Add the vegetable stock and simmer.'],
  steps_half: ['Brown the chicken in one pan and fry the halloumi in another.', 'Add the vegetable stock to both and simmer.'],
}

const names = (list) => list.map(i => `${i.name}${i.quantity != null ? ` ${i.quantity}` : ''}`)

describe('swapModesFor', () => {
  it('offers vegetarian swaps for a recipe with meat or fish', () => {
    expect(swapModesFor({ protein_source: 'Chicken' })).toEqual({ direction: 'to_vegetarian', modes: ['original', 'all', 'half'] })
    expect(swapModesFor({ protein_source: 'Seafood' }).direction).toBe('to_vegetarian')
  })

  it('offers meat swaps for a vegetarian recipe', () => {
    expect(swapModesFor({ protein_source: 'Vegetarian' })).toEqual({ direction: 'to_meat', modes: ['original', 'all', 'half'] })
  })

  it('offers nothing when the protein is unknown', () => {
    expect(swapModesFor({ protein_source: null })).toBeNull()
    expect(swapModesFor({})).toBeNull()
  })

  it('names the modes for both directions', () => {
    expect(SWAP_MODES.to_vegetarian.all).toBe('All vegetarian')
    expect(SWAP_MODES.to_meat.all).toBe('All with meat')
    expect(SWAP_MODES.to_vegetarian.half).toBe('Half & half')
  })
})

describe('applySwap', () => {
  it('changes nothing for the original or without a swap', () => {
    expect(applySwap({ ...recipe, swap: toVeg, mode: 'original' })).toEqual(recipe)
    expect(applySwap({ ...recipe, swap: null, mode: 'all' })).toEqual(recipe)
  })

  it('All vegetarian: replaces the protein and every shared ingredient, and uses the swap steps', () => {
    const out = applySwap({ ...recipe, swap: toVeg, mode: 'all' })
    expect(names(out.ingredients)).toEqual(['Halloumi 400', 'Vegetable stock 500', 'Onion 1', 'Soy sauce 1'])
    expect(out.steps).toEqual(toVeg.steps_all)
  })

  it('keeps each new ingredient where the one it replaces was', () => {
    const out = applySwap({ ...recipe, swap: toVeg, mode: 'all' })
    expect(out.ingredients.map(i => i.display_order)).toEqual([1, 2, 3, 4])
  })

  it('marks what the swap added, with ids that cannot clash with real ones', () => {
    const out = applySwap({ ...recipe, swap: toVeg, mode: 'all' })
    expect(out.ingredients[0]).toMatchObject({ id: 'swap:0', swap: 'added', preparation: 'sliced' })
    expect(out.ingredients[2]).toEqual(recipe.ingredients[2])
  })

  it('Half & half to vegetarian: halves the protein both ways, but shared ingredients go fully vegetarian', () => {
    const out = applySwap({ ...recipe, swap: toVeg, mode: 'half' })
    expect(names(out.ingredients)).toEqual(['Chicken thighs 250', 'Halloumi 200', 'Vegetable stock 500', 'Onion 1', 'Soy sauce 1'])
    expect(out.ingredients[0].swap).toBe('halved')
    expect(out.steps).toEqual(toVeg.steps_half)
  })

  const toMeat = {
    direction: 'to_meat',
    changes: [
      { kind: 'portion', replaces: ['Chickpeas'], add: { name: 'Chicken breast', canonical_name: 'chicken', quantity: 300, unit: 'g', preparation: null } },
      { kind: 'shared', replaces: ['Vegetable stock'], add: { name: 'Chicken stock', canonical_name: 'chicken stock', quantity: 500, unit: 'mL', preparation: null } },
    ],
    steps_all: ['Cook the chicken.'],
    steps_half: null,
  }
  const veggie = {
    ingredients: [ing('1', 'Chickpeas', 2, 'can'), ing('2', 'Vegetable stock', 500, 'mL')],
    steps: ['Simmer the chickpeas.'],
  }

  it('All with meat: shared changes apply', () => {
    const out = applySwap({ ...veggie, swap: toMeat, mode: 'all' })
    expect(names(out.ingredients)).toEqual(['Chicken breast 300', 'Chicken stock 500'])
  })

  it('Half & half to meat: the shared base stays vegetarian, so the vegetarian half really is', () => {
    const out = applySwap({ ...veggie, swap: toMeat, mode: 'half' })
    expect(names(out.ingredients)).toEqual(['Chickpeas 1', 'Chicken breast 150', 'Vegetable stock 500'])
  })

  it('falls back to the all steps, then the recipe steps, when a step list is missing', () => {
    expect(applySwap({ ...veggie, swap: toMeat, mode: 'half' }).steps).toEqual(['Cook the chicken.'])
    expect(applySwap({ ...veggie, swap: { ...toMeat, steps_all: null }, mode: 'all' }).steps).toEqual(veggie.steps)
  })

  it('matches the replaced ingredient by name or base name, ignoring case and spaces', () => {
    const swap = { ...toVeg, changes: [{ kind: 'portion', replaces: ['  chicken THIGHS '], add: toVeg.changes[0].add }] }
    expect(names(applySwap({ ...recipe, swap, mode: 'all' }).ingredients)[0]).toBe('Halloumi 400')
    const byBase = { ...toVeg, changes: [{ kind: 'shared', replaces: ['chicken stock'], add: null }] }
    expect(names(applySwap({ ...recipe, swap: byBase, mode: 'all' }).ingredients)).toEqual(['Chicken thighs 500', 'Onion 1', 'Fish sauce 1'])
  })

  it('a change that only removes: gone in All, halved in Half & half for a portion change', () => {
    const swap = { ...toVeg, changes: [{ kind: 'portion', replaces: ['Chicken thighs'], add: null }] }
    expect(names(applySwap({ ...recipe, swap, mode: 'all' }).ingredients)).toEqual(['Chicken stock 500', 'Onion 1', 'Fish sauce 1'])
    expect(names(applySwap({ ...recipe, swap, mode: 'half' }).ingredients)[0]).toBe('Chicken thighs 250')
  })

  it('a change that only adds: added at the end, halved in Half & half for a portion change', () => {
    const swap = { ...toVeg, changes: [{ kind: 'portion', replaces: [], add: { name: 'Tofu', canonical_name: 'tofu', quantity: 300, unit: 'g', preparation: null } }] }
    expect(names(applySwap({ ...recipe, swap, mode: 'all' }).ingredients).at(-1)).toBe('Tofu 300')
    expect(names(applySwap({ ...recipe, swap, mode: 'half' }).ingredients).at(-1)).toBe('Tofu 150')
  })

  it('halves the weight estimate with the quantity in Half & half; a swapped-in line has none yet', () => {
    const weighed = { ...recipe, ingredients: recipe.ingredients.map(i => ({ ...i, weight_g: 400 })) }
    const out = applySwap({ ...weighed, swap: toVeg, mode: 'half' })
    expect(out.ingredients[0].weight_g).toBe(200)
    expect(out.ingredients[1].swap).toBe('added')
    expect(out.ingredients[1].weight_g).toBeUndefined()
    expect(out.ingredients[3]).toMatchObject({ name: 'Onion', weight_g: 400 })
  })

  it('keeps an unknown amount unknown when halving', () => {
    const r = { ingredients: [ing('1', 'Chicken thighs', null)], steps: [] }
    expect(applySwap({ ...r, swap: toVeg, mode: 'half' }).ingredients[0].quantity).toBeNull()
  })

  it('ignores a change whose ingredient is not in the recipe (no add, no remove)', () => {
    const swap = { ...toVeg, changes: [{ kind: 'portion', replaces: ['Beef'], add: { name: 'Tofu', canonical_name: 'tofu', quantity: 300, unit: 'g', preparation: null } }] }
    expect(applySwap({ ...recipe, swap, mode: 'all' }).ingredients).toEqual(recipe.ingredients)
  })

  it('never changes the lists it was given', () => {
    const copy = JSON.parse(JSON.stringify(recipe))
    applySwap({ ...recipe, swap: toVeg, mode: 'half' })
    expect(recipe).toEqual(copy)
  })
})

describe('swapIngredientsMap', () => {
  // The Shopping tab and the AH preview merge ingredients per recipe; a swapped pick's
  // ingredients go through applySwap first.
  const map = { r1: recipe.ingredients, r2: [ing('9', 'Rice', 150, 'g')] }

  it('swaps the ingredients of picks that have a swap, leaves the others alone', () => {
    const out = swapIngredientsMap(
      [{ recipe_id: 'r1', servings: 2, swap_id: 's1', swap_mode: 'all' }, { recipe_id: 'r2', servings: 2 }],
      map,
      { s1: toVeg },
    )
    expect(names(out.r1)).toEqual(['Halloumi 400', 'Vegetable stock 500', 'Onion 1', 'Soy sauce 1'])
    expect(out.r2).toBe(map.r2)
  })

  it('uses the original when the swap is not loaded (yet)', () => {
    const out = swapIngredientsMap([{ recipe_id: 'r1', servings: 2, swap_id: 'gone', swap_mode: 'half' }], map, {})
    expect(out.r1).toBe(map.r1)
  })

  it('does not change the map it was given', () => {
    swapIngredientsMap([{ recipe_id: 'r1', servings: 2, swap_id: 's1', swap_mode: 'half' }], map, { s1: toVeg })
    expect(map.r1).toBe(recipe.ingredients)
  })
})

// 7 Dec 2026: an animation while Gemini looks for swaps — the old protein on the left,
// the new one on the right, with dots travelling between them.
describe('swapThinkingIcon', () => {
  it('drumstick to leaf for all vegetarian, leaf to drumstick for all with meat', () => {
    expect(swapThinkingIcon('to_vegetarian', 'all')).toEqual({ from: 'drumstick', to: 'leaf' })
    expect(swapThinkingIcon('to_meat', 'all')).toEqual({ from: 'leaf', to: 'drumstick' })
  })
  it('half & half ends on both, starting from the recipe\'s own protein', () => {
    expect(swapThinkingIcon('to_vegetarian', 'half')).toEqual({ from: 'drumstick', to: 'both' })
    expect(swapThinkingIcon('to_meat', 'half')).toEqual({ from: 'leaf', to: 'both' })
  })
  it('nothing for the original', () => {
    expect(swapThinkingIcon('to_vegetarian', 'original')).toBeNull()
  })
})

// --- Vegan swaps (docs/adr/0027) ---

describe('recipeDiet', () => {
  it('uses the stored diet when it is one of the three', () => {
    expect(recipeDiet({ diet: 'vegan', protein_source: 'Vegetarian' })).toBe('vegan')
    expect(recipeDiet({ diet: 'meat', protein_source: 'Chicken' })).toBe('meat')
    expect(recipeDiet({ diet: 'vegetarian', protein_source: 'Vegetarian' })).toBe('vegetarian')
  })

  it('falls back to the protein: Vegetarian means vegetarian, any other protein means meat', () => {
    expect(recipeDiet({ protein_source: 'Vegetarian' })).toBe('vegetarian')
    expect(recipeDiet({ protein_source: 'Beef' })).toBe('meat')
    expect(recipeDiet({ diet: null, protein_source: 'Seafood' })).toBe('meat')
  })

  it('ignores a stored diet that is not one of the three', () => {
    expect(recipeDiet({ diet: 'pescatarian', protein_source: 'Chicken' })).toBe('meat')
  })

  it('is null when nothing is known', () => {
    expect(recipeDiet({})).toBeNull()
    expect(recipeDiet({ protein_source: null, diet: null })).toBeNull()
    expect(recipeDiet(null)).toBeNull()
  })
})

describe('swapFamiliesFor', () => {
  it('lists the two other diets and their pair for each diet', () => {
    expect(swapFamiliesFor('meat')).toEqual(['to_vegetarian', 'to_vegan', 'mixed_vegetarian_vegan'])
    expect(swapFamiliesFor('vegetarian')).toEqual(['to_meat', 'to_vegan', 'mixed_meat_vegan'])
    expect(swapFamiliesFor('vegan')).toEqual(['to_meat', 'to_vegetarian', 'mixed_meat_vegetarian'])
  })

  it('is empty for an unknown diet', () => {
    expect(swapFamiliesFor(null)).toEqual([])
    expect(swapFamiliesFor('fruitarian')).toEqual([])
  })
})

describe('swapChoicesFor', () => {
  const ids = (r) => swapChoicesFor(r).choices.map(c => c.id)
  const families = (r) => swapChoicesFor(r).choices.map(c => c.family)

  it('is null when the diet is unknown', () => {
    expect(swapChoicesFor({})).toBeNull()
  })

  it('a meat recipe: Original, everyone vegetarian or vegan, and the three pairs', () => {
    const r = { protein_source: 'Chicken' }
    expect(swapChoicesFor(r).diet).toBe('meat')
    expect(ids(r)).toEqual(['original', 'all_vegetarian', 'all_vegan', 'half_meat_vegetarian', 'half_meat_vegan', 'half_vegetarian_vegan'])
    expect(families(r)).toEqual([null, 'to_vegetarian', 'to_vegan', 'to_vegetarian', 'to_vegan', 'mixed_vegetarian_vegan'])
    expect(swapChoicesFor(r).choices.map(c => c.mode)).toEqual(['original', 'all', 'all', 'half', 'half', 'half'])
  })

  it('a vegetarian recipe: the pair of meat and vegan is the mixed family', () => {
    const r = { protein_source: 'Vegetarian' }
    expect(ids(r)).toEqual(['original', 'all_meat', 'all_vegan', 'half_meat_vegetarian', 'half_meat_vegan', 'half_vegetarian_vegan'])
    expect(families(r)).toEqual([null, 'to_meat', 'to_vegan', 'to_meat', 'mixed_meat_vegan', 'to_vegan'])
  })

  it('a vegan recipe (stored diet): the pair of meat and vegetarian is the mixed family', () => {
    const r = { protein_source: 'Vegetarian', diet: 'vegan' }
    expect(ids(r)).toEqual(['original', 'all_meat', 'all_vegetarian', 'half_meat_vegetarian', 'half_meat_vegan', 'half_vegetarian_vegan'])
    expect(families(r)).toEqual([null, 'to_meat', 'to_vegetarian', 'mixed_meat_vegetarian', 'to_meat', 'to_vegetarian'])
  })

  it('tells the page whether a choice is for everyone or a pair, with the diets and a label', () => {
    const { choices } = swapChoicesFor({ protein_source: 'Chicken' })
    expect(choices[0]).toMatchObject({ kind: 'original', diets: ['meat'], label: 'Original' })
    expect(choices[1]).toMatchObject({ kind: 'everyone', diets: ['vegetarian'], label: 'All vegetarian' })
    expect(choices[2]).toMatchObject({ kind: 'everyone', diets: ['vegan'], label: 'All vegan' })
    expect(choices[5]).toMatchObject({ kind: 'pair', diets: ['vegetarian', 'vegan'], label: 'Vegetarian + vegan' })
    expect(choices[3].label).toBe('Meat + vegetarian')
  })
})

describe('sharedApplies (the strictest diet served decides shared ingredients)', () => {
  it('always applies when everyone gets the new diet', () => {
    for (const direction of ['to_meat', 'to_vegetarian', 'to_vegan']) {
      for (const diet of ['meat', 'vegetarian', 'vegan']) expect(sharedApplies(direction, 'all', diet)).toBe(true)
    }
  })

  it('half and half: applies when the dish ends up stricter than the recipe', () => {
    expect(sharedApplies('to_vegetarian', 'half', 'meat')).toBe(true)
    expect(sharedApplies('to_vegan', 'half', 'meat')).toBe(true)
    expect(sharedApplies('to_vegan', 'half', 'vegetarian')).toBe(true)
  })

  it('half and half: does not apply when the stricter half is the original', () => {
    expect(sharedApplies('to_meat', 'half', 'vegetarian')).toBe(false)
    expect(sharedApplies('to_meat', 'half', 'vegan')).toBe(false)
    expect(sharedApplies('to_vegetarian', 'half', 'vegan')).toBe(false)
  })

  it('a pair of the two other diets always applies', () => {
    for (const direction of ['mixed_vegetarian_vegan', 'mixed_meat_vegan', 'mixed_meat_vegetarian']) {
      expect(sharedApplies(direction, 'half', null)).toBe(true)
    }
  })

  it('without the recipe diet, the old directions keep their meaning', () => {
    expect(sharedApplies('to_vegetarian', 'half')).toBe(true)
    expect(sharedApplies('to_meat', 'half')).toBe(false)
  })

  it('never applies for the original or without a swap', () => {
    expect(sharedApplies('to_vegan', 'original', 'meat')).toBe(false)
    expect(sharedApplies(null, 'half', 'meat')).toBe(false)
  })
})

describe('applySwap with a vegan diet', () => {
  const dairy = {
    ingredients: [ing('1', 'Halloumi', 200, 'g'), ing('2', 'Butter', 2, 'tbsp'), ing('3', 'Onion', 1)],
    steps: ['Fry the halloumi in butter.'],
  }
  const toVegan = {
    direction: 'to_vegan',
    changes: [
      { kind: 'portion', replaces: ['Halloumi'], add: { name: 'Smoked tofu', canonical_name: 'tofu', quantity: 200, unit: 'g', preparation: null } },
      { kind: 'shared', replaces: ['Butter'], add: { name: 'Plant butter', canonical_name: 'plant butter', quantity: 2, unit: 'tbsp', preparation: null } },
    ],
    steps_all: ['Fry the tofu in plant butter.'],
    steps_half: ['Fry the halloumi and the tofu side by side, both in plant butter.'],
  }

  it('half and half from vegetarian to vegan: the protein is split, the butter is plant butter for everyone', () => {
    const out = applySwap({ ...dairy, swap: toVegan, mode: 'half', diet: 'vegetarian' })
    expect(names(out.ingredients)).toEqual(['Halloumi 100', 'Smoked tofu 100', 'Plant butter 2', 'Onion 1'])
    expect(out.steps).toEqual(toVegan.steps_half)
  })

  it('all vegan: everything is replaced', () => {
    expect(names(applySwap({ ...dairy, swap: toVegan, mode: 'all', diet: 'vegetarian' }).ingredients)).toEqual(['Smoked tofu 200', 'Plant butter 2', 'Onion 1'])
  })

  const veganRecipe = {
    ingredients: [ing('1', 'Tofu', 300, 'g'), ing('2', 'Vegetable stock', 500, 'mL')],
    steps: ['Simmer the tofu.'],
  }
  const veganToVeg = {
    direction: 'to_vegetarian',
    changes: [
      { kind: 'portion', replaces: ['Tofu'], add: { name: 'Paneer', canonical_name: 'paneer', quantity: 300, unit: 'g', preparation: null } },
      { kind: 'shared', replaces: ['Vegetable stock'], add: { name: 'Cheese rind broth', canonical_name: 'broth', quantity: 500, unit: 'mL', preparation: null } },
    ],
    steps_all: ['Simmer the paneer.'],
    steps_half: ['Simmer the tofu and the paneer.'],
  }

  it('half and half from vegan to vegetarian: the shared base stays vegan', () => {
    const out = applySwap({ ...veganRecipe, swap: veganToVeg, mode: 'half', diet: 'vegan' })
    expect(names(out.ingredients)).toEqual(['Tofu 150', 'Paneer 150', 'Vegetable stock 500'])
  })

  it('a pair of the two other diets: the protein goes entirely, one replacement per half, shared for everyone', () => {
    const mixed = {
      direction: 'mixed_vegetarian_vegan',
      changes: [
        { kind: 'portion', replaces: ['Chicken thighs'],
          add: { name: 'Halloumi', canonical_name: 'halloumi', quantity: 400, unit: 'g', preparation: 'sliced' },
          add_strict: { name: 'Firm tofu', canonical_name: 'tofu', quantity: 300, unit: 'g', preparation: 'cubed' } },
        { kind: 'shared', replaces: ['Chicken stock'], add: { name: 'Vegetable stock', canonical_name: 'vegetable stock', quantity: 500, unit: 'mL', preparation: null } },
      ],
      steps_all: [],
      steps_half: ['Fry the halloumi in one pan and the tofu in another.', 'Add the vegetable stock to both.'],
    }
    const out = applySwap({ ...recipe, swap: mixed, mode: 'half', diet: 'meat' })
    expect(names(out.ingredients)).toEqual(['Halloumi 200', 'Firm tofu 150', 'Vegetable stock 500', 'Onion 1', 'Fish sauce 1'])
    expect(out.ingredients[0].swap).toBe('added')
    expect(out.ingredients[1].swap).toBe('added')
    expect(out.steps).toEqual(mixed.steps_half)
  })

  it('a pair change with only one replacement still removes the original protein', () => {
    const mixed = {
      direction: 'mixed_vegetarian_vegan',
      changes: [{ kind: 'portion', replaces: ['Chicken thighs'], add: null, add_strict: { name: 'Firm tofu', quantity: 300, unit: 'g' } }],
      steps_half: ['Cook.'],
    }
    const out = applySwap({ ...recipe, swap: mixed, mode: 'half', diet: 'meat' })
    expect(names(out.ingredients).slice(0, 2)).toEqual(['Firm tofu 150', 'Chicken stock 500'])
  })

  it('a swapped-in line keeps its weight estimate, halved when it feeds half the servings', () => {
    const weighed = { ...toVeg, changes: [{ ...toVeg.changes[0], add: { ...toVeg.changes[0].add, weight_g: 600 } }] }
    expect(applySwap({ ...recipe, swap: weighed, mode: 'all' }).ingredients[0].weight_g).toBe(600)
    expect(applySwap({ ...recipe, swap: weighed, mode: 'half' }).ingredients[1].weight_g).toBe(300)
  })

  it('swapIngredientsMap uses the recipe diet when it is given', () => {
    const selections = [{ recipe_id: 'r1', swap_id: 's1', swap_mode: 'half' }]
    const map = { r1: veganRecipe.ingredients }
    const swaps = { s1: veganToVeg }
    expect(names(swapIngredientsMap(selections, map, swaps, { r1: 'vegan' }).r1)).toEqual(['Tofu 150', 'Paneer 150', 'Vegetable stock 500'])
    // Without it, to_vegetarian is read as coming from meat, as before.
    expect(names(swapIngredientsMap(selections, map, swaps).r1)).toEqual(['Tofu 150', 'Paneer 150', 'Cheese rind broth 500'])
  })
})

// --- Vegan swaps, the two-step menu (docs/adr/0027) ---

describe('swapMenuFor', () => {
  it('a meat recipe: everyone → original meat, vegetarian, vegan; half and half → the three pairs', () => {
    const menu = swapMenuFor({ protein_source: 'Chicken' })
    expect(menu.diet).toBe('meat')
    expect(menu.everyone.map((c) => [c.id, c.label, c.family, c.mode])).toEqual([
      ['original', 'Meat', null, 'original'],
      ['all_vegetarian', 'Vegetarian', 'to_vegetarian', 'all'],
      ['all_vegan', 'Vegan', 'to_vegan', 'all'],
    ])
    expect(menu.everyone[0].original).toBe(true)
    expect(menu.everyone[1].original).toBeFalsy()
    expect(menu.half.map((c) => [c.id, c.label, c.family, c.mode])).toEqual([
      ['half_meat_vegetarian', 'Meat + vegetarian', 'to_vegetarian', 'half'],
      ['half_meat_vegan', 'Meat + vegan', 'to_vegan', 'half'],
      ['half_vegetarian_vegan', 'Vegetarian + vegan', 'mixed_vegetarian_vegan', 'half'],
    ])
  })

  it('every recipe offers every option: a vegan recipe still gets all three diets and pairs', () => {
    const menu = swapMenuFor({ protein_source: 'Vegetarian', diet: 'vegan' })
    expect(menu.everyone.map((c) => c.id)).toEqual(['all_meat', 'all_vegetarian', 'original'])
    expect(menu.everyone.map((c) => c.label)).toEqual(['Meat', 'Vegetarian', 'Vegan'])
    expect(menu.half.map((c) => c.family)).toEqual(['mixed_meat_vegetarian', 'to_meat', 'to_vegetarian'])
  })

  it('a vegetarian recipe marks vegetarian as the original', () => {
    const menu = swapMenuFor({ protein_source: 'Vegetarian' })
    expect(menu.diet).toBe('vegetarian')
    expect(menu.everyone.find((c) => c.original).label).toBe('Vegetarian')
  })

  it('null when the diet is unknown', () => {
    expect(swapMenuFor({})).toBeNull()
  })
})

describe('choiceIdFor (what a saved pick is, in the menu)', () => {
  it('original, or nothing picked', () => {
    expect(choiceIdFor('meat', null, 'original')).toBe('original')
    expect(choiceIdFor('meat', null, null)).toBe('original')
  })
  it('everyone on another diet', () => {
    expect(choiceIdFor('meat', 'to_vegetarian', 'all')).toBe('all_vegetarian')
    expect(choiceIdFor('meat', 'to_vegan', 'all')).toBe('all_vegan')
    expect(choiceIdFor('vegetarian', 'to_meat', 'all')).toBe('all_meat')
  })
  it('half and half with the original diet', () => {
    expect(choiceIdFor('meat', 'to_vegetarian', 'half')).toBe('half_meat_vegetarian')
    expect(choiceIdFor('vegetarian', 'to_meat', 'half')).toBe('half_meat_vegetarian')
    expect(choiceIdFor('vegan', 'to_vegetarian', 'half')).toBe('half_vegetarian_vegan')
  })
  it('a pair of the two other diets, which is always half and half', () => {
    expect(choiceIdFor('meat', 'mixed_vegetarian_vegan', 'half')).toBe('half_vegetarian_vegan')
    expect(choiceIdFor('vegetarian', 'mixed_meat_vegan', 'half')).toBe('half_meat_vegan')
    expect(choiceIdFor('vegan', 'mixed_meat_vegetarian', 'all')).toBe('half_meat_vegetarian')
  })
  it('older picks with no stored diet are read from the direction', () => {
    expect(choiceIdFor(null, 'to_vegetarian', 'half')).toBe('half_meat_vegetarian')
    expect(choiceIdFor(null, 'to_meat', 'all')).toBe('all_meat')
  })
  it('null for a direction it cannot place', () => {
    expect(choiceIdFor(null, 'to_vegan', 'half')).toBeNull()
    expect(choiceIdFor('meat', 'nonsense', 'all')).toBeNull()
  })
})

describe('choiceKeepsOption (switching between choices that use the same saved option)', () => {
  const swap = { id: 's1', direction: 'to_vegetarian' }
  it('keeps the option when the new choice uses the same family', () => {
    expect(choiceKeepsOption({ family: 'to_vegetarian' }, swap)).toBe(true)
  })
  it('drops it for another family, for original, or with no option', () => {
    expect(choiceKeepsOption({ family: 'to_vegan' }, swap)).toBe(false)
    expect(choiceKeepsOption({ family: null }, swap)).toBe(false)
    expect(choiceKeepsOption({ family: 'to_vegetarian' }, null)).toBe(false)
  })
})

describe('swapLabel', () => {
  it('everyone', () => {
    expect(swapLabel('to_vegetarian', 'all', 'meat')).toBe('All vegetarian')
    expect(swapLabel('to_vegan', 'all', 'meat')).toBe('All vegan')
    expect(swapLabel('to_meat', 'all', 'vegetarian')).toBe('All with meat')
  })
  it('half and half names the two diets', () => {
    expect(swapLabel('to_vegetarian', 'half', 'meat')).toBe('Meat + vegetarian')
    expect(swapLabel('to_vegan', 'half', 'vegetarian')).toBe('Vegetarian + vegan')
    expect(swapLabel('mixed_meat_vegan', 'half', 'vegetarian')).toBe('Meat + vegan')
  })
  it('without a stored diet it is read from the direction', () => {
    expect(swapLabel('to_vegetarian', 'half', null)).toBe('Meat + vegetarian')
    expect(swapLabel('to_vegan', 'half', null)).toBe('Half & half')
  })
  it('a mode it does not know gives nothing', () => {
    expect(swapLabel('to_vegetarian', 'original', 'meat')).toBeNull()
  })
})

describe('swapThinkingIcon with a vegan diet', () => {
  it('a sprout stands for vegan', () => {
    expect(swapThinkingIcon('to_vegan', 'all', 'meat')).toEqual({ from: 'drumstick', to: 'sprout' })
    expect(swapThinkingIcon('to_meat', 'all', 'vegan')).toEqual({ from: 'sprout', to: 'drumstick' })
    expect(swapThinkingIcon('to_vegetarian', 'all', 'vegan')).toEqual({ from: 'sprout', to: 'leaf' })
  })
  it('half and half ends on the two diets it serves', () => {
    expect(swapThinkingIcon('to_vegan', 'half', 'meat')).toEqual({ from: 'drumstick', to: ['drumstick', 'sprout'] })
    expect(swapThinkingIcon('to_vegetarian', 'half', 'vegan')).toEqual({ from: 'sprout', to: ['leaf', 'sprout'] })
  })
  it('a pair of the two other diets leaves the original behind', () => {
    expect(swapThinkingIcon('mixed_vegetarian_vegan', 'half', 'meat')).toEqual({ from: 'drumstick', to: ['leaf', 'sprout'] })
  })
  it('keeps the old answers when no diet is given', () => {
    expect(swapThinkingIcon('to_vegetarian', 'half')).toEqual({ from: 'drumstick', to: 'both' })
  })
})

describe('missingSwapFamilies (which kinds of swap a recipe still has no saved option for)', () => {
  it('a meat recipe needs to_vegetarian, to_vegan and mixed_vegetarian_vegan', () => {
    expect(missingSwapFamilies({ protein_source: 'Chicken' }, [])).toEqual(['to_vegetarian', 'to_vegan', 'mixed_vegetarian_vegan'])
  })
  it('leaves out the families that have at least one saved option', () => {
    const rows = [{ direction: 'to_vegetarian' }, { direction: 'to_vegetarian' }, { direction: 'mixed_vegetarian_vegan' }]
    expect(missingSwapFamilies({ protein_source: 'Chicken' }, rows)).toEqual(['to_vegan'])
  })
  it('is empty when everything is there, or when the diet is unknown', () => {
    const rows = [{ direction: 'to_vegetarian' }, { direction: 'to_vegan' }, { direction: 'mixed_vegetarian_vegan' }]
    expect(missingSwapFamilies({ protein_source: 'Chicken' }, rows)).toEqual([])
    expect(missingSwapFamilies({}, [])).toEqual([])
  })
  it('works for a vegan recipe and ignores options of families it does not use', () => {
    expect(missingSwapFamilies({ protein_source: 'Vegetarian', diet: 'vegan' }, [{ direction: 'to_vegetarian' }])).toEqual(['to_meat', 'mixed_meat_vegetarian'])
  })
  it('copes with no rows', () => {
    expect(missingSwapFamilies({ protein_source: 'Beef' }, null)).toHaveLength(3)
  })
})

describe('offeredSwapMenu (the menu a link page shows: only choices that have a saved option)', () => {
  const recipeRow = { protein_source: 'Chicken' }
  const ids = (list) => list.map(c => c.id)

  it('no saved options, no menu', () => {
    expect(offeredSwapMenu(recipeRow, [])).toBeNull()
    expect(offeredSwapMenu(recipeRow, null)).toBeNull()
  })
  it('no menu when the recipe\'s diet is unknown', () => {
    expect(offeredSwapMenu({}, [{ direction: 'to_vegetarian' }])).toBeNull()
  })
  it('keeps the original, the diets that have options and the pairs that use those options', () => {
    const menu = offeredSwapMenu(recipeRow, [{ direction: 'to_vegetarian' }])
    expect(menu.diet).toBe('meat')
    expect(ids(menu.everyone)).toEqual(['original', 'all_vegetarian'])
    expect(ids(menu.half)).toEqual(['half_meat_vegetarian'])
  })
  it('offers every choice when every family has an option', () => {
    const rows = [{ direction: 'to_vegetarian' }, { direction: 'to_vegan' }, { direction: 'mixed_vegetarian_vegan' }]
    const menu = offeredSwapMenu(recipeRow, rows)
    expect(ids(menu.everyone)).toEqual(['original', 'all_vegetarian', 'all_vegan'])
    expect(ids(menu.half)).toEqual(['half_meat_vegetarian', 'half_meat_vegan', 'half_vegetarian_vegan'])
  })
  it('a mixed option alone offers only its pair', () => {
    const menu = offeredSwapMenu(recipeRow, [{ direction: 'mixed_vegetarian_vegan' }])
    expect(ids(menu.everyone)).toEqual(['original'])
    expect(ids(menu.half)).toEqual(['half_vegetarian_vegan'])
  })
  it('a vegan recipe: the original is the vegan choice', () => {
    const menu = offeredSwapMenu({ protein_source: 'Vegetarian', diet: 'vegan' }, [{ direction: 'to_meat' }])
    expect(ids(menu.everyone)).toEqual(['all_meat', 'original'])
    expect(ids(menu.half)).toEqual(['half_meat_vegan'])
  })
})

describe('sharedSwapChoice (what a link page applies for a choice)', () => {
  const swaps = [
    { id: '0', direction: 'to_vegetarian', title: 'Halloumi' },
    { id: '1', direction: 'to_vegetarian', title: 'Tofu' },
    { id: '2', direction: 'mixed_vegetarian_vegan', title: 'Mix' },
  ]
  const menu = offeredSwapMenu({ protein_source: 'Chicken' }, swaps)

  it('the original applies nothing', () => {
    expect(sharedSwapChoice(menu, swaps, 'original', null)).toMatchObject({ mode: 'original', swap: null, options: [] })
  })
  it('a diet takes the first option of its family until one is picked', () => {
    const c = sharedSwapChoice(menu, swaps, 'all_vegetarian', null)
    expect(c.mode).toBe('all')
    expect(c.options.map(o => o.id)).toEqual(['0', '1'])
    expect(c.swap.title).toBe('Halloumi')
  })
  it('the picked option is used', () => {
    expect(sharedSwapChoice(menu, swaps, 'all_vegetarian', '1').swap.title).toBe('Tofu')
  })
  it('a picked option of another family is ignored', () => {
    expect(sharedSwapChoice(menu, swaps, 'all_vegetarian', '2').swap.title).toBe('Halloumi')
  })
  it('half and half applies in half mode; a pair of the other two diets uses its own family', () => {
    expect(sharedSwapChoice(menu, swaps, 'half_meat_vegetarian', null)).toMatchObject({ mode: 'half' })
    expect(sharedSwapChoice(menu, swaps, 'half_vegetarian_vegan', null).swap.title).toBe('Mix')
  })
  it('an id that is not in the menu is the original', () => {
    expect(sharedSwapChoice(menu, swaps, 'nope', null).mode).toBe('original')
  })
})

describe('swapFamilyLabel (a family of options in words, for the Share panel)', () => {
  it('names the three kinds for a meat recipe', () => {
    expect(swapFamilyLabel('to_vegetarian', 'meat')).toBe('All vegetarian')
    expect(swapFamilyLabel('to_vegan', 'meat')).toBe('All vegan')
    expect(swapFamilyLabel('mixed_vegetarian_vegan', 'meat')).toBe('Vegetarian + vegan')
  })
  it('names the kinds for a vegetarian recipe', () => {
    expect(swapFamilyLabel('to_meat', 'vegetarian')).toBe('All with meat')
    expect(swapFamilyLabel('mixed_meat_vegan', 'vegetarian')).toBe('Meat + vegan')
  })
})

describe('missingSwapText (the missing kinds as a sentence part)', () => {
  it('is empty when nothing is missing', () => {
    expect(missingSwapText([], 'meat')).toBe('')
  })
  it('names one, two or three kinds', () => {
    expect(missingSwapText(['to_vegan'], 'meat')).toBe('All vegan')
    expect(missingSwapText(['to_vegetarian', 'to_vegan'], 'meat')).toBe('All vegetarian and all vegan')
    expect(missingSwapText(['to_vegetarian', 'to_vegan', 'mixed_vegetarian_vegan'], 'meat'))
      .toBe('All vegetarian, all vegan and vegetarian + vegan')
  })
})

describe('swapFillProgressText (what the button says while it works)', () => {
  it('counts from 1 and names the kind', () => {
    expect(swapFillProgressText(0, 3, 'to_vegetarian', 'meat')).toBe('Finding options 1 of 3: all vegetarian…')
    expect(swapFillProgressText(2, 3, 'mixed_vegetarian_vegan', 'meat')).toBe('Finding options 3 of 3: vegetarian + vegan…')
  })
})
