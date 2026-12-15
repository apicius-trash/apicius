import { describe, it, expect } from 'vitest'
import { isFractionUnit, fractionText, measureParts } from '@/lib/fractions'

// US cups, teaspoons and tablespoons are shown as fractions, not decimals (Chris, 12 Dec 2026).
// Allowed fractions follow the measuring tools:
//   teaspoons: eighths and thirds  (⅛ ¼ ⅜ ½ ⅝ ¾ ⅞, ⅓ ⅔)
//   cups, tablespoons: quarters and thirds (¼ ½ ¾, ⅓ ⅔), plus ⅛ below ¼
// The amount is rounded to the nearest allowed fraction; a whole number and a fraction are
// written together (1½).

describe('isFractionUnit', () => {
  it('is true for cups, teaspoons and tablespoons however they are written', () => {
    for (const unit of ['cup', 'cups', 'Cup', 'tsp', 'teaspoon', 'Tbsp', 'tablespoons', 'T', 't']) {
      expect(isFractionUnit(unit), unit).toBe(true)
    }
  })

  it('is false for everything else', () => {
    for (const unit of ['g', 'kg', 'ml', 'mL', 'l', 'oz', 'lb', 'fl oz', 'pint', 'clove', '', null, undefined]) {
      expect(isFractionUnit(unit), String(unit)).toBe(false)
    }
  })
})

describe('fractionText: teaspoons', () => {
  it('writes eighths', () => {
    expect(fractionText(0.125, 'tsp')).toBe('⅛')
    expect(fractionText(0.25, 'tsp')).toBe('¼')
    expect(fractionText(0.375, 'tsp')).toBe('⅜')
    expect(fractionText(0.5, 'tsp')).toBe('½')
    expect(fractionText(0.625, 'tsp')).toBe('⅝')
    expect(fractionText(0.75, 'tsp')).toBe('¾')
    expect(fractionText(0.875, 'tsp')).toBe('⅞')
  })

  it('writes thirds', () => {
    expect(fractionText(0.33, 'tsp')).toBe('⅓')
    expect(fractionText(0.67, 'tsp')).toBe('⅔')
    expect(fractionText(2.333, 'tsp')).toBe('2⅓')
  })

  it('writes whole numbers without a fraction, and joins whole and fraction', () => {
    expect(fractionText(1, 'tsp')).toBe('1')
    expect(fractionText(2, 'tsp')).toBe('2')
    expect(fractionText(1.5, 'tsp')).toBe('1½')
    expect(fractionText(3.75, 'tsp')).toBe('3¾')
  })

  it('rounds to the nearest allowed fraction, carrying into the whole number', () => {
    expect(fractionText(0.4, 'tsp')).toBe('⅜')
    expect(fractionText(1.99, 'tsp')).toBe('2')
    expect(fractionText(0.97, 'tsp')).toBe('1')
    expect(fractionText(0.9, 'tsp')).toBe('⅞')
  })

  it('says a pinch below a sixteenth, never a decimal or zero', () => {
    expect(fractionText(0.05, 'tsp')).toBe('a pinch')
    expect(fractionText(0.0625, 'tsp')).toBe('⅛')
  })
})

describe('fractionText: cups and tablespoons', () => {
  it('writes quarters and thirds', () => {
    expect(fractionText(0.25, 'cup')).toBe('¼')
    expect(fractionText(0.5, 'cup')).toBe('½')
    expect(fractionText(0.75, 'cup')).toBe('¾')
    expect(fractionText(0.333, 'cup')).toBe('⅓')
    expect(fractionText(0.667, 'tbsp')).toBe('⅔')
    expect(fractionText(1.5, 'cups')).toBe('1½')
    expect(fractionText(2.667, 'cup')).toBe('2⅔')
  })

  it('uses an eighth only below a quarter', () => {
    expect(fractionText(0.125, 'cup')).toBe('⅛')
    expect(fractionText(0.15, 'tbsp')).toBe('⅛')
    expect(fractionText(1.1, 'cup')).toBe('1') // no 1⅛ cups: past a whole cup it is 1 or 1¼
    expect(fractionText(1.15, 'cup')).toBe('1¼')
  })

  it('rounds to the nearest of those', () => {
    expect(fractionText(0.4, 'cup')).toBe('⅓')
    expect(fractionText(0.6, 'cup')).toBe('⅔')
    expect(fractionText(1.4, 'cup')).toBe('1⅓')
    expect(fractionText(10.5, 'cup')).toBe('10½')
    expect(fractionText(1.99, 'cup')).toBe('2')
  })

  it('never shows zero for a small amount: the smallest is ⅛', () => {
    expect(fractionText(0.01, 'cup')).toBe('⅛')
    expect(fractionText(0.01, 'tbsp')).toBe('⅛')
  })
})

describe('fractionText: other units and bad values', () => {
  it('returns null for units that stay decimal', () => {
    expect(fractionText(1.5, 'g')).toBeNull()
    expect(fractionText(1.5, 'fl oz')).toBeNull()
    expect(fractionText(1.5, null)).toBeNull()
  })

  it('returns null for amounts that are not positive numbers', () => {
    for (const value of [0, -1, NaN, null, undefined, '1/2']) expect(fractionText(value, 'cup'), String(value)).toBeNull()
  })
})

describe('measureParts', () => {
  it('splits an amount and its unit, as a fraction for cups, teaspoons and tablespoons', () => {
    expect(measureParts(1.5, 'cup')).toEqual({ amount: '1½', unit: 'cup' })
    expect(measureParts(0.333, 'Tbsp')).toEqual({ amount: '⅓', unit: 'Tbsp' })
    expect(measureParts(2, 'tsp')).toEqual({ amount: '2', unit: 'tsp' })
  })

  it('drops the unit when the amount says a pinch', () => {
    expect(measureParts(0.03, 'tsp')).toEqual({ amount: 'a pinch', unit: '' })
  })

  it('keeps other units as the caller formatted them', () => {
    expect(measureParts(250, 'g', '250')).toEqual({ amount: '250', unit: 'g' })
    expect(measureParts(1.5, 'g')).toEqual({ amount: '1.5', unit: 'g' })
    expect(measureParts(2, null, '2')).toEqual({ amount: '2', unit: '' })
  })

  it('has no amount for a missing quantity', () => {
    expect(measureParts(null, 'cup')).toEqual({ amount: '', unit: 'cup' })
    expect(measureParts(undefined, null)).toEqual({ amount: '', unit: '' })
  })
})
