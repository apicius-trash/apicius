import { describe, it, expect } from 'vitest'
import {
  dishLabel, dishDetail, setDishArgs, clearDishArgs, ownDishError, dishErrorMessage, tasteAtlasLink, isChosen,
  photosNeedingDishes, isAiDish, keepDishArgs,
  MAX_PLATES, photoDishes, canAddDish, nextDishPosition,
  dishesTitle, plateArgs, removePlateArgs, plateSuggestions, keepPlateArgs,
} from '../lib/foodDishes'
import { tasteAtlasLink as serverLink } from '../../supabase/functions/_shared/dishes.ts'

const id = '11111111-1111-1111-1111-111111111111'

describe('dishLabel / dishDetail', () => {
  it('is null for a photo without a dish', () => {
    expect(dishLabel({ dish_name: null })).toBeNull()
    expect(dishLabel({})).toBeNull()
    expect(dishLabel(null)).toBeNull()
  })
  it('gives the chosen name', () => {
    expect(dishLabel({ dish_name: 'Pad Thai', dish_cuisine: 'Thai', dish_country: 'Thailand' })).toBe('Pad Thai')
  })
  it('joins cuisine and country, leaving out what is missing or repeated', () => {
    expect(dishDetail({ cuisine: 'Thai', country: 'Thailand' })).toBe('Thai · Thailand')
    expect(dishDetail({ cuisine: 'Thai', country: null })).toBe('Thai')
    expect(dishDetail({ cuisine: null, country: 'Japan' })).toBe('Japan')
    expect(dishDetail({ cuisine: 'Dutch', country: 'dutch' })).toBe('Dutch')
    expect(dishDetail({})).toBe('')
  })
  it('reads the photo columns too', () => {
    expect(dishDetail({ dish_cuisine: 'Thai', dish_country: 'Thailand' })).toBe('Thai · Thailand')
  })
})

