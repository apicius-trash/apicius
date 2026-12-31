// Ranking with a plan (docs/adr/0037, idea-pantry-planner): only recipes that use a chosen protein, and among
// equally complete recipes the ones that use up the most items marked "use up soon". Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { rankByMissing, rankPlan, useUpLabel } from '@/lib/ingredientRank'

const row = (recipe_id, name) => ({ recipe_id, canonical_name: name, name })
const ROWS = [
  row('c', 'chicken'), row('c', 'spinach'),
  row('b', 'chicken'), row('b', 'lemon'),
  row('z', 'spinach'), row('z', 'rice'),
]
const CHIPS = ['chicken', 'spinach']

describe('rankByMissing with use-up items', () => {
  it('without use-up items the order is unchanged and useUpUsed is empty', () => {
    const ranked = rankByMissing(ROWS, CHIPS, [])
    expect(ranked.map(r => r.recipe_id)).toEqual(['c', 'b', 'z'])
    expect(ranked.every(r => Array.isArray(r.useUpUsed) && r.useUpUsed.length === 0)).toBe(true)
  })
  it('breaks ties by how many use-up items a recipe uses, but fewest missing still comes first', () => {
    const ranked = rankByMissing(ROWS, CHIPS, [], ['spinach'])
    expect(ranked.map(r => r.recipe_id)).toEqual(['c', 'z', 'b'])
    expect(Object.fromEntries(ranked.map(r => [r.recipe_id, r.useUpUsed]))).toEqual({ c: ['spinach'], z: ['spinach'], b: [] })
  })
})

describe('rankPlan', () => {
  it('keeps only recipes that use a chosen protein (a word inside the ingredient is enough)', () => {
    const rows = [...ROWS, row('t', 'chicken thighs'), row('t', 'cumin')]
    expect(rankPlan(rows, ['chicken', 'spinach', 'cumin'], { proteins: ['chicken'] }).map(r => r.recipe_id).sort()).toEqual(['b', 'c', 't'])
    expect(rankPlan(ROWS, CHIPS, { proteins: ['salmon'] })).toEqual([])
  })
  it('any of several proteins is enough', () => {
    const rows = [...ROWS, row('f', 'tofu'), row('f', 'spinach')]
    expect(rankPlan(rows, ['chicken', 'tofu', 'spinach'], { proteins: ['tofu', 'chicken'] }).map(r => r.recipe_id).sort()).toEqual(['b', 'c', 'f'])
  })
  it('with no protein chosen every recipe stays, and use-up items still count', () => {
    expect(rankPlan(ROWS, CHIPS, { proteins: [], useUp: ['spinach'] }).map(r => r.recipe_id)).toEqual(['c', 'z', 'b'])
    expect(rankPlan(ROWS, CHIPS).map(r => r.recipe_id)).toEqual(['c', 'b', 'z'])
  })
  it('uses the household basics like rankByMissing', () => {
    const rows = [row('p', 'chicken'), row('p', 'olive oil'), row('p', 'paprika')]
    expect(rankPlan(rows, ['chicken'], { pantryKeys: ['paprika'] })[0].missingCount).toBe(0)
  })
})

describe('useUpLabel', () => {
  it('names the use-up items a recipe uses, three at most', () => {
    expect(useUpLabel(['spinach'])).toBe('Uses up: spinach')
    expect(useUpLabel(['a', 'b', 'c'])).toBe('Uses up: a, b, c')
    expect(useUpLabel(['a', 'b', 'c', 'd', 'e'])).toBe('Uses up: a, b, c +2 more')
  })
  it('is null when there is nothing to show', () => {
    expect(useUpLabel([])).toBeNull()
    expect(useUpLabel(undefined)).toBeNull()
  })
})
