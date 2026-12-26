import { describe, it, expect } from 'vitest'
import { normalizePrep, prepPlan, parseClock, formatClock, cookTimeline, dishesToShow, fromRecipes } from '@/lib/cookPlan'

describe('normalizePrep', () => {
  it('lowercases and squeezes spaces', () => {
    expect(normalizePrep('  Finely   Diced ')).toBe('finely diced')
  })
  it('gives an empty text when there is no note', () => {
    expect(normalizePrep(null)).toBe('')
    expect(normalizePrep(undefined)).toBe('')
    expect(normalizePrep('   ')).toBe('')
  })
})

describe('prepPlan', () => {
  const soup = {
    id: 's', name: 'Soup', servings: 4,
    ingredients: [
      { name: 'Onion', quantity: 2, unit: null, preparation: 'finely diced' },
      { name: 'Carrot', quantity: 4, unit: null, preparation: 'peeled and sliced' },
      { name: 'Olive oil', quantity: 2, unit: 'tbsp', preparation: '' },
    ],
  }
  const pasta = {
    id: 'p', name: 'Pasta', servings: 2,
    ingredients: [
      { name: 'Onion', quantity: 1, unit: null, preparation: 'Finely  diced' },
      { name: 'Onion', quantity: 1, unit: null, preparation: 'sliced' },
      { name: 'Garlic', quantity: 2, unit: 'clove', preparation: 'minced' },
    ],
  }
  const find = (lines, name, preparation) => lines.find(l => l.name === name && l.preparation === preparation)

  it('adds the same ingredient and prep up across recipes, scaled to the guests', () => {
    const { prep } = prepPlan([soup, pasta], 8)
    const onion = find(prep, 'Onion', 'finely diced')
    expect(onion.amountText).toBe('8')
    expect(onion.from).toEqual([
      { recipeName: 'Soup', amountText: '4' },
      { recipeName: 'Pasta', amountText: '4' },
    ])
  })
  it('treats a note written with other capitals or spaces as the same prep, in the first wording', () => {
    const { prep } = prepPlan([soup, pasta], 8)
    expect(prep.filter(l => l.name === 'Onion' && l.preparation === 'finely diced')).toHaveLength(1)
    expect(prep.some(l => l.preparation === 'Finely  diced')).toBe(false)
  })
  it('keeps different preps of one ingredient on separate lines', () => {
    const { prep } = prepPlan([soup, pasta], 8)
    expect(find(prep, 'Onion', 'sliced').amountText).toBe('4')
    expect(prep.filter(l => l.name === 'Onion')).toHaveLength(2)
  })
  it('scales to the guest count', () => {
    const { prep } = prepPlan([soup], 4)
    expect(find(prep, 'Onion', 'finely diced').amountText).toBe('2')
    expect(find(prep, 'Carrot', 'peeled and sliced').amountText).toBe('4')
  })
  it('puts ingredients with no prep note in the measure-out list', () => {
    const { prep, measure } = prepPlan([soup, pasta], 8)
    expect(prep.some(l => l.name === 'Olive oil')).toBe(false)
    expect(measure).toHaveLength(1)
    expect(measure[0]).toMatchObject({ name: 'Olive oil', amountText: '4 tbsp', preparation: null })
  })
  it('lists produce before meat', () => {
    const chicken = { id: 'c', name: 'Chicken', servings: 4, ingredients: [{ name: 'Chicken breast', quantity: 2, unit: null, preparation: 'cubed' }] }
    const { prep } = prepPlan([chicken, soup], 4)
    const names = prep.map(l => l.name)
    expect(names.at(-1)).toBe('Chicken breast')
    expect(names.indexOf('Carrot')).toBeLessThan(names.indexOf('Chicken breast'))
  })
  it('gives nothing for no recipes', () => {
    expect(prepPlan([], 4)).toEqual({ prep: [], measure: [] })
    expect(prepPlan(undefined, 4)).toEqual({ prep: [], measure: [] })
  })
})