describe('setDishArgs / clearDishArgs', () => {
  it('picks a suggestion', () => {
    expect(setDishArgs(id, { name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand', confidence: 0.9 }, 'suggestion'))
      .toEqual({ p_photo: id, p_name: 'Pad Thai', p_cuisine: 'Thai', p_country: 'Thailand', p_from: 'suggestion' })
  })
  it('types an own dish, trimmed, with no cuisine or country', () => {
    expect(setDishArgs(id, { name: '  Oma\'s   stamppot ' }, 'own'))
      .toEqual({ p_photo: id, p_name: "Oma's stamppot", p_cuisine: null, p_country: null, p_from: 'own' })
  })
  it('clears', () => {
    expect(clearDishArgs(id)).toEqual({ p_photo: id, p_name: '', p_cuisine: null, p_country: null, p_from: null })
  })
})

describe('ownDishError', () => {
  it('needs a name', () => {
    expect(ownDishError('')).toMatch(/name/i)
    expect(ownDishError('   ')).toMatch(/name/i)
  })
  it('allows up to 80 characters', () => {
    expect(ownDishError('x'.repeat(80))).toBeNull()
    expect(ownDishError('x'.repeat(81))).toMatch(/80/)
  })
})

describe('isChosen', () => {
  it('matches the chosen dish by name, ignoring case and spaces', () => {
    expect(isChosen({ dish_name: 'Pad Thai' }, { name: 'pad  thai' })).toBe(true)
    expect(isChosen({ dish_name: 'Pad Thai' }, { name: 'Pad See Ew' })).toBe(false)
    expect(isChosen({ dish_name: null }, { name: 'Pad Thai' })).toBe(false)
  })
})

describe('dishErrorMessage', () => {
  it('explains the daily limit', () => {
    expect(dishErrorMessage('daily_limit')).toMatch(/tomorrow/i)
  })
  it('explains a missing photo', () => {
    expect(dishErrorMessage('not_found')).toMatch(/no longer/i)
  })
  it('falls back to try again', () => {
    expect(dishErrorMessage('something_else')).toMatch(/try again/i)
    expect(dishErrorMessage(undefined)).toMatch(/try again/i)
  })
  it('explains a dish that is too long', () => {
    expect(dishErrorMessage('invalid_dish')).toMatch(/80/)
  })
})

describe('tasteAtlasLink', () => {
  it('is the same link the server builds', () => {
    for (const n of ['Pad Thai', 'Crème brûlée', 'Mac & cheese']) expect(tasteAtlasLink(n)).toBe(serverLink(n))
  })
})

describe('photosNeedingDishes', () => {
  const photos = [
    { id: 'a', dish_name: null },
    { id: 'b', dish_name: 'Pad Thai' },
    { id: 'c', dish_name: null },
    { id: 'd' },
  ]
  it('is the photos with no dish and no saved suggestions, in order', () => {
    expect(photosNeedingDishes(photos, new Set(['c']))).toEqual(['a', 'd'])
  })
  it('takes an array of ids too', () => {
    expect(photosNeedingDishes(photos, ['a', 'c', 'd'])).toEqual([])
  })
  it('handles nothing', () => {
    expect(photosNeedingDishes([], new Set())).toEqual([])
    expect(photosNeedingDishes(undefined, undefined)).toEqual([])
  })
})

describe('AI estimates (F3 auto-tag)', () => {
  it('knows an AI-estimated dish', () => {
    expect(isAiDish({ dish_name: 'Pad Thai', dish_from: 'ai' })).toBe(true)
    expect(isAiDish({ dish_name: 'Pad Thai', dish_from: 'suggestion' })).toBe(false)
    expect(isAiDish({ dish_name: 'Pad Thai', dish_from: 'own' })).toBe(false)
    expect(isAiDish({ dish_name: null, dish_from: null })).toBe(false)
    expect(isAiDish(null)).toBe(false)
  })
  it('keeps an AI estimate as the owner’s pick', () => {
    expect(keepDishArgs({ id, dish_name: 'Pad Thai', dish_cuisine: 'Thai', dish_country: 'Thailand', dish_from: 'ai' }))
      .toEqual({ p_photo: id, p_name: 'Pad Thai', p_cuisine: 'Thai', p_country: 'Thailand', p_from: 'suggestion' })
  })
})

// Several plates in one photo (docs/adr/0034): plate 1 is on the photo, plates 2 to 6 in extra_dishes.
describe('photoDishes', () => {
  const extra = (position, name, from = 'ai', cuisine = null, country = null) =>
    ({ position, dish_name: name, dish_cuisine: cuisine, dish_country: country, dish_from: from })
  const one = { id, dish_name: 'Pad Thai', dish_cuisine: 'Thai', dish_country: 'Thailand', dish_from: 'ai' }

  it('is the photo\'s own dish as plate 1', () => {
    expect(photoDishes(one)).toEqual([{ position: 1, name: 'Pad Thai', cuisine: 'Thai', country: 'Thailand', from: 'ai' }])
  })

  it('adds the extra plates after it, in position order', () => {
    const photo = { ...one, extra_dishes: [extra(3, 'Spring Rolls'), extra(2, 'Satay', 'own', 'Thai', 'Thailand')] }
    expect(photoDishes(photo).map(d => `${d.position}:${d.name}:${d.from}`)).toEqual(['1:Pad Thai:ai', '2:Satay:own', '3:Spring Rolls:ai'])
    expect(photoDishes(photo)[1]).toEqual({ position: 2, name: 'Satay', cuisine: 'Thai', country: 'Thailand', from: 'own' })
  })

  it('is empty for a photo with no dish', () => {
    expect(photoDishes({ id })).toEqual([])
    expect(photoDishes({ id, dish_name: null, extra_dishes: [] })).toEqual([])
    expect(photoDishes(null)).toEqual([])
  })

  it('skips blank names and tidies spaces', () => {
    const photo = { id, dish_name: '  Pad   Thai ', dish_from: 'own', extra_dishes: [extra(2, '   '), extra(3, null)] }
    expect(photoDishes(photo).map(d => d.name)).toEqual(['Pad Thai'])
  })

  it('shows extra plates even when plate 1 has no dish', () => {
    expect(photoDishes({ id, extra_dishes: [extra(2, 'Satay')] }).map(d => d.name)).toEqual(['Satay'])
  })
})

describe('canAddDish / nextDishPosition', () => {
  const photoWith = (n) => ({
    id, dish_name: 'Plate 1', dish_from: 'own',
    extra_dishes: Array.from({ length: n - 1 }, (_, i) => ({ position: i + 2, dish_name: `Plate ${i + 2}`, dish_from: 'ai' })),
  })

  it('allows 6 plates in all', () => {
    expect(MAX_PLATES).toBe(6)
  })

  it('offers the next free position while there is room', () => {
    expect(canAddDish({ id })).toBe(true)
    expect(nextDishPosition({ id })).toBe(1)
    expect(nextDishPosition(photoWith(1))).toBe(2)
    expect(nextDishPosition(photoWith(5))).toBe(6)
    expect(canAddDish(photoWith(5))).toBe(true)
  })

  it('refuses a seventh plate', () => {
    expect(canAddDish(photoWith(6))).toBe(false)
    expect(nextDishPosition(photoWith(6))).toBeNull()
  })

  it('fills a gap before the end', () => {
    const photo = { id, dish_name: 'Plate 1', dish_from: 'own', extra_dishes: [{ position: 3, dish_name: 'Plate 3', dish_from: 'ai' }] }
    expect(nextDishPosition(photo)).toBe(2)
  })
})

// Showing and changing several plates (docs/adr/0034).
describe('dishesTitle', () => {
  const extra = (position, name) => ({ position, dish_name: name, dish_from: 'ai' })
  const photo = (...extras) => ({ id, dish_name: 'Pad Thai', dish_from: 'ai', extra_dishes: extras })

  it('is the one dish\'s name', () => {
    expect(dishesTitle(photo())).toBe('Pad Thai')
  })
  it('joins two dishes with a plus', () => {
    expect(dishesTitle(photo(extra(2, 'Satay')))).toBe('Pad Thai + Satay')
  })
  it('says how many more when there are three or more', () => {
    expect(dishesTitle(photo(extra(2, 'Satay'), extra(3, 'Spring Rolls')))).toBe('Pad Thai + 2 more')
    expect(dishesTitle(photo(extra(2, 'A'), extra(3, 'B'), extra(4, 'C'), extra(5, 'D'), extra(6, 'E')))).toBe('Pad Thai + 5 more')
  })
  it('is an empty string for a photo with no dish', () => {
    expect(dishesTitle({ id })).toBe('')
    expect(dishesTitle(null)).toBe('')
  })
  it('uses the extra plates when plate 1 is empty', () => {
    expect(dishesTitle({ id, extra_dishes: [extra(2, 'Satay')] })).toBe('Satay')
  })
})

describe('plateArgs / removePlateArgs', () => {
  it('sets a picked suggestion with its cuisine and country at a position', () => {
    expect(plateArgs(id, 3, { name: ' Satay ', cuisine: 'Thai', country: 'Thailand' }, 'suggestion')).toEqual({
      p_photo: id, p_position: 3, p_name: 'Satay', p_cuisine: 'Thai', p_country: 'Thailand', p_from: 'suggestion',
    })
  })
  it('sets a typed dish with no cuisine or country', () => {
    expect(plateArgs(id, 2, { name: 'My Curry', cuisine: 'Indian', country: 'India' }, 'own')).toEqual({
      p_photo: id, p_position: 2, p_name: 'My Curry', p_cuisine: null, p_country: null, p_from: 'own',
    })
  })
  it('removes a plate by position', () => {
    expect(removePlateArgs(id, 2)).toEqual({ p_photo: id, p_position: 2 })
  })
  it('has a message for a plate that is not where the app thought', () => {
    expect(dishErrorMessage('invalid_position')).toMatch(/reload|refresh|try again/i)
  })
})

// Editing one plate at a time (docs/adr/0034).
describe('plateSuggestions', () => {
  const alt = (name) => ({ name, cuisine: null, country: null, confidence: 0.5 })
  const row = { suggestions: [alt('Pad Thai')], extra_suggestions: [[alt('Satay')], [], [alt('Mango Rice')]] }

  it('is plate 1\'s alternatives for position 1', () => {
    expect(plateSuggestions(row, 1)).toEqual([alt('Pad Thai')])
  })
  it('is entry i of the extra alternatives for position i + 2', () => {
    expect(plateSuggestions(row, 2)).toEqual([alt('Satay')])
    expect(plateSuggestions(row, 3)).toEqual([])
    expect(plateSuggestions(row, 4)).toEqual([alt('Mango Rice')])
  })
  it('is empty for a position with no entry', () => {
    expect(plateSuggestions(row, 5)).toEqual([])
    expect(plateSuggestions(row, 6)).toEqual([])
  })
  it('copes with older rows, no row and nonsense', () => {
    expect(plateSuggestions({ suggestions: [alt('Pad Thai')] }, 2)).toEqual([])
    expect(plateSuggestions(null, 1)).toEqual([])
    expect(plateSuggestions(undefined, 3)).toEqual([])
    expect(plateSuggestions({ suggestions: 'x', extra_suggestions: 'y' }, 1)).toEqual([])
    expect(plateSuggestions(row, 0)).toEqual([])
    expect(plateSuggestions(row, 7)).toEqual([])
  })
})

describe('keepPlateArgs', () => {
  it('keeps a plate\'s AI estimate as the owner\'s own pick, at its position', () => {
    const dish = { position: 3, name: 'Satay', cuisine: 'Thai', country: 'Thailand', from: 'ai' }
    expect(keepPlateArgs(id, dish)).toEqual({
      p_photo: id, p_position: 3, p_name: 'Satay', p_cuisine: 'Thai', p_country: 'Thailand', p_from: 'suggestion',
    })
  })
})
