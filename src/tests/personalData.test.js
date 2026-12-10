// The comment check (docs/adr/0017 step d, decided 10 Dec 2026): a comment with an email address or a
// phone number is refused. A rule, not Gemini. Pure.
import { describe, it, expect } from 'vitest'
import { findPersonalData, personalDataMessage } from '@/lib/personalData'

describe('findPersonalData', () => {
  it('finds email addresses', () => {
    expect(findPersonalData('mail me at anna.jansen@example.com for the recipe')).toBe('email')
    expect(findPersonalData('x+y@sub.example.nl')).toBe('email')
  })

  it('finds phone numbers in common formats', () => {
    for (const text of [
      'call +31 6 12345678',
      'call 06-12345678',
      'call 06 1234 5678',
      'call (555) 123-4567',
      'call 020 123 4567',
      'call +1.555.123.4567',
      'call 0612345678',
    ]) expect(findPersonalData(text), text).toBe('phone')
  })

  it('leaves ordinary cooking talk alone', () => {
    for (const text of [
      'Bake at 180C for 25 minutes, serves 4-6',
      'I used 1250 g of flour and 300 ml of milk',
      'Made this in 2026 and it took 10-15 minutes',
      'Great with a squeeze of lemon @ the end',
      'Doubled it: 2 cups rice, 4 cups water, 1/2 tsp salt',
      '',
    ]) expect(findPersonalData(text), text).toBeNull()
  })

  it('ignores a value that is not text', () => {
    expect(findPersonalData(null)).toBeNull()
    expect(findPersonalData(undefined)).toBeNull()
    expect(findPersonalData(42)).toBeNull()
  })
})

describe('personalDataMessage', () => {
  it('says what was found and what to do', () => {
    expect(personalDataMessage('email')).toMatch(/email address/i)
    expect(personalDataMessage('phone')).toMatch(/phone number/i)
    expect(personalDataMessage('phone')).toMatch(/remove/i)
  })
})
