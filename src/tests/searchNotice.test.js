// Wording for the Recipes search box when no ingredient matches what is typed (idea-no-match-notice):
// it must say how many recipes match by name and course, not look like "no results".
import { describe, it, expect } from 'vitest'
import { recipeCountText, searchNotice, resultsLine } from '@/lib/searchNotice'

describe('recipeCountText', () => {
  it('says 1 recipe or n recipes', () => {
    expect(recipeCountText(1)).toBe('1 recipe')
    expect(recipeCountText(14)).toBe('14 recipes')
    expect(recipeCountText(0)).toBe('0 recipes')
  })
})

describe('searchNotice', () => {
  it('tells how many recipes match and that tapping shows them', () => {
    expect(searchNotice({ query: 'Cookies', count: 14 })).toBe('14 recipes match "Cookies". Tap to see them.')
  })
  it('uses the singular for one recipe', () => {
    expect(searchNotice({ query: 'Cookies', count: 1 })).toBe('1 recipe matches "Cookies". Tap to see it.')
  })
  it('says plainly when nothing matches', () => {
    expect(searchNotice({ query: 'Cookies', count: 0 })).toBe('No recipes match "Cookies".')
  })
  it('trims the typed text', () => {
    expect(searchNotice({ query: '  soup ', count: 3 })).toBe('3 recipes match "soup". Tap to see them.')
  })
  it('gives nothing while the count is not known or nothing is typed', () => {
    expect(searchNotice({ query: 'Cookies', count: null })).toBeNull()
    expect(searchNotice({ query: 'Cookies', count: undefined })).toBeNull()
    expect(searchNotice({ query: '   ', count: 5 })).toBeNull()
    expect(searchNotice({ query: '', count: 5 })).toBeNull()
    expect(searchNotice({})).toBeNull()
  })
})

describe('resultsLine', () => {
  it('is the count above the list while a search or ingredient filter is on', () => {
    expect(resultsLine(14)).toBe('14 recipes match')
    expect(resultsLine(1)).toBe('1 recipe matches')
    expect(resultsLine(0)).toBe('No recipes match')
  })
})
