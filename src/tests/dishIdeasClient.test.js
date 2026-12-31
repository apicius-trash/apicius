// Dish ideas on the Recipes tab (docs/adr/0038): the request, the sources used most in Apicius, the search link
// for a dish on a source, and the messages. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { MAX_SOURCES, CUISINE_OPTIONS, TIME_OPTIONS, DIET_OPTIONS, dishRequest, topSources, sourceSearchUrl, dishErrorMessage } from '@/lib/dishIdeas'

describe('dishRequest', () => {
  it('sends the chips with the protein and use-up choices', () => {
    expect(dishRequest(['chicken', 'spinach'], { proteins: ['chicken'], useUp: ['spinach'] }))
      .toEqual({ ingredients: ['chicken', 'spinach'], proteins: ['chicken'], useUp: ['spinach'] })
  })
  it('works without choices and sends at most 60 ingredients', () => {
    expect(dishRequest(['rice'])).toEqual({ ingredients: ['rice'], proteins: [], useUp: [] })
    const many = Array.from({ length: 80 }, (_, i) => `food ${i}`)
    expect(dishRequest(many).ingredients).toHaveLength(60)
  })
})

describe('topSources', () => {
  const link = (url) => ({ source_url: url, source_name: null })
  const rows = [
    link('https://www.seriouseats.com/a'), link('https://www.seriouseats.com/b'), link('https://seriouseats.com/c'),
    link('https://www.seriouseats.com/d'), link('https://seriouseats.com/e'),
    { source_name: 'HelloFresh', source_url: null }, { source_name: 'HelloFresh', source_url: null },
    { source_name: 'HelloFresh', source_url: null }, { source_name: 'HelloFresh', source_url: null },
    link('https://cooking.nytimes.com/x'), link('https://cooking.nytimes.com/y'),
    { source_name: "Grandma's book", source_url: null },
    { source_name: null, source_url: null }, { source_name: '  ', source_url: 'not a link' },
  ]
  it('counts by website (www ignored) or by source name, most used first', () => {
    const top = topSources(rows)
    expect(top.slice(0, 3)).toEqual([
      { label: 'seriouseats.com', host: 'seriouseats.com', count: 5 },
      { label: 'HelloFresh', host: 'hellofresh.com', count: 4 },
      { label: 'cooking.nytimes.com', host: 'cooking.nytimes.com', count: 2 },
    ])
  })
  it('keeps a source name without a known website, with no host', () => {
    expect(topSources(rows).find(s => s.label === "Grandma's book")).toEqual({ label: "Grandma's book", host: null, count: 1 })
  })
  it('ignores recipes with no source and keeps at most 5 (or the limit given)', () => {
    expect(topSources(rows).every(s => s.count > 0)).toBe(true)
    expect(MAX_SOURCES).toBe(5)
    const six = Array.from({ length: 8 }, (_, i) => link(`https://site${i}.com/r`))
    expect(topSources(six)).toHaveLength(5)
    expect(topSources(rows, 2)).toHaveLength(2)
  })
  it('breaks ties by label and copes with nothing', () => {
    expect(topSources([link('https://b.com/1'), link('https://a.com/1')]).map(s => s.label)).toEqual(['a.com', 'b.com'])
    expect(topSources([])).toEqual([])
    expect(topSources(undefined)).toEqual([])
  })
})

describe('sourceSearchUrl', () => {
  it('searches the dish on that website only', () => {
    expect(sourceSearchUrl('chicken curry', { label: 'seriouseats.com', host: 'seriouseats.com' }))
      .toBe('https://www.google.com/search?q=chicken%20curry%20recipe%20site%3Aseriouseats.com')
  })
  it('searches for the source name when it has no website', () => {
    const url = sourceSearchUrl('chicken curry', { label: "Grandma's book", host: null })
    expect(url.startsWith('https://www.google.com/search?q=')).toBe(true)
    expect(url).toContain(encodeURIComponent('"Grandma\'s book"'))
    expect(url).not.toContain('site%3A')
  })
})

