import { describe, it, expect } from 'vitest'
import {
  dishLabel, dishDetail, setDishArgs, clearDishArgs, ownDishError, dishErrorMessage, tasteAtlasLink, isChosen,
  photosNeedingDishes, isAiDish, keepDishArgs,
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
