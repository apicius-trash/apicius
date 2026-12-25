// @vitest-environment node
// Menus (docs/adr/0031): what a menu link's public page may show, and when a menu link works.
import { describe, it, expect } from 'vitest'
import {
  publicMenuView, menuLinkState, chosenSwap, publicMenuRecipe, publicCookView, MAX_COOK_RECIPES,
} from '../../supabase/functions/_shared/sharedMenu.ts'

const DAY = 86_400_000
const now = Date.parse('2026-12-20T10:00:00Z')
const iso = (ms) => new Date(ms).toISOString()

const menu = { id: 'menu-1', household_id: 'house-1', created_by: 'user-1', name: 'Christmas dinner', note: 'Bring wine', guests: 8 }
const item = (position, course, name, extra = {}) => ({
  position,
  course,
  coverUrl: `https://x.supabase.co/signed/${position}`,
  recipe: { id: `rec-${position}`, uploaded_by: 'user-9', name, prep_time_minutes: 10, cook_time_minutes: 20, servings: 4, steps: ['secret step'], ...extra },
})

describe('publicMenuView', () => {
  const view = publicMenuView(menu, [item(2, 'Mains', 'Roast'), item(1, 'Starters', 'Soup')])

  it('shows the name, note and guests', () => {
    expect(view.name).toBe('Christmas dinner')
    expect(view.note).toBe('Bring wine')
    expect(view.guests).toBe(8)
  })
  it('lists the recipes in position order, numbered by their position', () => {
    expect(view.items.map((i) => [i.n, i.course, i.name])).toEqual([[1, 'Starters', 'Soup'], [2, 'Mains', 'Roast']])
  })
  it('gives each card only a photo, name, course and times', () => {
    expect(Object.keys(view.items[0]).sort()).toEqual(['cook_time_minutes', 'course', 'cover_url', 'n', 'name', 'prep_time_minutes'])
    expect(view.items[0].cover_url).toBe('https://x.supabase.co/signed/1')
  })
  it('never holds an id, a household, a person or a recipe step', () => {
    const text = JSON.stringify(view)
    for (const secret of ['menu-1', 'house-1', 'user-1', 'user-9', 'rec-1', 'secret step']) expect(text).not.toContain(secret)
  })
  it('leaves out a course that is not on the list, and a missing note or cover', () => {
    const odd = publicMenuView({ ...menu, note: '  ' }, [{ ...item(1, 'Brunch', 'Eggs'), coverUrl: null }])
    expect(odd.items[0].course).toBeNull()
    expect(odd.items[0].cover_url).toBeNull()
    expect(odd.note).toBeNull()
  })
  it('gives no guest count outside 1 to 100', () => {
    expect(publicMenuView({ ...menu, guests: 0 }, []).guests).toBeNull()
    expect(publicMenuView({ ...menu, guests: 500 }, []).guests).toBeNull()
  })
  it('has an empty list for no recipes', () => {
    expect(publicMenuView(menu, []).items).toEqual([])
  })
})

describe('menuLinkState', () => {
  const link = { expires_at: iso(now + 5 * DAY), revoked_at: null }

  it('works while the link is active and at least one recipe can be shown', () => {
    expect(menuLinkState(link, 1, now)).toBe('ok')
  })
  it('is unavailable when there is no such link', () => {
    expect(menuLinkState(null, 3, now)).toBe('unavailable')
    expect(menuLinkState(undefined, 3, now)).toBe('unavailable')
  })
  it('reports a stopped or ended link before anything else', () => {
    expect(menuLinkState({ ...link, revoked_at: iso(now - DAY) }, 0, now)).toBe('revoked')
    expect(menuLinkState({ ...link, expires_at: iso(now - 1) }, 0, now)).toBe('expired')
  })
  it('is unavailable when no recipe on the menu can be shown any more', () => {
    expect(menuLinkState(link, 0, now)).toBe('unavailable')
  })
})

// A swap per menu recipe and the cook request (docs/adr/0033, points 7 and 10).
const swapRow = (id, over = {}) => ({
  id, recipe_id: 'rec-1', direction: 'to_vegetarian', batch: 1, position: 1, title: `Tofu version ${id.toUpperCase()}`, summary: 'x',
  changes: [{ kind: 'portion', replaces: ['Chicken'], add: { name: 'Tofu', quantity: 400, unit: 'g' } }],
  steps_all: ['Fry the tofu.'], steps_half: [],
  ...over,
})

