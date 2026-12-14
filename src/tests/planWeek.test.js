import { describe, it, expect } from 'vitest'
import { planWeek } from '@/lib/planWeek'

// 2026-10-26 is a Monday.
const RUN = '2026-10-26'

// Products the household uses, keyed by our product id. externalId is AH's id;
// salesUnitSize and mechanism come from the latest product and promotion data.
const products = {
  milk:   { externalId: 1525, salesUnitSize: '1 l', mechanism: null },
  coffee: { externalId: 9001, salesUnitSize: '500 g', mechanism: '2e GRATIS' },
  rice:   { externalId: 5000, salesUnitSize: '400 g', mechanism: null },
  onion:  { externalId: 4000, salesUnitSize: '1 kg', mechanism: null },
  wine:   { externalId: 7000, salesUnitSize: '0,75 l', mechanism: null },
}

const staple = (overrides) => ({
  quantity: 1, cadence_weeks: 1, perishable: true, usage_per_week: null, max_weeks_stock: null,
  active: true, skip_next: false, last_added_on: null, orders_since_added: null, covered_orders: 0, ...overrides,
})

const staples = [
  staple({ id: 'st-milk', product_id: 'milk', quantity: 2, last_added_on: '2026-10-19', orders_since_added: 0 }),
  staple({ id: 'st-coffee', product_id: 'coffee', cadence_weeks: 2, perishable: false, usage_per_week: 0.5, max_weeks_stock: 8 }),
  staple({ id: 'st-wine', product_id: 'wine', skip_next: true }),
]

// Recipe ingredients for the chosen recipes, already scaled to the chosen servings.
const ingredients = [
  { canonical_name: 'rice', name: 'jasmine rice', quantity: 10.6, unit: 'oz' },   // 300.5 g
  { canonical_name: 'salt', name: 'salt', quantity: 1, unit: 'tsp' },
  { canonical_name: 'lemongrass', name: 'lemongrass stalks', quantity: 2, unit: 'stalk' },
  { canonical_name: 'onion', name: 'yellow onion', quantity: 2, unit: null },
  { canonical_name: 'Rice', name: 'rice', quantity: 150, unit: 'g' },             // + 150 g = 450.5 g
  { canonical_name: 'milk', name: 'milk', quantity: 1, unit: 'cup' },             // 240 mL
]

// What the household has chosen for each ingredient name (keyed by canonical name, lowercase).
const mappings = {
  rice:  { product_id: 'rice', pantry: false },
  salt:  { product_id: null, pantry: true },
  onion: { product_id: 'onion', pantry: false },
  milk:  { product_id: 'milk', pantry: false },
}

const plan = () => planWeek({ runDate: RUN, staples, products, ingredients, mappings })

