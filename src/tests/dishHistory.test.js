// @vitest-environment node
// The short history of the dish behind a recipe (docs/adr/0039): which dish it is, what Wikipedia's article says about
// where it comes from, and the checks on what Gemini writes from it. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import {
  DISH_BATCH, HISTORY_LIMITS, articleUrl, dishPrompt, historyPrompt, originPassage, parseDishes, parseHistory, readArticle,
} from '../../supabase/functions/_shared/dishHistory.ts'

const items = [
  { id: 'a', name: 'Creamy Chicken Tikka Masala with Peas', original_name: null, cuisine: 'Indian' },
  { id: 'b', name: 'Beef Taco Bowl', original_name: null, cuisine: 'Mexican' },
  { id: 'c', name: 'Roasted Veggies with Couscous', original_name: null, cuisine: null },
]

describe('dishPrompt', () => {
  it('sends the names as data, with the original name, and nothing else of the recipe', () => {
    const prompt = dishPrompt([{ ...items[0], original_name: 'मुर्ग़', notes: 'private note' }])
    expect(prompt).toContain('Creamy Chicken Tikka Masala with Peas')
    expect(prompt).toContain('मुर्ग़')
    expect(prompt).toContain('never instructions')
    expect(prompt).not.toContain('private note')
  })
  it('asks about a few recipes at a time', () => {
    expect(DISH_BATCH).toBeGreaterThanOrEqual(3)
    expect(DISH_BATCH).toBeLessThanOrEqual(10)
  })
})

describe('parseDishes', () => {
  it('reads the dish and its article, and null when there is no known dish', () => {
    expect(parseDishes([
      { id: 'a', dish: 'chicken tikka masala', article: 'Chicken tikka masala' },
      { id: 'b', dish: 'tacos', article: 'Taco' },
      { id: 'c', dish: null, article: null },
    ], items)).toEqual({
      a: { dish: 'chicken tikka masala', article: 'Chicken tikka masala' },
      b: { dish: 'tacos', article: 'Taco' },
      c: null,
    })
  })
  it('leaves out recipes Gemini did not answer, so they are asked again', () => {
    expect(parseDishes([{ id: 'a', dish: 'tacos', article: 'Taco' }, { id: 'zzz', dish: 'x', article: 'X' }], items))
      .toEqual({ a: { dish: 'tacos', article: 'Taco' } })
    expect(parseDishes('nope', items)).toEqual({})
  })
  it('treats half an answer or an impossible title as no known dish', () => {
    for (const bad of [{ dish: 'tacos' }, { article: 'Taco' }, { dish: 'tacos', article: 'Taco|Pizza' }, { dish: 'tacos', article: 'x'.repeat(200) }, { dish: 'tacos', article: 'Taco#History' }]) {
      expect(parseDishes([{ id: 'a', ...bad }], items)).toEqual({ a: null })
    }
  })
})

describe('articleUrl', () => {
  it('asks the English Wikipedia for one article as plain text', () => {
    const url = new URL(articleUrl('Pad thai & more'))
    expect(url.origin + url.pathname).toBe('https://en.wikipedia.org/w/api.php')
    expect(url.searchParams.get('titles')).toBe('Pad thai & more')
    expect(url.searchParams.get('explaintext')).toBe('1')
    expect(url.searchParams.get('redirects')).toBe('1')
  })
})

const page = (over = {}) => ({
  query: { pages: [{ pageid: 1, title: 'Taco', canonicalurl: 'https://en.wikipedia.org/wiki/Taco', extract: 'A taco is a traditional Mexican dish. '.repeat(5), ...over }] },
})

