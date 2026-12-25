import { describe, it, expect } from 'vitest'
import {
  cookRecipe, cookSteps, swapNote, timelineFor, timelineRows, toggleTick, tickProgress, tickIds, publicCookRecipes, dishGuests, guestMap,
} from '@/lib/cookPage'

// The cook page of a menu (docs/adr/0033): applying each recipe's swap, scaling steps, the timeline as rows, ticks.
const swap = {
  direction: 'to_vegetarian', title: 'Tofu',
  changes: [{ kind: 'portion', replaces: ['Chicken'], add: { name: 'Tofu', quantity: 400, unit: 'g', preparation: 'cubed' } }],
  steps_all: ['Fry the tofu.'], steps_half: ['Fry the tofu in a second pan.'],
}
const base = {
  id: 'r1', name: 'Curry', course: 'Mains', servings: 4, diet: 'meat', prep_time_minutes: 20, cook_time_minutes: 40,
  steps: ['Fry the chicken.', 'Add 1 cup of water.'],
}
const ingredients = [
  { name: 'Chicken', quantity: 500, unit: 'g', preparation: null, display_order: 1 },
  { name: 'Onion', quantity: 1, unit: null, preparation: 'diced', display_order: 2 },
]

describe('cookRecipe', () => {
  it('keeps the recipe as written without a swap', () => {
    const r = cookRecipe({ recipe: base, ingredients, swap: null, mode: null })
    expect(r.ingredients.map((i) => i.name)).toEqual(['Chicken', 'Onion'])
    expect(r.steps).toEqual(base.steps)
  })
  it('gives what the plan needs: id, name, course, servings and times', () => {
    const r = cookRecipe({ recipe: base, ingredients, swap: null, mode: null })
    expect(r).toMatchObject({ id: 'r1', name: 'Curry', course: 'Mains', servings: 4, prep_time_minutes: 20, cook_time_minutes: 40 })
  })
  it('applies a swap for everyone: its ingredients and its steps', () => {
    const r = cookRecipe({ recipe: base, ingredients, swap, mode: 'all' })
    expect(r.ingredients.map((i) => i.name)).toEqual(['Tofu', 'Onion'])
    expect(r.steps).toEqual(['Fry the tofu.'])
  })
  it('applies a swap half and half', () => {
    const r = cookRecipe({ recipe: base, ingredients, swap, mode: 'half' })
    expect(r.ingredients.map((i) => i.name)).toEqual(['Chicken', 'Tofu', 'Onion'])
    expect(r.steps).toEqual(['Fry the tofu in a second pan.'])
  })
  it('keeps the recipe as written for a mode that is not all or half', () => {
    expect(cookRecipe({ recipe: base, ingredients, swap, mode: 'original' }).steps).toEqual(base.steps)
  })
  it('does not change its inputs', () => {
    const copy = JSON.parse(JSON.stringify({ base, ingredients }))
    cookRecipe({ recipe: base, ingredients, swap, mode: 'half' })
    expect({ base, ingredients }).toEqual(copy)
  })
  it('has no ingredients or steps rather than failing when they are missing', () => {
    const r = cookRecipe({ recipe: { id: 'x', name: 'Bare' }, ingredients: null, swap: null, mode: null })
    expect(r.ingredients).toEqual([])
    expect(r.steps).toEqual([])
  })
})

describe('cookSteps', () => {
  const recipe = { servings: 4, steps: ['Add 1 cup of water.', 'Serve.'] }
  it('scales amounts in the steps to the guests', () => {
    expect(cookSteps(recipe, 8, null)).toEqual(['Add 2 cups of water.', 'Serve.'])
  })
  it('leaves the steps as written at the recipe\'s own servings', () => {
    expect(cookSteps(recipe, 4, null)).toEqual(recipe.steps)
  })
  it('leaves them as written when the recipe has no servings', () => {
    expect(cookSteps({ servings: null, steps: ['Add 1 cup of water.'] }, 8, null)).toEqual(['Add 1 cup of water.'])
  })
  it('is an empty list for a recipe with no steps', () => {
    expect(cookSteps({ servings: 4 }, 8, null)).toEqual([])
  })
})

describe('swapNote', () => {
  it('says in words what a recipe is cooked with', () => {
    expect(swapNote(swap, 'all', base)).toBe('All vegetarian – Tofu')
    expect(swapNote(swap, 'half', base)).toBe('Meat + vegetarian – Tofu')
  })
  it('is null for a recipe as written', () => {
    expect(swapNote(null, null, base)).toBeNull()
    expect(swapNote(swap, 'original', base)).toBeNull()
  })
})

