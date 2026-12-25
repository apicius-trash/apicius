import { describe, it, expect } from 'vitest'
import { BUILT_IN_BASICS, rankByMissing, missingLabel } from '@/lib/ingredientRank'

const row = (recipe_id, canonical_name, name = canonical_name) => ({ recipe_id, canonical_name, name })

describe('rankByMissing (what I have, 25 Dec)', () => {
  it('puts the recipe with the fewest missing ingredients first', () => {
    const rows = [
      row('a', 'chicken'), row('a', 'lemon'), row('a', 'cream'), row('a', 'leek'),
      row('b', 'chicken'), row('b', 'lemon'),
    ]
    const ranked = rankByMissing(rows, ['chicken', 'lemon'])
    expect(ranked.map(r => r.recipe_id)).toEqual(['b', 'a'])
    expect(ranked[0].missing).toEqual([])
    expect(ranked[1].missing).toEqual(['cream', 'leek'])
    expect(ranked[1].missingCount).toBe(2)
  })

  it('leaves out recipes that use none of the chips', () => {
    const rows = [row('a', 'chicken'), row('b', 'beef'), row('b', 'onion')]
    expect(rankByMissing(rows, ['chicken']).map(r => r.recipe_id)).toEqual(['a'])
  })

  it('breaks a tie by the recipe using more of what I have, then by id', () => {
    const rows = [
      row('a', 'chicken'), row('a', 'cream'),
      row('b', 'chicken'), row('b', 'lemon'), row('b', 'cream'), row('b', 'leek'),
      row('c', 'chicken'), row('c', 'lemon'), row('c', 'cream'), row('c', 'leek'),
    ]
    // a misses 1; b and c miss 2 each, so they tie and come out by id.
    const ranked = rankByMissing(rows, ['chicken', 'lemon'])
    expect(ranked.map(r => r.recipe_id)).toEqual(['a', 'b', 'c'])
    // x and y both miss 1; y uses two of my chips, x only one.
    const tie = rankByMissing([row('x', 'chicken'), row('x', 'cream'), row('y', 'chicken'), row('y', 'lemon'), row('y', 'leek')], ['chicken', 'lemon'])
    expect(tie.map(r => r.recipe_id)).toEqual(['y', 'x'])
  })

  it('matches a chip inside a longer ingredient name, ignoring case', () => {
    const rows = [row('a', 'chicken breast', 'Chicken Breasts'), row('a', 'lemon')]
    const [only] = rankByMissing(rows, ['Chicken', 'lemon'])
    expect(only.missing).toEqual([])
    expect(only.have).toEqual(['Chicken', 'lemon'])
  })

  it('never counts built-in basics as missing', () => {
    const rows = [row('a', 'chicken'), row('a', 'salt'), row('a', 'olive oil'), row('a', 'black pepper'), row('a', 'water')]
    expect(rankByMissing(rows, ['chicken'])[0].missing).toEqual([])
  })

  it('does not treat bell pepper as the pepper basic', () => {
    const rows = [row('a', 'chicken'), row('a', 'bell pepper')]
    expect(rankByMissing(rows, ['chicken'])[0].missing).toEqual(['bell pepper'])
  })

  it('never counts the household "always at home" list as missing', () => {
    const rows = [row('a', 'chicken'), row('a', 'smoked paprika'), row('a', 'cream')]
    const [only] = rankByMissing(rows, ['chicken'], ['smoked paprika'])
    expect(only.missing).toEqual(['cream'])
  })

  it('lists each missing ingredient once, by its canonical name, falling back to the name', () => {
    const rows = [row('a', 'chicken'), row('a', 'cream'), row('a', 'cream', 'double cream'), row('a', null, 'fresh dill')]
    expect(rankByMissing(rows, ['chicken'])[0].missing).toEqual(['cream', 'fresh dill'])
  })

  it('returns nothing without chips', () => {
    expect(rankByMissing([row('a', 'chicken')], [])).toEqual([])
    expect(rankByMissing([row('a', 'chicken')], ['  '])).toEqual([])
  })

  it('keeps the basics list to plain staples', () => {
    for (const word of ['salt', 'pepper', 'water', 'olive oil']) expect(BUILT_IN_BASICS).toContain(word)
  })
})

describe('missingLabel', () => {
  it('says when nothing is missing', () => {
    expect(missingLabel([])).toBe('You have everything')
  })
  it('lists up to three', () => {
    expect(missingLabel(['lemon'])).toBe('Missing 1: lemon')
    expect(missingLabel(['lemon', 'cream', 'leek'])).toBe('Missing 3: lemon, cream, leek')
  })
  it('shortens a longer list', () => {
    expect(missingLabel(['lemon', 'cream', 'leek', 'dill', 'rice'])).toBe('Missing 5: lemon, cream, leek +2 more')
  })
})
