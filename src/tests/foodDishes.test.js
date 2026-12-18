import { describe, it, expect } from 'vitest'
import {
  dishLabel, dishDetail, setDishArgs, clearDishArgs, ownDishError, dishErrorMessage, tasteAtlasLink, isChosen,
  photosNeedingDishes, isAiDish, keepDishArgs,
  MAX_PLATES, photoDishes, canAddDish, nextDishPosition,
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
