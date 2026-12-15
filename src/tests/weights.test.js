import { describe, it, expect } from 'vitest'
import { roundWeightGrams, formatWeight, ingredientWeight } from '@/lib/weights'

describe('roundWeightGrams', () => {
  it('rounds to whole grams under 20 g', () => {
    expect(roundWeightGrams(4.4)).toBe(4)
    expect(roundWeightGrams(18.6)).toBe(19)
  })

  it('rounds to the nearest 5 g from 20 g up to 500 g', () => {
    expect(roundWeightGrams(22)).toBe(20)
    expect(roundWeightGrams(118.4)).toBe(120)
    expect(roundWeightGrams(123)).toBe(125)
    expect(roundWeightGrams(497)).toBe(495)
  })

  it('rounds to the nearest 10 g above 500 g', () => {
    expect(roundWeightGrams(503)).toBe(500)
    expect(roundWeightGrams(1234)).toBe(1230)
  })

  it('never returns less than 1 g for a positive weight', () => {
    expect(roundWeightGrams(0.2)).toBe(1)
  })

  it('returns null for missing, zero, negative or non-numeric weights', () => {
    expect(roundWeightGrams(null)).toBeNull()
    expect(roundWeightGrams(undefined)).toBeNull()
    expect(roundWeightGrams(0)).toBeNull()
    expect(roundWeightGrams(-5)).toBeNull()
    expect(roundWeightGrams('120')).toBeNull()
    expect(roundWeightGrams(NaN)).toBeNull()
  })
})

describe('formatWeight (metric)', () => {
  it('shows grams below 1,000 g', () => {
    expect(formatWeight(118.4, 'metric')).toBe('120 g')
    expect(formatWeight(7, 'metric')).toBe('7 g')
  })

  it('shows kilograms from 1,000 g, without trailing zeros', () => {
    expect(formatWeight(1000, 'metric')).toBe('1 kg')
    expect(formatWeight(1234, 'metric')).toBe('1.23 kg')
    expect(formatWeight(1500, 'metric')).toBe('1.5 kg')
  })

  it('uses metric when no preference is given', () => {
    expect(formatWeight(250)).toBe('250 g')
  })

  it('returns null when there is no usable weight', () => {
    expect(formatWeight(null, 'metric')).toBeNull()
    expect(formatWeight(0, 'us')).toBeNull()
  })
})

describe('formatWeight (US)', () => {
  it('shows ounces in quarters under 2 oz and halves up to a pound', () => {
    expect(formatWeight(28, 'us')).toBe('1 oz')
    expect(formatWeight(45, 'us')).toBe('1½ oz')
    expect(formatWeight(120, 'us')).toBe('4 oz')
    expect(formatWeight(140, 'us')).toBe('5 oz')
    expect(formatWeight(250, 'us')).toBe('9 oz')
  })

  it('never shows less than ¼ oz', () => {
    expect(formatWeight(2, 'us')).toBe('¼ oz')
  })

  it('shows pounds in quarters from 16 oz', () => {
    expect(formatWeight(454, 'us')).toBe('1 lb')
    expect(formatWeight(570, 'us')).toBe('1¼ lb')
    expect(formatWeight(2270, 'us')).toBe('5 lb')
  })
})

describe('ingredientWeight', () => {
  const prefs = { mass_unit: 'metric' }

  it('is an estimate shown with a ~ for a volume or count line', () => {
    expect(ingredientWeight({ quantity: 1, unit: 'cup', weight_g: 118.4 }, prefs)).toEqual({ text: '~120 g', estimated: true })
    expect(ingredientWeight({ quantity: 2, unit: null, weight_g: 300 }, prefs)).toEqual({ text: '~300 g', estimated: true })
  })

  it('uses ounces and pounds for a US viewer', () => {
    expect(ingredientWeight({ quantity: 1, unit: 'cup', weight_g: 120 }, { mass_unit: 'us' })).toEqual({ text: '~4 oz', estimated: true })
  })

  it('returns null for a line already given by weight (the line itself is the weight)', () => {
    expect(ingredientWeight({ quantity: 200, unit: 'g', weight_g: 200 }, prefs)).toBeNull()
    expect(ingredientWeight({ quantity: 8, unit: 'oz', weight_g: 227 }, prefs)).toBeNull()
  })

  it('returns null when the weight is missing, invalid or the line has no amount', () => {
    expect(ingredientWeight({ quantity: 1, unit: 'cup', weight_g: null }, prefs)).toBeNull()
    expect(ingredientWeight({ quantity: 1, unit: 'cup' }, prefs)).toBeNull()
    expect(ingredientWeight({ quantity: 1, unit: 'cup', weight_g: 0 }, prefs)).toBeNull()
    expect(ingredientWeight({ quantity: null, unit: null, weight_g: 5 }, prefs)).toBeNull()
  })

  it('works with no preferences', () => {
    expect(ingredientWeight({ quantity: 1, unit: 'cup', weight_g: 120 })).toEqual({ text: '~120 g', estimated: true })
  })
})