describe('parseClock and formatClock', () => {
  it('reads a clock time as minutes after midnight', () => {
    expect(parseClock('18:30')).toBe(1110)
    expect(parseClock('7:05')).toBe(425)
    expect(parseClock('00:00')).toBe(0)
  })
  it('rejects anything else', () => {
    for (const bad of ['', 'abc', '24:00', '18:60', '1830', null, undefined]) expect(parseClock(bad)).toBe(null)
  })
  it('writes minutes as a clock time', () => {
    expect(formatClock(1110)).toBe('18:30')
    expect(formatClock(425)).toBe('07:05')
  })
  it('wraps past midnight in either direction', () => {
    expect(formatClock(-30)).toBe('23:30')
    expect(formatClock(1500)).toBe('01:00')
  })
})

describe('cookTimeline', () => {
  const roast = { id: 'a', name: 'Roast', course: 'Mains', prep_time_minutes: 20, cook_time_minutes: 45 }
  const salad = { id: 'b', name: 'Salad', course: 'Starters', prep_time_minutes: 15, cook_time_minutes: 20 }
  const SERVE = 1110 // 18:30

  it('starts each recipe its cook time before serving, longest first', () => {
    const { starts } = cookTimeline([salad, roast], SERVE)
    expect(starts.map(s => [s.name, s.startAt, s.serveAt, s.minutes])).toEqual([
      ['Roast', 1065, 1110, 45],
      ['Salad', 1090, 1110, 20],
    ])
  })
  it('puts one prep block, the prep times added up, before the first cooking starts', () => {
    const { prep } = cookTimeline([salad, roast], SERVE)
    expect(prep).toEqual({ startAt: 1030, endAt: 1065, minutes: 35 })
  })
  it('lists recipes with no cook time as unscheduled, and still counts their prep', () => {
    const cold = { id: 'c', name: 'Slaw', course: 'Sides', prep_time_minutes: 10, cook_time_minutes: null }
    const { starts, unscheduled, prep } = cookTimeline([roast, cold], SERVE)
    expect(starts.map(s => s.name)).toEqual(['Roast'])
    expect(unscheduled).toEqual([{ recipe_id: 'c', name: 'Slaw' }])
    expect(prep.minutes).toBe(30)
  })
  it('lets a course be served at its own time', () => {
    const { starts, prep } = cookTimeline([salad, roast], SERVE, { Starters: 1050 })
    expect(starts.find(s => s.name === 'Salad')).toMatchObject({ startAt: 1030, serveAt: 1050 })
    expect(starts.find(s => s.name === 'Roast')).toMatchObject({ startAt: 1065, serveAt: 1110 })
    expect(prep.endAt).toBe(1030)
  })
  it('has no prep block when no recipe has a prep time', () => {
    const { prep } = cookTimeline([{ ...roast, prep_time_minutes: null }], SERVE)
    expect(prep).toBe(null)
  })
  it('ends the prep block at serving time when nothing has a cook time', () => {
    const { starts, prep } = cookTimeline([{ ...roast, cook_time_minutes: 0 }], SERVE)
    expect(starts).toEqual([])
    expect(prep).toEqual({ startAt: 1090, endAt: 1110, minutes: 20 })
  })
  it('breaks ties between equal start times by name', () => {
    const a = { id: '1', name: 'Zucchini bake', course: 'Sides', cook_time_minutes: 30 }
    const b = { id: '2', name: 'Apple crumble', course: 'Desserts', cook_time_minutes: 30 }
    expect(cookTimeline([a, b], SERVE).starts.map(s => s.name)).toEqual(['Apple crumble', 'Zucchini bake'])
  })
  it('gives times before midnight as negative minutes', () => {
    const { starts } = cookTimeline([{ id: 'x', name: 'Stew', course: 'Mains', cook_time_minutes: 240 }], 120)
    expect(starts[0].startAt).toBe(-120)
  })
  it('handles no recipes', () => {
    expect(cookTimeline([], SERVE)).toEqual({ starts: [], prep: null, unscheduled: [] })
  })
})

