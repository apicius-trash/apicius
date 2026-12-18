// @vitest-environment node
// Food map, phase F3 (docs/adr/0012 point 6): Gemini suggests the dish in a food photo.
import { describe, it, expect } from 'vitest'
import {
  DISH_PROMPT, MAX_DISH_SUGGESTIONS, checkDishSuggestions, checkDishChoice, tasteAtlasLink, dishPrompt,
  MAX_PLATES, checkDishPlates, planDishes, dishPlan, platesFromSaved,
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

// Several plates in one photo (docs/adr/0034): one dish per plate, each with its own alternatives.
describe('MAX_PLATES and the prompt', () => {
  it('allows at most 6 plates', () => {
    expect(MAX_PLATES).toBe(6)
  })
  it('asks for every plate, most prominent first, as "plates"', () => {
    expect(DISH_PROMPT).toMatch(/"plates"/)
    expect(DISH_PROMPT).toMatch(/plate/i)
    expect(DISH_PROMPT).toMatch(/most prominent/i)
    expect(DISH_PROMPT).toMatch(/6/)
  })
})

describe('checkDishPlates', () => {
  const dish = (name, confidence, cuisine = 'Thai', country = 'Thailand') => ({ name, cuisine, country, confidence })
  const plate = (...dishes) => ({ dishes })

  it('keeps each plate\'s alternatives, the plates in the order Gemini gave them', () => {
    const reply = { plates: [
      plate(dish('Pad Thai', 0.8), dish('Pad See Ew', 0.1)),
      plate(dish('Satay', 0.2), dish('Chicken Skewers', 0.7)),
    ] }
    expect(checkDishPlates(reply)).toEqual([
      [dish('Pad Thai', 0.8), dish('Pad See Ew', 0.1)],
      [dish('Chicken Skewers', 0.7), dish('Satay', 0.2)],
    ])
  })

  it('keeps at most 3 alternatives per plate', () => {
    const reply = { plates: [plate(dish('A', 0.4), dish('B', 0.3), dish('C', 0.2), dish('D', 0.1))] }
    expect(checkDishPlates(reply)[0].map(d => d.name)).toEqual(['A', 'B', 'C'])
  })

  it('keeps at most 6 plates', () => {
    const reply = { plates: Array.from({ length: 8 }, (_, i) => plate(dish(`Dish ${i + 1}`, 0.5))) }
    const out = checkDishPlates(reply)
    expect(out).toHaveLength(6)
    expect(out[5][0].name).toBe('Dish 6')
  })

  it('drops a plate with no usable dish, without moving the others', () => {
    const reply = { plates: [plate(dish('Pad Thai', 0.8)), plate(), plate({ name: '   ' }), plate(dish('Satay', 0.5))] }
    expect(checkDishPlates(reply).map(p => p[0].name)).toEqual(['Pad Thai', 'Satay'])
  })

  it('cleans Gemini\'s words like a single dish', () => {
    const reply = { plates: [plate({ name: ' Pad  Thai ', cuisine: 'Thai', country: 'Thailand', confidence: 7 }, { name: 'x'.repeat(81) })] }
    expect(checkDishPlates(reply)).toEqual([[{ name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand', confidence: 1 }]])
  })

  it('reads the old reply (dishes at the top) as a single plate', () => {
    const reply = { dishes: [dish('Pad Thai', 0.8), dish('Pad See Ew', 0.1)] }
    expect(checkDishPlates(reply)).toEqual([[dish('Pad Thai', 0.8), dish('Pad See Ew', 0.1)]])
  })

  it('gives no plates for no food or a broken reply', () => {
    expect(checkDishPlates({ not_food: true, plates: [plate(dish('Pad Thai', 0.8))] })).toEqual([])
    expect(checkDishPlates({ plates: 'nope' })).toEqual([])
    expect(checkDishPlates({})).toEqual([])
    expect(checkDishPlates(null)).toEqual([])
    expect(checkDishPlates('text')).toEqual([])
  })
})

describe('planDishes (what a photo\'s dishes become when suggestions run)', () => {
  const alt = (name, confidence = 0.8) => ({ name, cuisine: 'Thai', country: 'Thailand', confidence })
  const have = (position, name, from) => ({ position, name, cuisine: null, country: null, from })
  const names = (list) => list.map(d => `${d.position}:${d.name}:${d.from}`)

  it('tags every plate with its top alternative as an AI estimate, plate 1 first', () => {
    const plates = [[alt('Pad Thai'), alt('Pad See Ew', 0.1)], [alt('Satay')], [alt('Spring Rolls')]]
    expect(names(planDishes([], plates))).toEqual(['1:Pad Thai:ai', '2:Satay:ai', '3:Spring Rolls:ai'])
  })

  it('carries the cuisine and country of the top alternative', () => {
    expect(planDishes([], [[alt('Pad Thai')]])).toEqual([
      { position: 1, name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand', from: 'ai' },
    ])
  })

  it('replaces the old AI estimates', () => {
    const current = [have(1, 'Old guess', 'ai'), have(2, 'Another old guess', 'ai')]
    expect(names(planDishes(current, [[alt('Pad Thai')]]))).toEqual(['1:Pad Thai:ai'])
  })

  it('keeps the owner\'s own and kept dishes, in their order, before the AI ones', () => {
    const current = [have(1, 'Old guess', 'ai'), have(2, 'My Curry', 'own'), have(3, 'Satay', 'suggestion')]
    const plates = [[alt('Pad Thai')], [alt('Spring Rolls')]]
    expect(names(planDishes(current, plates))).toEqual(['1:My Curry:own', '2:Satay:suggestion', '3:Pad Thai:ai', '4:Spring Rolls:ai'])
  })

  it('does not add an AI plate the owner already has, whatever the capitals', () => {
    const current = [have(1, 'pad thai', 'own')]
    const plates = [[alt('Pad Thai')], [alt('Satay')]]
    expect(names(planDishes(current, plates))).toEqual(['1:pad thai:own', '2:Satay:ai'])
  })

  it('lists a dish once even when two plates look the same', () => {
    expect(names(planDishes([], [[alt('Pad Thai')], [alt('Pad Thai')], [alt('Satay')]]))).toEqual(['1:Pad Thai:ai', '2:Satay:ai'])
  })

  it('never goes past 6 dishes, the owner\'s first', () => {
    const current = [have(1, 'Mine 1', 'own'), have(2, 'Mine 2', 'own')]
    const plates = Array.from({ length: 6 }, (_, i) => [alt(`Plate ${i + 1}`)])
    const out = planDishes(current, plates)
    expect(out).toHaveLength(6)
    expect(names(out).slice(0, 3)).toEqual(['1:Mine 1:own', '2:Mine 2:own', '3:Plate 1:ai'])
  })

  it('leaves only the owner\'s dishes when the photo shows no food', () => {
    const current = [have(1, 'Old guess', 'ai'), have(2, 'My Curry', 'own')]
    expect(names(planDishes(current, []))).toEqual(['1:My Curry:own'])
  })

  it('counts positions from 1 with no gaps', () => {
    const current = [have(2, 'Kept', 'suggestion'), have(5, 'Mine', 'own')]
    expect(planDishes(current, [[alt('Satay')]]).map(d => d.position)).toEqual([1, 2, 3])
  })
})

// What suggest-dish saves for a photo: the dishes and the alternatives, lined up by position (docs/adr/0034).
describe('dishPlan', () => {
  const alt = (name, confidence = 0.8) => ({ name, cuisine: 'Thai', country: 'Thailand', confidence })
  const have = (position, name, from) => ({ position, name, cuisine: null, country: null, from })
  const pad = [alt('Pad Thai'), alt('Pad See Ew', 0.1)]
  const satay = [alt('Satay'), alt('Chicken Skewers', 0.3)]
  const rolls = [alt('Spring Rolls')]

  it('lines up each plate\'s alternatives with its position', () => {
    const plan = dishPlan([], [pad, satay, rolls])
    expect(plan.dishes.map(d => d.name)).toEqual(['Pad Thai', 'Satay', 'Spring Rolls'])
    expect(plan.suggestions).toEqual(pad)
    expect(plan.extraSuggestions).toEqual([satay, rolls])
  })

  it('gives the owner\'s own dishes no alternatives and keeps the rest lined up', () => {
    const current = [have(1, 'My Curry', 'own'), have(2, 'Old guess', 'ai')]
    const plan = dishPlan(current, [pad, satay])
    expect(plan.dishes.map(d => `${d.position}:${d.name}:${d.from}`)).toEqual(['1:My Curry:own', '2:Pad Thai:ai', '3:Satay:ai'])
    expect(plan.suggestions).toEqual([])
    expect(plan.extraSuggestions).toEqual([pad, satay])
  })

  it('gives the owner\'s dish the alternatives of the plate that lists it, and adds no second dish for that plate', () => {
    const plan = dishPlan([have(1, 'pad thai', 'own')], [pad, satay])
    expect(plan.dishes.map(d => d.name)).toEqual(['pad thai', 'Satay'])
    expect(plan.suggestions).toEqual(pad)
    expect(plan.extraSuggestions).toEqual([satay])
  })

  it('asking again about a one-plate photo whose dish the owner chose offers new alternatives, not a second dish', () => {
    const plan = dishPlan([have(1, 'Pad See Ew', 'suggestion')], [pad])
    expect(plan.dishes.map(d => `${d.position}:${d.name}:${d.from}`)).toEqual(['1:Pad See Ew:suggestion'])
    expect(plan.suggestions).toEqual(pad)
    expect(plan.extraSuggestions).toEqual([])
  })

  it('does the same when the owner typed a dish that Gemini did not list', () => {
    const plan = dishPlan([have(1, 'My Grandmother\'s Noodles', 'own')], [pad])
    expect(plan.dishes.map(d => d.name)).toEqual(['My Grandmother\'s Noodles'])
    expect(plan.suggestions).toEqual(pad)
  })

  it('still replaces an AI estimate on a one-plate photo', () => {
    const plan = dishPlan([have(1, 'Old guess', 'ai')], [pad])
    expect(plan.dishes.map(d => `${d.name}:${d.from}`)).toEqual(['Pad Thai:ai'])
    expect(plan.suggestions).toEqual(pad)
  })

  it('has one list of alternatives for each dish after the first, never more than 5', () => {
    const plates = Array.from({ length: 6 }, (_, i) => [alt(`Plate ${i + 1}`)])
    const plan = dishPlan([], plates)
    expect(plan.dishes).toHaveLength(6)
    expect(plan.extraSuggestions).toHaveLength(5)
  })

  it('is empty for no plates and no dishes', () => {
    expect(dishPlan([], [])).toEqual({ dishes: [], suggestions: [], extraSuggestions: [] })
  })

  it('keeps only the owner\'s dishes, without alternatives, when no plates are found', () => {
    const plan = dishPlan([have(1, 'My Curry', 'own'), have(2, 'Old guess', 'ai')], [])
    expect(plan.dishes.map(d => d.name)).toEqual(['My Curry'])
    expect(plan.suggestions).toEqual([])
    expect(plan.extraSuggestions).toEqual([])
  })
})

describe('platesFromSaved', () => {
  const alt = (name) => ({ name, cuisine: null, country: null, confidence: 0.5 })

  it('turns saved suggestions back into plates, plate 1 first', () => {
    const row = { suggestions: [alt('Pad Thai')], extra_suggestions: [[alt('Satay')], [alt('Spring Rolls')]] }
    expect(platesFromSaved(row)).toEqual([[alt('Pad Thai')], [alt('Satay')], [alt('Spring Rolls')]])
  })

  it('skips plates with no alternatives', () => {
    const row = { suggestions: [], extra_suggestions: [[alt('Satay')], []] }
    expect(platesFromSaved(row)).toEqual([[alt('Satay')]])
  })

  it('copes with rows from before extra plates, and with nothing', () => {
    expect(platesFromSaved({ suggestions: [alt('Pad Thai')] })).toEqual([[alt('Pad Thai')]])
    expect(platesFromSaved(null)).toEqual([])
    expect(platesFromSaved({})).toEqual([])
  })
})
