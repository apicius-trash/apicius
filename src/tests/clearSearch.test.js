// The "Clear search" button on the Recipes tab shows only when something is narrowing the list. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { hasActiveSearch } from '@/lib/clearSearch'

describe('hasActiveSearch', () => {
  const nothing = { query: '', ingredients: [], owner: 'all', equipment: [], courses: [] }

  it('is false when nothing is set', () => {
    expect(hasActiveSearch(nothing)).toBe(false)
    expect(hasActiveSearch({})).toBe(false)
    expect(hasActiveSearch()).toBe(false)
  })
  it('is true for text in the search box, but not for spaces only', () => {
    expect(hasActiveSearch({ ...nothing, query: 'curry' })).toBe(true)
    expect(hasActiveSearch({ ...nothing, query: '   ' })).toBe(false)
  })
  it('is true for an ingredient, equipment or course chip', () => {
    expect(hasActiveSearch({ ...nothing, ingredients: ['rice'] })).toBe(true)
    expect(hasActiveSearch({ ...nothing, equipment: ['Wok'] })).toBe(true)
    expect(hasActiveSearch({ ...nothing, courses: ['Dessert'] })).toBe(true)
  })
  it('is true when the list shows only my, friends\' or a group\'s recipes', () => {
    expect(hasActiveSearch({ ...nothing, owner: 'mine' })).toBe(true)
    expect(hasActiveSearch({ ...nothing, owner: 'friends' })).toBe(true)
    expect(hasActiveSearch({ ...nothing, owner: 'group:11111111-1111-4111-8111-111111111111' })).toBe(true)
  })
})
