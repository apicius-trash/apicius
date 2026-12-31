// The planning sheet after a pantry photo (docs/adr/0037, idea-pantry-planner): the detected food by category,
// the protein and use-up choices, and the one-line summary. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import {
  CATEGORY_ORDER, groupByCategory, proteinNames, defaultUseUp, mergeDetails, pruneChoices, planSummary,
} from '@/lib/pantryPlan'

const d = (name, category, perishable = false) => ({ name, category, perishable })
const DETAILS = [
  d('rice', 'pantry'), d('chicken thighs', 'protein', true), d('spinach', 'produce', true),
  d('milk', 'dairy', true), d('tofu', 'protein', true), d('saffron', 'other'), d('cumin', 'pantry'),
]

describe('groupByCategory', () => {
  it('groups in a fixed order, keeps each group in the order given and leaves empty groups out', () => {
    expect(CATEGORY_ORDER).toEqual(['protein', 'produce', 'dairy', 'pantry', 'other'])
    const groups = groupByCategory(DETAILS)
    expect(groups.map(g => g.category)).toEqual(['protein', 'produce', 'dairy', 'pantry', 'other'])
    expect(groups[0].items.map(i => i.name)).toEqual(['chicken thighs', 'tofu'])
    expect(groups[3].items.map(i => i.name)).toEqual(['rice', 'cumin'])
    expect(groupByCategory([d('kale', 'produce')]).map(g => g.category)).toEqual(['produce'])
  })
  it('gives each group a plain label', () => {
    const labels = Object.fromEntries(groupByCategory(DETAILS).map(g => [g.category, g.label]))
    expect(labels).toEqual({ protein: 'Protein', produce: 'Produce', dairy: 'Dairy', pantry: 'Pantry staples', other: 'Other' })
  })
  it('puts an unknown category in other and skips anything that is not an item', () => {
    const groups = groupByCategory([d('mystery', 'weird'), null, 'x', { category: 'protein' }])
    expect(groups.map(g => g.category)).toEqual(['other'])
    expect(groups[0].items.map(i => i.name)).toEqual(['mystery'])
    expect(groupByCategory(undefined)).toEqual([])
  })
})

describe('proteinNames and defaultUseUp', () => {
  it('lists the proteins', () => {
    expect(proteinNames(DETAILS)).toEqual(['chicken thighs', 'tofu'])
    expect(proteinNames([])).toEqual([])
  })
  it('suggests the perishable items to use up', () => {
    expect(defaultUseUp(DETAILS)).toEqual(['chicken thighs', 'spinach', 'milk', 'tofu'])
    expect(defaultUseUp(undefined)).toEqual([])
  })
})

describe('mergeDetails', () => {
  it('adds new items after the existing ones; the first copy of a name wins (any case)', () => {
    const merged = mergeDetails([d('rice', 'pantry'), d('milk', 'dairy', true)], [d('Milk', 'other'), d('kale', 'produce', true)])
    expect(merged).toEqual([d('rice', 'pantry'), d('milk', 'dairy', true), d('kale', 'produce', true)])
    expect(mergeDetails(undefined, [d('kale', 'produce')])).toEqual([d('kale', 'produce')])
    expect(mergeDetails(undefined, undefined)).toEqual([])
  })
})

describe('pruneChoices', () => {
  it('keeps only choices that are still chips (any case), written as the chip is', () => {
    const out = pruneChoices({ proteins: ['tofu', 'Chicken thighs'], useUp: ['spinach', 'milk'] }, ['chicken thighs', 'spinach', 'rice'])
    expect(out).toEqual({ proteins: ['chicken thighs'], useUp: ['spinach'] })
  })
  it('copes with nothing', () => {
    expect(pruneChoices(undefined, ['a'])).toEqual({ proteins: [], useUp: [] })
    expect(pruneChoices({ proteins: ['a'], useUp: ['a'] }, undefined)).toEqual({ proteins: [], useUp: [] })
  })
})

describe('planSummary', () => {
  it('says what is being cooked and used up', () => {
    expect(planSummary({ proteins: ['chicken'], useUp: ['spinach', 'milk'] })).toBe('Cooking with chicken. Using up spinach, milk.')
    expect(planSummary({ proteins: ['chicken', 'tofu'], useUp: [] })).toBe('Cooking with chicken, tofu.')
    expect(planSummary({ proteins: [], useUp: ['kale'] })).toBe('Using up kale.')
  })
  it('is null when nothing is chosen', () => {
    expect(planSummary({ proteins: [], useUp: [] })).toBeNull()
    expect(planSummary({})).toBeNull()
    expect(planSummary(undefined)).toBeNull()
  })
})