describe('planWeek', () => {
  it('builds the combined target list in a stable order', () => {
    expect(plan().lines).toEqual([
      { productId: 1525, text: null, packs: 3, sources: ['staple', 'recipe'] },   // 2 staple + 1 recipe
      { productId: 9001, text: null, packs: 4, sources: ['stockup'] },            // bonus stock-up
      { productId: 5000, text: null, packs: 2, sources: ['recipe'] },             // 450.5 g in 400 g packs
      { productId: null, text: 'lemongrass stalks', packs: 1, sources: ['recipe'] },
      { productId: 4000, text: null, packs: 1, sources: ['recipe'] },
    ])
  })

  it('returns what to save back to each staple', () => {
    expect(plan().stapleUpdates).toEqual([
      { staple_id: 'st-milk', last_added_on: RUN, orders_since_added: 0, covered_orders: 0 },
      { staple_id: 'st-coffee', last_added_on: RUN, orders_since_added: 0, covered_orders: 7 },
      { staple_id: 'st-wine', orders_since_added: null, covered_orders: 0, skip_next: false },
    ])
  })

  it('flags ingredients that need a human look', () => {
    expect(plan().review).toEqual([
      { reason: 'unmatched', ingredient: 'lemongrass stalks' },
      { reason: 'check_quantity', ingredient: 'yellow onion', productId: 4000 },
    ])
  })

  it('records the run week and why each staple was or was not included', () => {
    const result = plan()
    expect(result.weekStart).toBe(RUN)
    expect(result.stapleDecisions).toEqual([
      { staple_id: 'st-milk', included: true, reason: 'cadence', packs: 2 },
      { staple_id: 'st-coffee', included: true, reason: 'stock_up', packs: 4 },
      { staple_id: 'st-wine', included: false, reason: 'skipped', packs: 0 },
    ])
  })

  it('stores the Monday of the run week, whatever day it runs', () => {
    const result = planWeek({ runDate: '2026-10-28', staples, products, ingredients: [], mappings })
    expect(result.weekStart).toBe('2026-10-26')
    expect(result.stapleUpdates[0]).toEqual({ staple_id: 'st-milk', last_added_on: '2026-10-26', orders_since_added: 0, covered_orders: 0 })
  })

  it('leaves out staples that are not due, but counts the order for them', () => {
    const notDue = staple({ id: 'st-oil', product_id: 'rice', cadence_weeks: 4, orders_since_added: 1 })
    const result = planWeek({ runDate: RUN, staples: [notDue], products, ingredients: [], mappings })
    expect(result.lines).toEqual([])
    expect(result.stapleUpdates).toEqual([{ staple_id: 'st-oil', orders_since_added: 2, covered_orders: 0 }])
    expect(result.stapleDecisions).toEqual([{ staple_id: 'st-oil', included: false, reason: 'not_yet', packs: 0 }])
  })

  it('does not count paused staples or staples without a product', () => {
    const paused = staple({ id: 'st-paused', product_id: 'rice', active: false, orders_since_added: 2 })
    const orphan = staple({ id: 'st-gone', product_id: 'discontinued' })
    expect(planWeek({ runDate: RUN, staples: [paused, orphan], products, ingredients: [], mappings }).stapleUpdates).toEqual([])
  })

  it('uses the normal due rules when a non-perishable staple is not on bonus', () => {
    const coffeeNoBonus = { ...products, coffee: { ...products.coffee, mechanism: null } }
    const result = planWeek({ runDate: RUN, staples: [staples[1]], products: coffeeNoBonus, ingredients: [], mappings })
    expect(result.lines).toEqual([{ productId: 9001, text: null, packs: 1, sources: ['staple'] }])
    expect(result.stapleUpdates).toEqual([{ staple_id: 'st-coffee', last_added_on: RUN, orders_since_added: 0, covered_orders: 0 }])
  })

  it('flags a staple whose product is missing and adds nothing for it', () => {
    const orphan = staple({ id: 'st-gone', product_id: 'discontinued' })
    const result = planWeek({ runDate: RUN, staples: [orphan], products, ingredients: [], mappings })
    expect(result.lines).toEqual([])
    expect(result.review).toEqual([{ reason: 'missing_product', staple_id: 'st-gone' }])
  })

  it('flags a mapped ingredient whose product is missing and adds it as free text', () => {
    const result = planWeek({
      runDate: RUN, staples: [], products,
      ingredients: [{ canonical_name: 'tofu', name: 'firm tofu', quantity: 200, unit: 'g' }],
      mappings: { tofu: { product_id: 'gone', pantry: false } },
    })
    expect(result.lines).toEqual([{ productId: null, text: 'firm tofu', packs: 1, sources: ['recipe'] }])
    expect(result.review).toEqual([{ reason: 'missing_product', ingredient: 'firm tofu' }])
  })

  it('falls back to the ingredient name when there is no canonical name', () => {
    const result = planWeek({
      runDate: RUN, staples: [], products,
      ingredients: [{ canonical_name: null, name: 'Rice', quantity: 100, unit: 'g' }],
      mappings,
    })
    expect(result.lines).toEqual([{ productId: 5000, text: null, packs: 1, sources: ['recipe'] }])
  })

  it('returns empty results for an empty week', () => {
    expect(planWeek({ runDate: RUN, staples: [], products, ingredients: [], mappings })).toEqual({
      weekStart: RUN, lines: [], stapleUpdates: [], stapleDecisions: [], review: [],
    })
  })

  it('throws on an invalid run date', () => {
    expect(() => planWeek({ runDate: 'monday', staples, products, ingredients, mappings })).toThrow()
  })
})

