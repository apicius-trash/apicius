// Share links (docs/adr/0020): wording and formatting for the public page and the Link part of the Share panel.
import { describe, it, expect } from 'vitest'
import {
  shareLinkAddress, linkExpiryText, sharedIngredientLine, sharedTimes, shareLinkErrorMessage, joinFailureMessage, joinWording,
} from '@/lib/shareLink'

const token = 'c'.repeat(64)
const DAY = 86_400_000
const now = new Date('2026-12-12T10:00:00Z')

describe('shareLinkAddress', () => {
  it('is the app address plus /r/ and the token', () => {
    expect(shareLinkAddress('https://apicius.example', token)).toBe(`https://apicius.example/r/${token}`)
    expect(shareLinkAddress('https://apicius.example/', token)).toBe(`https://apicius.example/r/${token}`)
  })
})

describe('linkExpiryText', () => {
  const at = (days, extra = 0) => new Date(now.getTime() + days * DAY + extra).toISOString()
  it('counts whole days, rounding up', () => {
    expect(linkExpiryText(at(30), now)).toBe('Works for 30 more days')
    expect(linkExpiryText(at(2, 1000), now)).toBe('Works for 3 more days')
  })
  it('says "1 more day" in the singular and "less than a day" at the end', () => {
    expect(linkExpiryText(at(1), now)).toBe('Works for 1 more day')
    expect(linkExpiryText(at(0, 3600_000), now)).toBe('Works for less than a day more')
  })
  it('says the link has ended once the time has passed', () => {
    expect(linkExpiryText(at(0), now)).toBe('This link has ended')
    expect(linkExpiryText(at(-3), now)).toBe('This link has ended')
    expect(linkExpiryText('nonsense', now)).toBe('This link has ended')
  })
})

describe('sharedIngredientLine', () => {
  it('writes amount, unit, name and preparation', () => {
    expect(sharedIngredientLine({ name: 'olive oil', quantity: 2, unit: 'tbsp', preparation: null })).toBe('2 tbsp olive oil')
    expect(sharedIngredientLine({ name: 'onion', quantity: 1, unit: null, preparation: 'finely diced' })).toBe('1 onion, finely diced')
  })
  it('puts ~ in front of an amount that was only guessed from a video (ADR 0036)', () => {
    expect(sharedIngredientLine({ name: 'olive oil', quantity: 2, unit: 'tbsp', preparation: null, amount_estimated: true })).toBe('~2 tbsp olive oil')
    expect(sharedIngredientLine({ name: 'olive oil', quantity: 2, unit: 'tbsp', preparation: null, amount_estimated: false })).toBe('2 tbsp olive oil')
    expect(sharedIngredientLine({ name: 'salt', quantity: null, unit: null, preparation: null, amount_estimated: true })).toBe('salt')
  })
  it('rounds the amount the way the recipe page does', () => {
    expect(sharedIngredientLine({ name: 'flour', quantity: 2.345, unit: 'cup', preparation: null })).toBe('2⅓ cup flour')
    expect(sharedIngredientLine({ name: 'milk', quantity: 249.6, unit: 'ml', preparation: null })).toBe('250 ml milk')
  })
  it('shows cups, teaspoons and tablespoons as fractions', () => {
    expect(sharedIngredientLine({ name: 'sugar', quantity: 0.5, unit: 'cup', preparation: null })).toBe('½ cup sugar')
    expect(sharedIngredientLine({ name: 'salt', quantity: 1.5, unit: 'tsp', preparation: null })).toBe('1½ tsp salt')
    expect(sharedIngredientLine({ name: 'oil', quantity: 0.667, unit: 'tbsp', preparation: 'cold' })).toBe('⅔ tbsp oil, cold')
    expect(sharedIngredientLine({ name: 'cayenne', quantity: 0.03, unit: 'tsp', preparation: null })).toBe('a pinch cayenne')
  })
  it('leaves out a missing amount or unit', () => {
    expect(sharedIngredientLine({ name: 'salt', quantity: null, unit: null, preparation: null })).toBe('salt')
    expect(sharedIngredientLine({ name: 'parsley', quantity: null, unit: null, preparation: 'chopped' })).toBe('parsley, chopped')
    expect(sharedIngredientLine({ name: 'eggs', quantity: 0, unit: '', preparation: '' })).toBe('eggs')
  })
})

describe('sharedTimes', () => {
  it('lists prep and cook time, skipping what is missing', () => {
    expect(sharedTimes(10, 20)).toBe('10 min prep · 20 min cooking')
    expect(sharedTimes(null, 20)).toBe('20 min cooking')
    expect(sharedTimes(10, null)).toBe('10 min prep')
    expect(sharedTimes(null, null)).toBe('')
    expect(sharedTimes(0, 0)).toBe('')
  })
})

describe('shareLinkErrorMessage', () => {
  it('turns a database error code into a sentence', () => {
    expect(shareLinkErrorMessage('link_limit')).toMatch(/20 .*24 hours|a day/)
    expect(shareLinkErrorMessage('xx not_ready yy')).toMatch(/can.t be shared/)
  })
  it('has a general message for anything else', () => {
    expect(shareLinkErrorMessage('boom')).toBe('Something went wrong. Try again.')
    expect(shareLinkErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

describe('joinFailureMessage', () => {
  it('explains each way the join form can fail', () => {
    expect(joinFailureMessage(429)).toMatch(/too many|later/i)
    expect(joinFailureMessage(404)).toMatch(/no longer|ended/i)
    expect(joinFailureMessage(400)).toMatch(/email address/i)
    expect(joinFailureMessage(500)).toBe('Something went wrong. Try again.')
    expect(joinFailureMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

// The join box on a recipe or menu link page (25 Dec 2026): invite-only as a feature, naming the person who shared.
describe('joinWording', () => {
  it('names the person who shared', () => {
    expect(joinWording('Anna')).toEqual({
      headline: 'Everyone here was brought by a friend.',
      line: 'Anna is part of Apicius, an invite-only community for people who love to cook, eat and travel. Ask Anna to bring you in.',
      button: 'Ask Anna for an invite',
    })
  })

  it('says "your friend" when the sharer has no name', () => {
    expect(joinWording(null)).toEqual({
      headline: 'Everyone here was brought by a friend.',
      line: 'Your friend is part of Apicius, an invite-only community for people who love to cook, eat and travel. Ask them to bring you in.',
      button: 'Ask for an invite',
    })
  })

  it('treats a blank name as no name', () => {
    expect(joinWording('   ')).toEqual(joinWording(null))
    expect(joinWording(undefined)).toEqual(joinWording(null))
  })
})
