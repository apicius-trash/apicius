// @vitest-environment node
// The short history of the dish behind a recipe (docs/adr/0039): which dish it is, what Wikipedia's article says about
// where it comes from, and the checks on what Gemini writes from it. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import {
  DISH_BATCH, HISTORY_LIMITS, articleUrl, dishPrompt, historyDish, historyPrompt, originPassage, parseDishes, parseHistory, readArticle,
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
  it('counts a side or vegetable dish when it is the recipe itself', () => {
    const prompt = dishPrompt(items)
    expect(prompt).toContain('"Southern Collard Greens with Smoked Turkey" → collard greens')
    expect(prompt).toMatch(/side dish.*when it is the recipe itself/i)
  })
  it('prefers the version of the recipe\'s own country', () => {
    expect(dishPrompt(items)).toContain('"region"')
    expect(dishPrompt([{ ...items[0], name: 'Classic Lentil Soup', cuisine: 'Bulgarian' }])).toContain('"cuisine": "Bulgarian"')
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
      a: { dish: 'chicken tikka masala', article: 'Chicken tikka masala', region: null },
      b: { dish: 'tacos', article: 'Taco', region: null },
      c: null,
    })
  })
  it('leaves out recipes Gemini did not answer, so they are asked again', () => {
    expect(parseDishes([{ id: 'a', dish: 'tacos', article: 'Taco' }, { id: 'zzz', dish: 'x', article: 'X' }], items))
      .toEqual({ a: { dish: 'tacos', article: 'Taco', region: null } })
    expect(parseDishes('nope', items)).toEqual({})
  })
  it('treats half an answer or an impossible title as no known dish', () => {
    for (const bad of [{ dish: 'tacos' }, { article: 'Taco' }, { dish: 'tacos', article: 'Taco|Pizza' }, { dish: 'tacos', article: 'x'.repeat(200) }, { dish: 'tacos', article: 'Taco#History' }]) {
      expect(parseDishes([{ id: 'a', ...bad }], items)).toEqual({ a: null })
    }
  })
  it('reads the region of the recipe, and drops one that is not a short name', () => {
    const answer = { id: 'a', dish: 'lentil soup', article: 'Lentil soup' }
    expect(parseDishes([{ ...answer, region: 'Bulgarian' }], items).a.region).toBe('Bulgarian')
    for (const region of [5, '', 'x'.repeat(60), 'Bulgarian 2']) expect(parseDishes([{ ...answer, region }], items).a.region).toBeNull()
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
  it('puts the start and the sections on history and the name first, with their subsections', () => {
    const text = originPassage(article)
    const at = (part) => text.indexOf(part)
    for (const part of ['A taco is a Mexican dish.', 'unclear origin', 'predate the Spanish', 'around 1905']) {
      expect(at(part), part).toBeGreaterThanOrEqual(0)
      expect(at(part), part).toBeLessThan(at('Fill a tortilla'))
    }
  })
  it('then adds the other sections: many articles tell the story under a region or a use (collard greens)', () => {
    const text = originPassage('Collard is a plant.\n\n== Culinary use ==\n=== Southern United States ===\nA staple of Southern cooking.')
    expect(text).toContain('Collard is a plant.')
    expect(text).toContain('A staple of Southern cooking.')
  })
  it('leaves out lists of links and sources, and nutrition', () => {
    const text = originPassage(`${article}\n\n== Nutrition ==\nA taco has 200 calories.\n\n== References ==\nSmith 1999`)
    for (const left of ['Burrito', '200 calories', 'Smith 1999']) expect(text).not.toContain(left)
  })
  it('is never too long, and then keeps the history rather than the rest', () => {
    const text = originPassage(`Intro.\n\n== Recipe ==\n${'Cook it. '.repeat(5000)}\n\n== History ==\nLong ago in Puebla.`)
    expect(text.length).toBeLessThanOrEqual(HISTORY_LIMITS.passage)
    expect(text).toContain('Long ago in Puebla.')
  })
})

describe('historyPrompt', () => {
  const tacos = { dish: 'tacos', article: 'Taco', region: null }
  it('gives the dish and the passage, and says to use only that', () => {
    const prompt = historyPrompt(tacos, 'Tacos predate the Spanish.')
    expect(prompt).toContain('tacos')
    expect(prompt).toContain('Tacos predate the Spanish.')
    expect(prompt).toMatch(/only/i)
    // How a dish became part of a region's cooking or a tradition counts too.
    expect(prompt).toMatch(/tradition/i)
    expect(prompt).not.toMatch(/version of this recipe/i)
  })
  it('asks for the recipe\'s own region first when it has one', () => {
    const prompt = historyPrompt({ dish: 'lentil soup', article: 'Lentil soup', region: 'Bulgarian' }, 'Lentils are old.')
    expect(prompt).toContain('Bulgarian')
    expect(prompt).toMatch(/version of this recipe/i)
  })
})

describe('historyDish', () => {
  const soup = { dish: 'lentil soup', article: 'Lentil soup', region: 'Bulgarian' }
  it('names the region only when the text is about it', () => {
    expect(historyDish(soup, { history: '...', regional: true })).toBe('Bulgarian lentil soup')
    expect(historyDish(soup, { history: '...', regional: false })).toBe('lentil soup')
    expect(historyDish(soup, { history: '...' })).toBe('lentil soup')
    expect(historyDish({ ...soup, region: null }, { regional: true })).toBe('lentil soup')
  })
  it('does not say the region twice', () => {
    expect(historyDish({ ...soup, dish: 'Bulgarian lentil soup' }, { regional: true })).toBe('Bulgarian lentil soup')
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
  it('never dates the Apicius cookbook: Wikipedia\'s own articles disagree', () => {
    const soup = 'The Roman cookbook Apicius, compiled in the 1st century AD, has a lentil soup with chestnuts.'
    expect(parseHistory({ history: soup }, soup)).toBeUndefined()
    const plain = 'The Roman cookbook Apicius has a recipe for lentil soup with chestnuts.'
    expect(parseHistory({ history: plain }, soup)).toBe(plain)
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