// How much to buy for a mapped ingredient (household_ingredient_mappings.amount_rule):
// 'auto' compares the amount with the pack (above), 'per_recipe' buys one pack for each
// recipe that uses it, 'per_week' buys one pack whatever the recipes need.
// ADR 0024: orders, not calendar weeks, decide which staples are due.
describe('planWeek: orders on any day', () => {
  const apply = (s, updates) => {
    const { staple_id, ...fields } = updates.find(u => u.staple_id === s.id)
    return { ...s, ...fields }
  }
  const weekly = staple({ id: 'st-milk', product_id: 'milk', quantity: 2, orders_since_added: 0 })
  const run = (runDate, staples) => planWeek({ runDate, staples, products, ingredients: [], mappings })

  it('two orders in the same calendar week both contain a weekly staple', () => {
    // Monday 26 Oct, then Sunday 1 Nov: the same Monday-to-Sunday week, but two orders.
    const first = run('2026-10-26', [weekly])
    expect(first.lines).toHaveLength(1)
    const second = run('2026-11-01', [apply(weekly, first.stapleUpdates)])
    expect(second.lines).toEqual([{ productId: 1525, text: null, packs: 2, sources: ['staple'] }])
    expect(second.stapleDecisions[0]).toMatchObject({ included: true, reason: 'cadence' })
  })

  it('a staple every 2 orders is due in every second order, whichever days they are built on', () => {
    let s = staple({ id: 'st-tablets', product_id: 'rice', cadence_weeks: 2, orders_since_added: 0 })
    const days = ['2026-10-26', '2026-11-01', '2026-11-03', '2026-11-04']
    const included = days.map((day) => {
      const result = run(day, [s])
      s = apply(s, result.stapleUpdates)
      return result.stapleDecisions[0].included
    })
    expect(included).toEqual([false, true, false, true])
  })

  it('stock-up cover is used up by orders, not by days', () => {
    let s = staple({ id: 'st-coffee', product_id: 'coffee', cadence_weeks: 2, perishable: false, usage_per_week: 0.5, max_weeks_stock: 4 })
    const first = run(RUN, [s])
    expect(first.stapleDecisions[0]).toMatchObject({ reason: 'stock_up', packs: 2 })
    s = apply(s, first.stapleUpdates)
    expect(s.covered_orders).toBe(3)
    const noBonus = { ...products, coffee: { ...products.coffee, mechanism: null } }
    const reasons = []
    for (let i = 0; i < 4; i++) {
      const result = planWeek({ runDate: RUN, staples: [s], products: noBonus, ingredients: [], mappings })
      reasons.push(result.stapleDecisions[0].reason)
      s = apply(s, result.stapleUpdates)
    }
    expect(reasons).toEqual(['covered', 'covered', 'covered', 'cadence'])
  })

  it('an update that is not a new order sends the lines but changes no counters', () => {
    const result = planWeek({ runDate: RUN, staples: [weekly], products, ingredients: [], mappings, countsAsOrder: false })
    expect(result.lines).toHaveLength(1)
    expect(result.stapleDecisions).toHaveLength(1)
    expect(result.stapleUpdates).toEqual([])
  })
})

describe('planWeek: amount rules for mapped ingredients', () => {
  const stock = { stock: { externalId: 6000, salesUnitSize: '12 stuks', mechanism: null } }
  const run = (ingredients, rule) => planWeek({
    runDate: RUN,
    products: stock,
    ingredients,
    mappings: { 'chicken stock': { product_id: 'stock', pantry: false, amount_rule: rule } },
  })
  const packet = (recipes) => ({ canonical_name: 'chicken stock', name: 'Chicken Stock Concentrate', quantity: recipes.length, unit: 'packet', recipes })

  it('buys one pack per recipe, without asking for a check', () => {
    const result = run([packet(['Bibimbap', 'Risotto'])], 'per_recipe')
    expect(result.lines).toEqual([{ productId: 6000, text: null, packs: 2, sources: ['recipe'] }])
    expect(result.review).toEqual([])
  })

  it('counts each recipe once when its ingredient is listed twice', () => {
    const result = run([packet(['Bibimbap', 'Risotto']), packet(['Risotto', 'Tacos'])], 'per_recipe')
    expect(result.lines[0].packs).toBe(3)
  })

  it('buys one pack for the week however many recipes use it', () => {
    const result = run([packet(['Bibimbap', 'Risotto', 'Tacos'])], 'per_week')
    expect(result.lines).toEqual([{ productId: 6000, text: null, packs: 1, sources: ['recipe'] }])
    expect(result.review).toEqual([])
  })

  it('treats a missing or unknown rule as auto (and still asks for a check when it must)', () => {
    expect(run([packet(['Bibimbap'])], undefined).review).toEqual([{ reason: 'check_quantity', ingredient: 'Chicken Stock Concentrate', productId: 6000 }])
    expect(run([packet(['Bibimbap'])], 'weird').review).toHaveLength(1)
  })

  it('buys one pack per recipe even when the recipe list is unknown', () => {
    const result = run([{ canonical_name: 'chicken stock', name: 'Chicken Stock Concentrate', quantity: 1, unit: 'packet' }], 'per_recipe')
    expect(result.lines[0].packs).toBe(1)
  })
})
