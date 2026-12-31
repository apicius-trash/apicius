// Colour for the protein label on recipe cards and in the list view. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { PROTEINS, proteinColor } from '@/lib/proteinColor'

// WCAG contrast of white text on a hex background.
function contrastWithWhite(hex) {
  const channel = (i) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
  return 1.05 / (luminance + 0.05)
}

describe('proteinColor', () => {
  it('knows the seven proteins', () => {
    expect(PROTEINS).toEqual(['Chicken', 'Beef', 'Pork', 'Turkey', 'Seafood', 'Vegetarian', 'Other'])
  })
  it('gives each protein its own colour', () => {
    const backgrounds = PROTEINS.map((p) => proteinColor(p).bg)
    expect(new Set(backgrounds).size).toBe(PROTEINS.length)
  })
  it('ignores capitals and spaces around the name', () => {
    expect(proteinColor('  BEEF ')).toEqual(proteinColor('Beef'))
    expect(proteinColor('seafood')).toEqual(proteinColor('Seafood'))
  })
  it('uses the Other colour for anything unknown or missing', () => {
    expect(proteinColor('Tofu')).toEqual(proteinColor('Other'))
    expect(proteinColor('')).toEqual(proteinColor('Other'))
    expect(proteinColor(null)).toEqual(proteinColor('Other'))
    expect(proteinColor(undefined)).toEqual(proteinColor('Other'))
  })
  it('keeps white text readable on every colour (contrast of at least 4.5)', () => {
    for (const p of PROTEINS) {
      const { bg, fg } = proteinColor(p)
      expect(fg).toBe('#FFFFFF')
      expect(contrastWithWhite(bg)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