describe('prepPlan with a number of servings per dish', () => {
  const stew = { id: 's', name: 'Stew', servings: 4, ingredients: [{ name: 'Onion', quantity: 2, unit: null, preparation: 'diced' }] }
  const rice = { id: 'r', name: 'Rice', servings: 2, ingredients: [{ name: 'Onion', quantity: 1, unit: null, preparation: 'diced' }] }
  it('scales each dish to its own number', () => {
    const { prep } = prepPlan([stew, rice], { s: 8, r: 2 })
    const onion = prep.find(l => l.name === 'Onion')
    expect(onion.from).toEqual([
      { recipeName: 'Stew', amountText: '4' },
      { recipeName: 'Rice', amountText: '1' },
    ])
    expect(onion.amountText).toBe('5')
  })
  it('keeps a dish as written when its number is missing from the map', () => {
    const { prep } = prepPlan([stew, rice], { s: 8 })
    expect(prep.find(l => l.name === 'Onion').from).toEqual([
      { recipeName: 'Stew', amountText: '4' },
      { recipeName: 'Rice', amountText: '1' },
    ])
  })
  it('still takes one number for every dish', () => {
    const { prep } = prepPlan([stew, rice], 8)
    expect(prep.find(l => l.name === 'Onion').amountText).toBe('8')
  })
})

// Filter the prep and measure-out lists by dish (25 Dec 2026): pick one or several dishes, see only what they need.
describe('dishesToShow', () => {
  const soup = { id: 's', name: 'Soup', servings: 4, ingredients: [
    { name: 'Onion', quantity: 2, unit: null, preparation: 'finely diced' },
    { name: 'Olive oil', quantity: 2, unit: 'tbsp', preparation: '' },
  ] }
  const pasta = { id: 'p', name: 'Pasta', servings: 2, ingredients: [
    { name: 'Onion', quantity: 1, unit: null, preparation: 'finely diced' },
    { name: 'Garlic', quantity: 2, unit: 'clove', preparation: 'minced' },
  ] }
  const pie = { id: 'x', name: 'Pie', servings: 6, ingredients: [{ name: 'Flour', quantity: 200, unit: 'g', preparation: '' }] }
  const menu = [soup, pasta, pie]

  it('gives every dish when none is picked', () => {
    expect(dishesToShow(menu, [])).toBe(menu)
  })

  it('gives only the picked dishes, in menu order', () => {
    expect(dishesToShow(menu, ['x', 's']).map(r => r.id)).toEqual(['s', 'x'])
  })

  it('ignores a picked id that is not on the menu', () => {
    expect(dishesToShow(menu, ['gone', 'p']).map(r => r.id)).toEqual(['p'])
  })

  it('gives every dish when none of the picked ids is on the menu', () => {
    expect(dishesToShow(menu, ['gone'])).toBe(menu)
  })

  it('makes a prep list with only the picked dish\'s lines and amounts', () => {
    const { prep, measure } = prepPlan(dishesToShow(menu, ['p']), 2)
    expect(prep.map(l => l.name)).toEqual(['Garlic', 'Onion'])
    expect(prep.find(l => l.name === 'Onion').amountText).toBe('1')
    expect(measure).toEqual([])
  })
})

describe('fromRecipes (which recipe a prep or measure line is for, 26 Dec)', () => {
  it('names the one recipe in parentheses', () => {
    expect(fromRecipes([{ recipeName: 'All-Purpose Gravy', amountText: '1' }])).toBe('(All-Purpose Gravy)')
  })
  it('names every recipe of a merged line, once each, in order', () => {
    const from = [
      { recipeName: 'Mashed Potatoes', amountText: '1 tbsp' },
      { recipeName: 'Simple Boiled Green Beans', amountText: '1 tbsp' },
      { recipeName: 'Mashed Potatoes', amountText: '2 tbsp' },
    ]
    expect(fromRecipes(from)).toBe('(Mashed Potatoes, Simple Boiled Green Beans)')
  })
  it('gives nothing when no recipe has a name', () => {
    expect(fromRecipes([])).toBe('')
    expect(fromRecipes(undefined)).toBe('')
    expect(fromRecipes([{ recipeName: null, amountText: '1' }, { recipeName: '  ', amountText: null }])).toBe('')
  })
})
