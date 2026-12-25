import { describe, it, expect } from 'vitest'
import { cardStartsOpen, cardIsOpen } from '@/lib/socialCards'

// Social tab cards start collapsed; one with something waiting for you (a friend request, a new share) starts open.
describe('cardStartsOpen', () => {
  it('is closed when nothing is waiting', () => {
    expect(cardStartsOpen(0)).toBe(false)
    expect(cardStartsOpen(undefined)).toBe(false)
    expect(cardStartsOpen(null)).toBe(false)
  })
  it('is open when something is waiting', () => {
    expect(cardStartsOpen(1)).toBe(true)
    expect(cardStartsOpen(5)).toBe(true)
  })
  it('ignores anything that is not a count', () => {
    expect(cardStartsOpen(-2)).toBe(false)
    expect(cardStartsOpen(Number.NaN)).toBe(false)
    expect(cardStartsOpen('3')).toBe(false)
  })
})

describe('cardIsOpen', () => {
  it('follows the starting rule until the person taps the card', () => {
    expect(cardIsOpen({ choice: null, waiting: 0 })).toBe(false)
    expect(cardIsOpen({ choice: null, waiting: 2 })).toBe(true)
  })
  it('follows what the person chose once they have tapped', () => {
    expect(cardIsOpen({ choice: true, waiting: 0 })).toBe(true)
    expect(cardIsOpen({ choice: false, waiting: 2 })).toBe(false)
  })
  it('stays open while the card is forced open (work in progress)', () => {
    expect(cardIsOpen({ choice: false, waiting: 0, forced: true })).toBe(true)
    expect(cardIsOpen({ choice: null, waiting: 0, forced: true })).toBe(true)
  })
})