describe('chosenSwap', () => {
  const rows = [swapRow('s1'), swapRow('s2', { position: 2 }), swapRow('s3', { position: 3 })]

  it('is null for a recipe as written', () => {
    expect(chosenSwap({ swap_id: null, swap_mode: null }, rows)).toBeNull()
    expect(chosenSwap({}, rows)).toBeNull()
  })
  it('gives the place of the chosen option in the list the visitor receives, and its mode', () => {
    expect(chosenSwap({ swap_id: 's2', swap_mode: 'half' }, rows)).toEqual({ index: 1, mode: 'half' })
    expect(chosenSwap({ swap_id: 's1', swap_mode: 'all' }, rows)).toEqual({ index: 0, mode: 'all' })
  })
  it('counts places in the visitor list, which has dropped options that cannot be shown', () => {
    const withBad = [swapRow('bad', { position: 0, title: '' }), ...rows]
    expect(chosenSwap({ swap_id: 's1', swap_mode: 'all' }, withBad)).toEqual({ index: 0, mode: 'all' })
  })
  it('is null when the chosen option is gone or cannot be shown', () => {
    expect(chosenSwap({ swap_id: 'nope', swap_mode: 'all' }, rows)).toBeNull()
    expect(chosenSwap({ swap_id: 'bad', swap_mode: 'all' }, [swapRow('bad', { title: '' })])).toBeNull()
    expect(chosenSwap({ swap_id: 's1', swap_mode: 'all' }, null)).toBeNull()
  })
  it('treats a missing or odd mode as all', () => {
    expect(chosenSwap({ swap_id: 's1', swap_mode: null }, rows)).toEqual({ index: 0, mode: 'all' })
    expect(chosenSwap({ swap_id: 's1', swap_mode: 'some' }, rows)).toEqual({ index: 0, mode: 'all' })
  })
})

describe('publicMenuRecipe', () => {
  const recipe = { id: 'rec-1', uploaded_by: 'user-9', name: 'Curry', servings: 4, steps: ['Cook.'], cover_path: 'user-9/cover.jpg' }
  const ingredients = [{ name: 'Onion', quantity: 2, unit: null, preparation: 'diced', display_order: 1, weight_g: 300, recipe_id: 'rec-1' }]
  const entry = { position: 2, course: 'Mains', recipe, ingredients, swapRows: [swapRow('s1')], choice: { swap_id: 's1', swap_mode: 'half' } }

  it('numbers the recipe, gives its course, the public recipe and the chosen swap', () => {
    const r = publicMenuRecipe(entry)
    expect(r.n).toBe(2)
    expect(r.course).toBe('Mains')
    expect(r.recipe.name).toBe('Curry')
    expect(r.recipe.swaps).toHaveLength(1)
    expect(r.swap).toEqual({ index: 0, mode: 'half' })
  })
  it('has the same fields in every case, and a swap of null when none is chosen', () => {
    const r = publicMenuRecipe({ ...entry, choice: {} })
    expect(Object.keys(r).sort()).toEqual(['course', 'n', 'recipe', 'servings', 'swap'])
    expect(r.swap).toBeNull()
  })
  it('gives the dish\'s own servings, or null when it follows the menu\'s number', () => {
    expect(publicMenuRecipe({ ...entry, choice: { servings: 6 } }).servings).toBe(6)
    expect(publicMenuRecipe({ ...entry, choice: {} }).servings).toBeNull()
    expect(publicMenuRecipe({ ...entry, choice: null }).servings).toBeNull()
  })
  it('ignores a servings number that is not a whole number from 1 to 100', () => {
    for (const bad of [0, 101, 2.5, '6', null, undefined]) {
      expect(publicMenuRecipe({ ...entry, choice: { servings: bad } }).servings).toBeNull()
    }
  })
  it('leaves out the cover unless one is given', () => {
    expect(publicMenuRecipe(entry).recipe.cover_url).toBeNull()
    expect(publicMenuRecipe({ ...entry, coverUrl: 'https://x/c' }).recipe.cover_url).toBe('https://x/c')
  })
  it('never holds an id, a file or a person', () => {
    const text = JSON.stringify(publicMenuRecipe(entry))
    for (const secret of ['rec-1', 'user-9', 'cover.jpg', 's1']) expect(text).not.toContain(secret)
  })
  it('drops a course that is not on the list', () => {
    expect(publicMenuRecipe({ ...entry, course: 'Brunch' }).course).toBeNull()
  })
})

describe('publicCookView', () => {
  const recipe = (n, name) => publicMenuRecipe({
    position: n, course: 'Mains', recipe: { id: `rec-${n}`, name, steps: [] }, ingredients: [], swapRows: [], choice: {},
  })

  it('has the menu name and guests and the recipes in menu order', () => {
    const view = publicCookView(menu, [recipe(2, 'Roast'), recipe(1, 'Soup')])
    expect(view.menu).toEqual({ name: 'Christmas dinner', guests: 8 })
    expect(view.recipes.map((r) => [r.n, r.recipe.name])).toEqual([[1, 'Soup'], [2, 'Roast']])
  })
  it('does not hold the note or any id', () => {
    const text = JSON.stringify(publicCookView(menu, [recipe(1, 'Soup')]))
    for (const secret of ['Bring wine', 'menu-1', 'house-1', 'user-1', 'rec-1']) expect(text).not.toContain(secret)
  })
  it('keeps at most 30 recipes', () => {
    expect(MAX_COOK_RECIPES).toBe(30)
    const many = Array.from({ length: 35 }, (_, i) => recipe(i + 1, `R${i + 1}`))
    expect(publicCookView(menu, many).recipes).toHaveLength(30)
  })
  it('has an empty list for no recipes', () => {
    expect(publicCookView(menu, []).recipes).toEqual([])
  })
})
