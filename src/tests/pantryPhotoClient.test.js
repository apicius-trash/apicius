import { describe, it, expect } from 'vitest'
import { mergeChips, pantryErrorMessage, pantrySummary, MAX_PICK } from '@/lib/pantryPhoto'

describe('mergeChips (pantry photo, 29 Dec)', () => {
  it('adds the detected names after the chips already there', () => {
    expect(mergeChips(['chicken'], ['pasta', 'olive oil'])).toEqual({ chips: ['chicken', 'pasta', 'olive oil'], added: ['pasta', 'olive oil'] })
  })
  it('skips names already there, ignoring case and spaces, and repeats within the list', () => {
    const out = mergeChips(['Chicken', 'rice'], [' chicken ', 'Rice', 'lentils', 'lentils'])
    expect(out.chips).toEqual(['Chicken', 'rice', 'lentils'])
    expect(out.added).toEqual(['lentils'])
  })
  it('ignores blanks and anything that is not text', () => {
    expect(mergeChips([], ['', '  ', null, 7, 'beans'])).toEqual({ chips: ['beans'], added: ['beans'] })
  })
  it('copes with nothing at all', () => {
    expect(mergeChips(undefined, undefined)).toEqual({ chips: [], added: [] })
  })
})

describe('pantrySummary', () => {
  it('says what was added and what was already there', () => {
    expect(pantrySummary({ found: 8, added: 8 })).toBe('Added 8 ingredients from your photos. Remove any that are wrong.')
    expect(pantrySummary({ found: 1, added: 1 })).toBe('Added 1 ingredient from your photos. Remove any that are wrong.')
    expect(pantrySummary({ found: 8, added: 5 })).toBe('Added 5 ingredients from your photos (3 already there). Remove any that are wrong.')
  })
  it('says when nothing new was found', () => {
    expect(pantrySummary({ found: 4, added: 0 })).toBe('Everything in those photos is already in your list.')
    expect(pantrySummary({ found: 0, added: 0 })).toBe('No food found in those photos. Try a clearer photo of one shelf.')
  })
})

describe('pantryErrorMessage', () => {
  it('has a plain message for each answer of the function and for a photo that cannot be opened', () => {
    expect(pantryErrorMessage('daily_limit')).toBe('You have used the pantry photo many times today. Try again tomorrow.')
    expect(pantryErrorMessage('unreadable')).toBe("Couldn't read those photos. Try different ones.")
    expect(pantryErrorMessage('bad_request')).toBe("Couldn't read those photos. Choose up to 5 photos and try again.")
    expect(pantryErrorMessage('unsupported')).toBe("That photo format can't be opened here. Try a JPEG or PNG.")
  })
  it('falls back to a general message', () => {
    expect(pantryErrorMessage('no_answer')).toBe('Something went wrong. Try again.')
    expect(pantryErrorMessage('')).toBe('Something went wrong. Try again.')
    expect(pantryErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

describe('MAX_PICK', () => {
  it('is 5 photos', () => {
    expect(MAX_PICK).toBe(5)
  })
})