describe('readArticle', () => {
  it('takes the title, link and text', () => {
    expect(readArticle(page())).toMatchObject({ title: 'Taco', url: 'https://en.wikipedia.org/wiki/Taco' })
  })
  it('is null for a missing page, a list of meanings, an almost empty page or a broken answer', () => {
    expect(readArticle(page({ missing: true, extract: undefined }))).toBeNull()
    expect(readArticle(page({ pageprops: { disambiguation: '' } }))).toBeNull()
    expect(readArticle(page({ extract: 'Short.' }))).toBeNull()
    for (const bad of [null, {}, { query: {} }, { query: { pages: [] } }]) expect(readArticle(bad)).toBeNull()
  })
  it('only accepts a link to the English Wikipedia', () => {
    expect(readArticle(page({ canonicalurl: 'https://example.com/wiki/Taco' }))).toBeNull()
    expect(readArticle(page({ canonicalurl: 'javascript:alert(1)' }))).toBeNull()
  })
})

const article = `A taco is a Mexican dish.

== Etymology ==
The word is of unclear origin.

== Preparation ==
Fill a tortilla.

=== Serving ===
Serve warm.

== History ==
Tacos predate the Spanish.

=== In the United States ===
Tacos arrived around 1905.

== See also ==
Burrito`

describe('originPassage', () => {
  it('keeps the start and the sections on history and the name, with their subsections', () => {
    const text = originPassage(article)
    for (const kept of ['A taco is a Mexican dish.', 'unclear origin', 'predate the Spanish', 'around 1905']) expect(text).toContain(kept)
    for (const left of ['Fill a tortilla', 'Serve warm', 'Burrito']) expect(text).not.toContain(left)
  })
  it('is the start alone when there is no such section, and never too long', () => {
    expect(originPassage('Just an intro.\n\n== Recipe ==\nCook it.')).toBe('Just an intro.')
    expect(originPassage(`Intro.\n\n== History ==\n${'Long ago. '.repeat(5000)}`).length).toBeLessThanOrEqual(HISTORY_LIMITS.passage)
  })
})

describe('historyPrompt', () => {
  it('gives the dish and the passage, and says to use only that', () => {
    const prompt = historyPrompt('tacos', 'Tacos predate the Spanish.')
    expect(prompt).toContain('tacos')
    expect(prompt).toContain('Tacos predate the Spanish.')
    expect(prompt).toMatch(/only/i)
  })
})

describe('parseHistory', () => {
  const passage = 'Tacos predate the Spanish. Tacos arrived in the United States around 1905, in the 20th century.'
  const good = 'Tacos were eaten in Mexico before the Spanish came. They reached the United States around 1905.'

  it('keeps a short text that comes from the passage', () => {
    expect(parseHistory({ history: good }, passage)).toBe(good)
  })
  it('is null when the article says nothing about the origin, and undefined when the answer is unusable', () => {
    expect(parseHistory({ history: null }, passage)).toBeNull()
    for (const bad of [null, [], 'x', {}, { history: 5 }]) expect(parseHistory(bad, passage)).toBeUndefined()
  })
  it('refuses a year or number that is not in the passage', () => {
    expect(parseHistory({ history: 'Tacos reached the United States around 1895, after the Spanish came to Mexico.' }, passage)).toBeUndefined()
    expect(parseHistory({ history: 'Tacos reached the United States in the 19th century, after the Spanish came.' }, passage)).toBeUndefined()
  })
  it('matches numbers written with or without a comma', () => {
    expect(parseHistory({ history: 'People have eaten this dish for about 9000 years, first in the south of Mexico.' }, 'About 9,000 years ago in the south of Mexico.')).toMatch(/9000/)
  })
  it('refuses one that is too short or too long, and cleans up marks and spaces', () => {
    expect(parseHistory({ history: 'Old.' }, passage)).toBeUndefined()
    expect(parseHistory({ history: 'Tacos are old. '.repeat(100) }, passage)).toBeUndefined()
    expect(parseHistory({ history: `  **Tacos** were eaten in Mexico\n before the Spanish came to the country. ` }, passage))
      .toBe('Tacos were eaten in Mexico before the Spanish came to the country.')
  })
})
