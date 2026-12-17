import { describe, it, expect } from 'vitest'
import { menuLinkAddress, menuErrorMessage, menuSubtitle, splitMenuPicks, pickableRecipes } from '@/lib/menuUi'

describe('menuLinkAddress', () => {
  it('is the app address, /m/ and the token', () => {
    expect(menuLinkAddress('https://apicius-trash.vercel.app', 'abc')).toBe('https://apicius-trash.vercel.app/m/abc')
  })
  it('drops a trailing slash on the origin', () => {
    expect(menuLinkAddress('https://example.com/', 'abc')).toBe('https://example.com/m/abc')
  })
})

describe('menuErrorMessage', () => {
  it('explains the limits', () => {
    expect(menuErrorMessage('menu_limit')).toMatch(/20 menus/)
    expect(menuErrorMessage('link_limit')).toMatch(/20 links/)
  })
  it('explains an empty menu and a recipe that is not ready', () => {
    expect(menuErrorMessage('empty_menu')).toMatch(/add a recipe/i)
    expect(menuErrorMessage('not_ready')).toMatch(/not ready/i)
  })
  it('finds the code inside a longer database message', () => {
    expect(menuErrorMessage('P0001: invalid_name')).toMatch(/name/i)
  })
  it('falls back to a general message', () => {
    expect(menuErrorMessage('something odd')).toBe('Something went wrong. Try again.')
    expect(menuErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

describe('menuSubtitle', () => {
  it('counts recipes and guests', () => {
    expect(menuSubtitle(6, 8)).toBe('6 recipes · serves 8')
  })
  it('uses the singular', () => {
    expect(menuSubtitle(1, 1)).toBe('1 recipe · serves 1')
  })
  it('says so when the menu is empty', () => {
    expect(menuSubtitle(0, 4)).toBe('No recipes yet · serves 4')
  })
})

describe('splitMenuPicks', () => {
  const picks = [
    { recipe_id: 'a', servings: 8 },
    { recipe_id: 'b', servings: 8 },
    { recipe_id: 'c', servings: 8 },
  ]
  it('keeps the picks that are not on the list yet, in order', () => {
    expect(splitMenuPicks(picks, ['b'])).toEqual({
      add: [{ recipe_id: 'a', servings: 8 }, { recipe_id: 'c', servings: 8 }],
      alreadyCount: 1,
    })
  })
  it('adds everything to an empty list', () => {
    expect(splitMenuPicks(picks, []).add).toHaveLength(3)
    expect(splitMenuPicks(picks, []).alreadyCount).toBe(0)
  })
  it('adds nothing when all are on the list', () => {
    expect(splitMenuPicks(picks, ['a', 'b', 'c'])).toEqual({ add: [], alreadyCount: 3 })
  })
})

describe('pickableRecipes', () => {
  const recipes = [
    { id: 'a', name: 'Lentil soup', course: 'Soups' },
    { id: 'b', name: 'Roast chicken', course: 'Mains' },
    { id: 'c', name: 'Chicken salad', course: 'Starters' },
  ]
  const entries = [{ recipe_id: 'b', course: 'Mains', position: 1 }]
  it('leaves out recipes already on the menu', () => {
    expect(pickableRecipes(recipes, entries, '').map(r => r.id)).toEqual(['a', 'c'])
  })
  it('filters by the typed words', () => {
    expect(pickableRecipes(recipes, entries, 'chick').map(r => r.id)).toEqual(['c'])
  })
  it('works with no entries yet', () => {
    expect(pickableRecipes(recipes, [], 'chicken').map(r => r.id)).toEqual(['b', 'c'])
  })
})