describe('timelineFor', () => {
  const recipes = [
    { id: 'a', name: 'Soup', course: 'Starters', prep_time_minutes: 10, cook_time_minutes: 30 },
    { id: 'b', name: 'Roast', course: 'Mains', prep_time_minutes: 20, cook_time_minutes: 90 },
  ]
  it('is null without a serving time, or with one that is not a time', () => {
    expect(timelineFor(recipes, '', {})).toBeNull()
    expect(timelineFor(recipes, undefined, {})).toBeNull()
    expect(timelineFor(recipes, '25:00', {})).toBeNull()
  })
  it('works back from the serving time', () => {
    const t = timelineFor(recipes, '19:00', {})
    expect(t.starts.map((s) => [s.name, s.startAt])).toEqual([['Roast', 1050], ['Soup', 1110]])
    expect(t.prep).toMatchObject({ minutes: 30 })
  })
  it('gives a course its own serving time, and ignores one that is not a time', () => {
    const t = timelineFor(recipes, '19:00', { Starters: '18:30', Mains: 'soon' })
    expect(t.starts.find((s) => s.name === 'Soup').serveAt).toBe(1110)
    expect(t.starts.find((s) => s.name === 'Roast').serveAt).toBe(1140)
  })
})

describe('timelineRows', () => {
  const recipes = [
    { id: 'a', name: 'Soup', course: 'Starters', prep_time_minutes: 10, cook_time_minutes: 30 },
    { id: 'b', name: 'Roast', course: 'Mains', prep_time_minutes: 20, cook_time_minutes: 90 },
    { id: 'c', name: 'Salad', course: 'Sides', prep_time_minutes: 5, cook_time_minutes: null },
  ]
  const { rows, unscheduled } = timelineRows(timelineFor(recipes, '19:00', {}))

  it('lists the prep, then each cooking start in time order, then serving', () => {
    expect(rows.map((r) => [r.kind, r.at])).toEqual([['prep', '16:55'], ['cook', '17:30'], ['cook', '18:30'], ['serve', '19:00']])
  })
  it('says what to do and for how long', () => {
    expect(rows[0].text).toBe('Start the prep (about 35 min)')
    expect(rows[1].text).toBe('Start cooking Roast (90 min)')
    expect(rows[3].text).toBe('Serve Roast and Soup')
  })
  it('names the recipes with no cooking time apart', () => {
    expect(unscheduled).toEqual(['Salad'])
  })
  it('has a row for each serving time when courses are served apart', () => {
    const { rows: apart } = timelineRows(timelineFor(recipes, '19:00', { Starters: '18:30' }))
    expect(apart.filter((r) => r.kind === 'serve').map((r) => [r.at, r.text])).toEqual([['18:30', 'Serve Soup'], ['19:00', 'Serve Roast']])
  })
  it('marks a start on the day before', () => {
    const { rows: early } = timelineRows(timelineFor([{ id: 'a', name: 'Ham', course: 'Mains', prep_time_minutes: 0, cook_time_minutes: 300 }], '03:00', {}))
    expect(early.find((r) => r.kind === 'cook')).toMatchObject({ at: '22:00', dayBefore: true })
  })
  it('has no prep row when the recipes have no prep times', () => {
    const { rows: none } = timelineRows(timelineFor([{ id: 'a', name: 'Soup', cook_time_minutes: 30 }], '19:00', {}))
    expect(none.map((r) => r.kind)).toEqual(['cook', 'serve'])
  })
  it('is empty without a timeline', () => {
    expect(timelineRows(null)).toEqual({ rows: [], unscheduled: [] })
  })
})

describe('ticks', () => {
  it('adds an id, then takes it off again', () => {
    const on = toggleTick([], 'step:r1:0')
    expect(on).toEqual(['step:r1:0'])
    expect(toggleTick(on, 'step:r1:0')).toEqual([])
  })
  it('does not change its input', () => {
    const list = ['a']
    toggleTick(list, 'b')
    expect(list).toEqual(['a'])
  })
  it('counts how many of some ids are ticked, ignoring ticks for things no longer on the page', () => {
    expect(tickProgress(['a', 'b', 'gone'], ['a', 'b', 'c'])).toEqual({ done: 2, total: 3 })
    expect(tickProgress(undefined, ['a'])).toEqual({ done: 0, total: 1 })
  })
  it('makes a distinct id for a prep line, a measure line and a step', () => {
    const ids = [
      tickIds.prep({ name: 'Onion', preparation: 'finely diced' }),
      tickIds.prep({ name: 'Onion', preparation: 'sliced' }),
      tickIds.measure({ name: 'Onion' }),
      tickIds.step('r1', 0),
      tickIds.step('r1', 1),
    ]
    expect(new Set(ids).size).toBe(5)
  })
  it('gives the same id for the same line however it is written', () => {
    expect(tickIds.prep({ name: 'Onion', preparation: 'Finely  diced' })).toBe(tickIds.prep({ name: 'onion', preparation: 'finely diced' }))
  })
})

