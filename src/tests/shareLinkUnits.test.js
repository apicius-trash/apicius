// Units on the public share-link page: visitors are not signed in, so they pick US or metric there.
import { describe, it, expect } from 'vitest'
import { unitPrefsFor, unitSystemFor, sharedIngredientLine } from '@/lib/shareLink'

describe('unitPrefsFor', () => {
  it('US means cups, ounces and Fahrenheit', () => {
    expect(unitPrefsFor('us')).toEqual({ volume_unit: 'us', mass_unit: 'us', temperature_unit: 'F' })
  })
  it('metric means millilitres, grams and Celsius', () => {
    expect(unitPrefsFor('metric')).toEqual({ volume_unit: 'metric', mass_unit: 'metric', temperature_unit: 'C' })
  })
  it('anything else is treated as US', () => {
    expect(unitPrefsFor('whatever')).toEqual(unitPrefsFor('us'))
  })
})

describe('unitSystemFor', () => {
  it('starts on US for a US or region-less English browser, metric elsewhere', () => {
    expect(unitSystemFor('en-US')).toBe('us')
    expect(unitSystemFor('en')).toBe('us')
    expect(unitSystemFor('en-GB')).toBe('metric')
    expect(unitSystemFor('nl-NL')).toBe('metric')
    expect(unitSystemFor('de')).toBe('metric')
  })
  it('falls back to US when the language is unknown', () => {
    expect(unitSystemFor(undefined)).toBe('us')
    expect(unitSystemFor('')).toBe('us')
  })
})

describe('sharedIngredientLine with unit choices', () => {
  const metric = unitPrefsFor('metric')
  const us = unitPrefsFor('us')
  it('converts amounts to the chosen system', () => {
    expect(sharedIngredientLine({ name: 'milk', quantity: 2, unit: 'cup', preparation: null }, metric)).toBe('480 mL milk')
    expect(sharedIngredientLine({ name: 'beef', quantity: 1, unit: 'lb', preparation: 'minced' }, metric)).toBe('454 g beef, minced')
    expect(sharedIngredientLine({ name: 'butter', quantity: 250, unit: 'g', preparation: null }, us)).toBe('8.8 oz butter')
  })
  it('leaves counts and amounts already in the chosen system alone', () => {
    expect(sharedIngredientLine({ name: 'garlic', quantity: 3, unit: 'clove', preparation: null }, metric)).toBe('3 clove garlic')
    expect(sharedIngredientLine({ name: 'oil', quantity: 2, unit: 'tbsp', preparation: null }, us)).toBe('2 tbsp oil')
  })
  it('still works with no choice made', () => {
    expect(sharedIngredientLine({ name: 'oil', quantity: 2, unit: 'tbsp', preparation: null })).toBe('2 tbsp oil')
  })
})
