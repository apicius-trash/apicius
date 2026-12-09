// @vitest-environment node
// Food map, phase F3 (docs/adr/0012 point 6): Gemini suggests the dish in a food photo.
import { describe, it, expect } from 'vitest'
import {
  DISH_PROMPT, MAX_DISH_SUGGESTIONS, checkDishSuggestions, checkDishChoice, tasteAtlasLink, dishPrompt,
} from '../../supabase/functions/_shared/dishes.ts'

describe('DISH_PROMPT', () => {
  it('asks for the 3 most likely dishes about the food only, as JSON', () => {
    expect(MAX_DISH_SUGGESTIONS).toBe(3)
    expect(DISH_PROMPT).toMatch(/3/)
    expect(DISH_PROMPT).toMatch(/"dishes"/)
    expect(DISH_PROMPT).toMatch(/"name"/)
    expect(DISH_PROMPT).toMatch(/"cuisine"/)
    expect(DISH_PROMPT).toMatch(/"country"/)
    expect(DISH_PROMPT).toMatch(/"confidence"/)
  })
  it('tells Gemini to describe only the food, never people', () => {
    expect(DISH_PROMPT).toMatch(/only the food/i)
    expect(DISH_PROMPT).toMatch(/people/i)
  })
  it('asks whether the photo is acceptable, for the safety check (ADR 0017 step e)', () => {
    expect(DISH_PROMPT).toMatch(/"content_ok"/)
    expect(DISH_PROMPT).toMatch(/sexual|nudity/i)
  })
})

describe('checkDishSuggestions', () => {
  const pad = { name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand', confidence: 0.82 }
  it('keeps up to 3 tidy suggestions, most likely first', () => {
    const reply = { dishes: [
      { name: ' Pad  See Ew ', cuisine: 'Thai', country: 'Thailand', confidence: 0.1 },
      pad,
      { name: 'Drunken Noodles', cuisine: 'Thai', country: 'Thailand', confidence: 0.3 },
      { name: 'Lo Mein', cuisine: 'Chinese', country: 'China', confidence: 0.05 },
    ] }
    expect(checkDishSuggestions(reply)).toEqual([
      pad,
      { name: 'Drunken Noodles', cuisine: 'Thai', country: 'Thailand', confidence: 0.3 },
      { name: 'Pad See Ew', cuisine: 'Thai', country: 'Thailand', confidence: 0.1 },
    ])
  })
  it('drops repeats, nameless entries and over-long names; cuisine and country may be missing', () => {
    const reply = { dishes: [pad, { ...pad, name: 'pad thai' }, { cuisine: 'Thai' }, { name: 'x'.repeat(81) }, { name: 'Curry', confidence: 'high' }] }
    expect(checkDishSuggestions(reply)).toEqual([pad, { name: 'Curry', cuisine: null, country: null, confidence: null }])
  })
  it('keeps confidence between 0 and 1, rounded', () => {
    expect(checkDishSuggestions({ dishes: [{ name: 'A', confidence: 1.7 }] })[0].confidence).toBe(1)
    expect(checkDishSuggestions({ dishes: [{ name: 'A', confidence: 0.12345 }] })[0].confidence).toBe(0.12)
    expect(checkDishSuggestions({ dishes: [{ name: 'A', confidence: -1 }] })[0].confidence).toBe(0)
  })
  it('gives nothing when there is no food or the reply is broken', () => {
    expect(checkDishSuggestions({ not_food: true, dishes: [pad] })).toEqual([])
    expect(checkDishSuggestions({ dishes: 'pad thai' })).toEqual([])
    expect(checkDishSuggestions(null)).toEqual([])
  })
})

describe('checkDishSuggestions cleans Gemini\'s words (ADR 0016)', () => {
  it('removes links, markup and hidden characters, and drops a dish with nothing left', () => {
    const reply = { dishes: [
      { name: '<b>Pad Thai</b> https://spam.example', cuisine: 'Thai‮', country: '<i>Thailand</i>', confidence: 0.9 },
      { name: 'www.spam.example', cuisine: 'Thai', country: 'Thailand', confidence: 0.5 },
    ] }
    expect(checkDishSuggestions(reply)).toEqual([{ name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand', confidence: 0.9 }])
  })
})

describe('checkDishChoice', () => {
  it('refuses a typed dish with links or code', () => {
    for (const input of [{ name: 'Pad Thai www.spam.example' }, { name: 'Pad Thai', cuisine: '<b>Thai</b>' }]) {
      expect(checkDishChoice(input)).toEqual({ ok: false, message: 'Remove links and code from the dish.' })
    }
  })
  it('accepts a pasted dish, silently dropping characters nobody can see', () => {
    expect(checkDishChoice({ name: 'Pad Thai​', cuisine: '﻿Thai', country: 'Thai‮land' }))
      .toEqual({ ok: true, name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand' })
  })
  it('tidies a picked or typed dish', () => {
    expect(checkDishChoice({ name: '  Bitterballen ', cuisine: ' Dutch', country: 'Netherlands ' }))
      .toEqual({ ok: true, name: 'Bitterballen', cuisine: 'Dutch', country: 'Netherlands' })
    expect(checkDishChoice({ name: 'Stroopwafel' })).toEqual({ ok: true, name: 'Stroopwafel', cuisine: null, country: null })
  })
  it('explains a missing or too-long name, cuisine or country', () => {
    expect(checkDishChoice({ name: '  ' })).toMatchObject({ ok: false })
    expect(checkDishChoice({ name: 'x'.repeat(81) }).message).toMatch(/80/)
    expect(checkDishChoice({ name: 'A', cuisine: 'x'.repeat(41) }).message).toMatch(/40/)
    expect(checkDishChoice({ name: 'A', country: 'x'.repeat(61) }).message).toMatch(/60/)
  })
})

describe('tasteAtlasLink', () => {
  it('searches TasteAtlas for the dish (through Google)', () => {
    const u = new URL(tasteAtlasLink('Pad Thai'))
    expect(u.origin + u.pathname).toBe('https://www.google.com/search')
    expect(u.searchParams.get('q')).toBe('site:tasteatlas.com Pad Thai')
  })
})

describe('dishPrompt (with the place, F3 auto-tag)', () => {
  it('is the plain prompt without a place', () => {
    expect(dishPrompt(null)).toBe(DISH_PROMPT)
    expect(dishPrompt('   ')).toBe(DISH_PROMPT)
  })
  it('adds the place as a hint, after the plain prompt', () => {
    const p = dishPrompt('Bangkok, Thailand')
    expect(p.startsWith(DISH_PROMPT)).toBe(true)
    expect(p).toMatch(/Bangkok, Thailand/)
    expect(p).toMatch(/hint/i)
  })
  it('keeps the place to one tidy line of at most 120 characters, without quotes', () => {
    const p = dishPrompt('Bang"kok,\n  Thailand' + 'x'.repeat(200))
    const line = p.slice(DISH_PROMPT.length)
    expect(line).not.toMatch(/\n.*\n.*\n/)
    expect(line).not.toMatch(/Bang"kok/)
    expect(line).toMatch(/Bangkok, Thailand/)
    expect(line.length).toBeLessThan(220)
  })
})