// The link page's cook request (docs/adr/0033, point 7): the public answer turned into the same recipes the app builds.
describe('publicCookRecipes', () => {
  const option = {
    direction: 'to_vegetarian', title: 'Tofu', summary: null,
    changes: [{ kind: 'portion', replaces: ['Chicken'], add: { name: 'Tofu', quantity: 400, unit: 'g', preparation: 'cubed' } }],
    steps_all: ['Fry the tofu.'], steps_half: ['Fry the tofu in a second pan.'],
  }
  const publicRecipe = (name, extra = {}) => ({
    name, servings: 4, diet: 'meat', prep_time_minutes: 20, cook_time_minutes: 40,
    steps: ['Fry the chicken.'],
    ingredients: [
      { name: 'Chicken', quantity: 500, unit: 'g', preparation: null },
      { name: 'Onion', quantity: 1, unit: null, preparation: 'diced' },
    ],
    swaps: [option], ...extra,
  })
  const entry = (n, name, extra = {}) => ({ n, course: 'Mains', recipe: publicRecipe(name), swap: null, ...extra })

  it('gives the recipes in menu order, each with an id of its own', () => {
    const list = publicCookRecipes([entry(2, 'Roast'), entry(1, 'Soup')])
    expect(list.map((r) => [r.id, r.name])).toEqual([['n1', 'Soup'], ['n2', 'Roast']])
  })
  it('gives what the plan needs: course, servings, times, ingredients and steps', () => {
    const [r] = publicCookRecipes([entry(1, 'Soup', { course: 'Starters' })])
    expect(r).toMatchObject({ course: 'Starters', servings: 4, prep_time_minutes: 20, cook_time_minutes: 40, steps: ['Fry the chicken.'] })
    expect(r.ingredients.map((i) => i.name)).toEqual(['Chicken', 'Onion'])
    expect(r.note).toBeNull()
  })
  it('applies the swap the menu chose, for everyone', () => {
    const [r] = publicCookRecipes([entry(1, 'Curry', { swap: { index: 0, mode: 'all' } })])
    expect(r.ingredients.map((i) => i.name)).toEqual(['Tofu', 'Onion'])
    expect(r.steps).toEqual(['Fry the tofu.'])
    expect(r.note).toBe('All vegetarian – Tofu')
  })
  it('applies it half and half', () => {
    const [r] = publicCookRecipes([entry(1, 'Curry', { swap: { index: 0, mode: 'half' } })])
    expect(r.ingredients.map((i) => i.name)).toEqual(['Chicken', 'Tofu', 'Onion'])
    expect(r.note).toBe('Meat + vegetarian – Tofu')
  })
  it('keeps the recipe as written when the chosen option is not in the list', () => {
    const [r] = publicCookRecipes([entry(1, 'Curry', { swap: { index: 5, mode: 'all' } })])
    expect(r.steps).toEqual(['Fry the chicken.'])
    expect(r.note).toBeNull()
  })
  it('has no ingredients or steps rather than failing when they are missing', () => {
    const [r] = publicCookRecipes([{ n: 1, course: null, recipe: { name: 'Bare' }, swap: null }])
    expect(r.ingredients).toEqual([])
    expect(r.steps).toEqual([])
  })
  it('is an empty list for no recipes, and does not change its input', () => {
    expect(publicCookRecipes(undefined)).toEqual([])
    const input = [entry(1, 'Curry', { swap: { index: 0, mode: 'half' } })]
    const copy = JSON.parse(JSON.stringify(input))
    publicCookRecipes(input)
    expect(input).toEqual(copy)
  })
})

describe('cookRecipe keeps the menu\'s servings for the dish', () => {
  const recipe = { id: 'r1', name: 'Stew', servings: 4, steps: ['Cook.'] }
  it('carries menuServings as menu_servings', () => {
    expect(cookRecipe({ recipe, ingredients: [], menuServings: 6 }).menu_servings).toBe(6)
  })
  it('is null when the dish has none', () => {
    expect(cookRecipe({ recipe, ingredients: [] }).menu_servings).toBeNull()
  })
})

describe('dishGuests and guestMap (one number of servings per dish in the cook plan)', () => {
  const recipes = [{ id: 'a', menu_servings: 6 }, { id: 'b', menu_servings: null }, { id: 'c' }]
  it('prefers what was typed in the plan, then the menu\'s number for the dish, then the plan\'s Serves', () => {
    expect(dishGuests(recipes[0], { a: '10' }, 4)).toBe(10)
    expect(dishGuests(recipes[0], {}, 4)).toBe(6)
    expect(dishGuests(recipes[1], {}, 4)).toBe(4)
    expect(dishGuests(recipes[2], undefined, 4)).toBe(4)
  })
  it('ignores a typed number that is not a whole number from 1 to 100', () => {
    expect(dishGuests(recipes[0], { a: 'abc' }, 4)).toBe(6)
    expect(dishGuests(recipes[1], { b: '0' }, 4)).toBe(4)
    expect(dishGuests(recipes[1], { b: '' }, 4)).toBe(4)
  })
  it('gives every dish its number by recipe id', () => {
    expect(guestMap(recipes, { c: '2' }, 4)).toEqual({ a: 6, b: 4, c: 2 })
  })
})
