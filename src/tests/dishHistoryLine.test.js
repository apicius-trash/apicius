// The folded "About tacos" line on a recipe (docs/adr/0039): when it shows, and what is in it. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { dishHistoryOf } from '@/lib/dishHistory'

const history = { dish: 'tacos', text: 'Tacos are older than the Spanish in Mexico.', title: 'Taco', url: 'https://en.wikipedia.org/wiki/Taco' }

describe('dishHistoryOf', () => {
  it('gives the heading, text and link', () => {
    expect(dishHistoryOf({ dish_history: history })).toEqual({ heading: 'About tacos', text: history.text, title: 'Taco', url: history.url })
  })
  it('is null for a recipe without one', () => {
    for (const recipe of [null, undefined, {}, { dish_history: null }]) expect(dishHistoryOf(recipe)).toBeNull()
  })
  it('is null when a part is missing or empty', () => {
    for (const key of ['dish', 'text', 'title', 'url']) {
      expect(dishHistoryOf({ dish_history: { ...history, [key]: undefined } })).toBeNull()
      expect(dishHistoryOf({ dish_history: { ...history, [key]: ' ' } })).toBeNull()
    }
  })
  it('only links to the English Wikipedia', () => {
    for (const url of ['https://example.com/wiki/Taco', 'javascript:alert(1)', 'https://en.wikipedia.org.evil.com/wiki/Taco']) {
      expect(dishHistoryOf({ dish_history: { ...history, url } })).toBeNull()
    }
  })
})