describe('dishErrorMessage', () => {
  it('has a plain message for each answer of the function', () => {
    expect(dishErrorMessage('daily_limit')).toBe('You have asked for dish ideas many times today. Try again tomorrow.')
    expect(dishErrorMessage('bad_request')).toBe('Add some ingredients first, then ask for dish ideas.')
    expect(dishErrorMessage('unreadable')).toBe('No dish ideas for that. Try different ingredients.')
  })
  it('says something went wrong for anything else', () => {
    expect(dishErrorMessage('no_answer')).toBe('Something went wrong. Try again.')
    expect(dishErrorMessage(undefined)).toBe('Something went wrong. Try again.')
    expect(dishErrorMessage('')).toBe('Something went wrong. Try again.')
  })
})

describe('dish preference options', () => {
  it('each row starts with Any (no value), then the choices the function accepts', () => {
    expect(CUISINE_OPTIONS.map(o => o.value)).toEqual([null, 'italian', 'mexican', 'asian', 'indian', 'mediterranean', 'american'])
    expect(CUISINE_OPTIONS.map(o => o.label)).toEqual(['Any', 'Italian', 'Mexican', 'Asian', 'Indian', 'Mediterranean', 'American'])
    expect(TIME_OPTIONS.map(o => o.value)).toEqual([null, 20, 40, 60])
    expect(TIME_OPTIONS.map(o => o.label)).toEqual(['Any time', '20 min', '40 min', '1 hour'])
    expect(DIET_OPTIONS.map(o => o.value)).toEqual([null, 'vegetarian', 'vegan'])
    expect(DIET_OPTIONS.map(o => o.label)).toEqual(['Any', 'Vegetarian', 'Vegan'])
  })
})

describe('dishRequest with preferences', () => {
  it('adds the cuisine, time limit and diet that are chosen', () => {
    expect(dishRequest(['rice'], { cuisine: 'indian', maxMinutes: 40, diet: 'vegan' }))
      .toEqual({ ingredients: ['rice'], proteins: [], useUp: [], cuisine: 'indian', maxMinutes: 40, diet: 'vegan' })
  })
  it('leaves out Any (null, empty or missing) so the request stays as before', () => {
    expect(dishRequest(['rice'], { cuisine: null, maxMinutes: null, diet: '' }))
      .toEqual({ ingredients: ['rice'], proteins: [], useUp: [] })
  })
  it('leaves out values that are not on the lists', () => {
    expect(dishRequest(['rice'], { cuisine: 'klingon', maxMinutes: 25, diet: 'keto' }))
      .toEqual({ ingredients: ['rice'], proteins: [], useUp: [] })
  })
})

describe('sourceSearchUrl with choices', () => {
  const query = (url) => decodeURIComponent(new URL(url).searchParams.get('q'))
  it('adds the cuisine, the diet and the time limit to the search, before the site', () => {
    const url = sourceSearchUrl('chicken curry', { label: 'seriouseats.com', host: 'seriouseats.com' }, { cuisine: 'indian', diet: 'vegetarian', maxMinutes: 20 })
    expect(query(url)).toBe('chicken curry recipe indian vegetarian under 20 minutes site:seriouseats.com')
  })
  it('adds only what is chosen', () => {
    const url = sourceSearchUrl('pad thai', { label: 'x.com', host: 'x.com' }, { maxMinutes: 40 })
    expect(query(url)).toBe('pad thai recipe under 40 minutes site:x.com')
  })
  it('puts the choices before the source name when it has no website', () => {
    const url = sourceSearchUrl('pad thai', { label: "Grandma's book", host: null }, { diet: 'vegan' })
    expect(query(url)).toBe('pad thai recipe vegan "Grandma\'s book"')
  })
  it('is the same as before when nothing is chosen', () => {
    const source = { label: 'x.com', host: 'x.com' }
    expect(sourceSearchUrl('pad thai', source, { cuisine: null, maxMinutes: null, diet: null })).toBe(sourceSearchUrl('pad thai', source))
  })
})
