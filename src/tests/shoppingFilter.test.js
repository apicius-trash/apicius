import { describe, it, expect } from 'vitest'
import { mergeIngredients } from '@/lib/ingredientMerge'
import { toggleRecipe, pruneFilter, itemsForRecipes, shareOfBuyQty } from '@/lib/shoppingFilter'

// Shopping list filter by recipe (25 Dec 2026): pick one or several recipes and the list shows only
// what they need; a line shared by several recipes shows only the picked recipes' share.

const ing = (name, quantity, unit = null) => ({ name, quantity, unit, preparation: null })

// Three recipes (each serves 2, selected at 2): onion is in all of them, in different amounts.
function list() {
  const recipes = [
    { id: 'a', name: 'Soup', ingredients: [ing('Onion', 1), ing('Carrot', 2)] },
    { id: 'b', name: 'Stew', ingredients: [ing('Onion', 2), ing('Beef', 500, 'g')] },
    { id: 'c', name: 'Pie', ingredients: [ing('Onion', 3), ing('Flour', 200, 'g')] },
  ]
  const selections = recipes.map(r => ({ recipe_id: r.id, servings: 2 }))
  const ingredientsMap = Object.fromEntries(recipes.map(r => [r.id, r.ingredients]))
  const recipesMap = Object.fromEntries(recipes.map(r => [r.id, { id: r.id, name: r.name, servings: 2 }]))
  return mergeIngredients(selections, ingredientsMap, recipesMap)
}

const byName = (items, name) => items.find(i => i.name === name)

describe('mergeIngredients contributions', () => {
  it('records which recipe each contribution came from', () => {
    const onion = byName(list(), 'Onion')
    expect(onion.contributions.map(c => c.recipeId)).toEqual(['a', 'b', 'c'])
  })
})

describe('toggleRecipe', () => {
  it('adds a recipe that is not picked yet', () => {
    expect(toggleRecipe(['a'], 'b')).toEqual(['a', 'b'])
  })

  it('removes a recipe that is already picked', () => {
    expect(toggleRecipe(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('does not change the list it was given', () => {
    const picked = ['a']
    toggleRecipe(picked, 'b')
    expect(picked).toEqual(['a'])
  })
})

describe('pruneFilter', () => {
  it('drops recipes that are no longer on the list', () => {
    expect(pruneFilter(['a', 'b', 'c'], ['a', 'c'])).toEqual(['a', 'c'])
  })

  it('keeps everything when all picked recipes are still there', () => {
    expect(pruneFilter(['a'], ['a', 'b'])).toEqual(['a'])
  })
})

describe('itemsForRecipes', () => {
  it('returns the whole list when no recipe is picked', () => {
    const items = list()
    expect(itemsForRecipes(items, [])).toBe(items)
  })

  it('keeps only the lines the picked recipe needs', () => {
    const shown = itemsForRecipes(list(), ['b'])
    expect(shown.map(i => i.name).sort()).toEqual(['Beef', 'Onion'])
  })

  it('shows a shared line with only the picked recipe\'s share', () => {
    const onion = byName(itemsForRecipes(list(), ['b']), 'Onion')
    expect(onion.computedQty).toBe(2)
    expect(onion.fullQty).toBe(6)
    expect(onion.contributions.map(c => c.recipeName)).toEqual(['Stew'])
  })

  it('adds up the share of several picked recipes', () => {
    const shown = itemsForRecipes(list(), ['a', 'c'])
    expect(byName(shown, 'Onion').computedQty).toBe(4)
    expect(shown.map(i => i.name).sort()).toEqual(['Carrot', 'Flour', 'Onion'])
  })

  it('keeps each line\'s key, so ticking it is the same as on the full list', () => {
    const full = byName(list(), 'Onion')
    const shown = byName(itemsForRecipes(list(), ['a']), 'Onion')
    expect(shown.key).toBe(full.key)
  })

  it('shows a line without an amount as null, not zero', () => {
    const items = mergeIngredients(
      [{ recipe_id: 'a', servings: 2 }, { recipe_id: 'b', servings: 2 }],
      { a: [ing('Salt', null)], b: [ing('Salt', 1, 'tsp'), ing('Rice', 1, 'cup')] },
      { a: { id: 'a', name: 'A', servings: 2 }, b: { id: 'b', name: 'B', servings: 2 } },
    )
    const shown = itemsForRecipes(items, ['a'])
    expect(shown.map(i => i.name)).toEqual(['salt'])
    expect(shown[0].computedQty).toBe(null)
  })

  it('marks the lines as filtered', () => {
    expect(itemsForRecipes(list(), ['a']).every(i => i.filtered === true)).toBe(true)
  })

  it('does not change the lines it was given', () => {
    const items = list()
    itemsForRecipes(items, ['a'])
    expect(byName(items, 'Onion').computedQty).toBe(6)
    expect(byName(items, 'Onion').contributions).toHaveLength(3)
  })
})

describe('shareOfBuyQty', () => {
  const onion = () => byName(itemsForRecipes(list(), ['b']), 'Onion') // share 2 of 6

  it('leaves the amount alone on the full list', () => {
    expect(shareOfBuyQty(4, byName(list(), 'Onion'))).toBe(4)
  })

  it('scales what is still to buy down to the picked recipes\' share', () => {
    expect(shareOfBuyQty(6, onion())).toBe(2)
    expect(shareOfBuyQty(3, onion())).toBe(1)
  })

  it('stays 0 when the line is ticked', () => {
    expect(shareOfBuyQty(0, onion())).toBe(0)
  })

  it('stays null for a line without an amount', () => {
    expect(shareOfBuyQty(null, onion())).toBe(null)
  })
})
