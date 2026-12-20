import { describe, it, expect } from 'vitest'
import { TERMS_VERSION, needsTerms } from '../lib/terms'

describe('TERMS_VERSION', () => {
  it('is the date the terms last changed (YYYY-MM-DD)', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('is at least the day the video line was added to the terms (ADR 0036), so everyone accepts them again', () => {
    expect(TERMS_VERSION >= '2026-12-20').toBe(true)
  })
})

describe('needsTerms', () => {
  it('asks someone who never accepted', () => {
    expect(needsTerms(null)).toBe(true)
    expect(needsTerms(undefined)).toBe(true)
    expect(needsTerms('')).toBe(true)
  })
  it('does not ask again for the current terms', () => {
    expect(needsTerms(TERMS_VERSION)).toBe(false)
  })
  it('asks again when the terms changed since', () => {
    expect(needsTerms('2026-01-01', '2026-12-03')).toBe(true)
  })
  it('does not ask while the answer is still loading', () => {
    expect(needsTerms('loading')).toBe(false)
  })
})
