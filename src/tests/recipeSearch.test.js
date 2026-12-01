import { describe, it, expect } from 'vitest'
import {
  MAX_RECIPE_PAGES, recipeSearchPrompt, recipePagesFrom, searchSuggestionsHtml,
} from '../../supabase/functions/_shared/recipeSearch.ts'

const chunk = (uri, title) => ({ web: { uri, title } })
const candidate = (chunks, html = '<div class="chips">Pad Thai recipe</div>') => ({
  groundingMetadata: { webSearchQueries: ['pad thai recipe'], searchEntryPoint: { renderedContent: html }, groundingChunks: chunks },
})

describe('recipeSearchPrompt', () => {
  it('asks for recipe pages for the dish, with cuisine and country when known', () => {
    const p = recipeSearchPrompt({ name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand' })
    expect(p).toMatch(/Pad Thai/)
    expect(p).toMatch(/Thai/)
    expect(p).toMatch(/recipe/i)
    expect(p).toMatch(/3/)
  })
  it('works with only a name, and keeps it to one tidy line without quotes', () => {
    const p = recipeSearchPrompt({ name: ' Oma"s \n stamppot ' })
    expect(p).toMatch(/Omas stamppot/)
    expect(p).not.toMatch(/"s/)
  })
})

describe('recipePagesFrom', () => {
  it('gives up to 3 pages in Google’s order, with their titles', () => {
    const pages = recipePagesFrom(candidate([
      chunk('https://vertexaisearch.cloud.google.com/grounding-api-redirect/a', 'hot-thai-kitchen.com'),
      chunk('https://vertexaisearch.cloud.google.com/grounding-api-redirect/b', 'seriouseats.com'),
      chunk('https://vertexaisearch.cloud.google.com/grounding-api-redirect/c', 'bbcgoodfood.com'),
      chunk('https://vertexaisearch.cloud.google.com/grounding-api-redirect/d', 'allrecipes.com'),
    ]))
    expect(MAX_RECIPE_PAGES).toBe(3)
    expect(pages).toEqual([
      { title: 'hot-thai-kitchen.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/a' },
      { title: 'seriouseats.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/b' },
      { title: 'bbcgoodfood.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/c' },
    ])
  })
  it('skips repeats, non-https links and chunks without a link', () => {
    const pages = recipePagesFrom(candidate([
      chunk('https://example.com/a', 'A'),
      chunk('https://example.com/a', 'A again'),
      chunk('http://example.com/b', 'B'),
      chunk('javascript:alert(1)', 'C'),
      { retrievedContext: {} },
      chunk('https://example.com/d', ''),
    ]))
    expect(pages).toEqual([
      { title: 'A', url: 'https://example.com/a' },
      { title: 'example.com', url: 'https://example.com/d' },
    ])
  })
  it('is empty without grounding', () => {
    expect(recipePagesFrom({})).toEqual([])
    expect(recipePagesFrom(null)).toEqual([])
  })
})

describe('searchSuggestionsHtml', () => {
  it('gives Google’s Search Suggestions as returned', () => {
    expect(searchSuggestionsHtml(candidate([]))).toBe('<div class="chips">Pad Thai recipe</div>')
  })
  it('is null when missing, empty or very large', () => {
    expect(searchSuggestionsHtml({})).toBeNull()
    expect(searchSuggestionsHtml(candidate([], ''))).toBeNull()
    expect(searchSuggestionsHtml(candidate([], 'x'.repeat(70_000)))).toBeNull()
  })
})
