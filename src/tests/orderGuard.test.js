import { describe, it, expect } from 'vitest'
import { DOUBLE_SEND_DAYS, isPossibleDoubleSend, countsAsNewOrder } from '@/lib/orderGuard'

// ADR 0024: a second send within 4 days of the last real send asks "Is this a new order?".
const DAY = 24 * 60 * 60 * 1000
const last = '2026-12-07T10:00:00Z'
const after = (ms) => new Date(Date.parse(last) + ms).toISOString()

describe('isPossibleDoubleSend', () => {
  it('uses 4 days', () => {
    expect(DOUBLE_SEND_DAYS).toBe(4)
  })

  it('is true shortly after the last send', () => {
    expect(isPossibleDoubleSend(last, after(60 * 1000))).toBe(true)
    expect(isPossibleDoubleSend(last, after(3 * DAY))).toBe(true)
    expect(isPossibleDoubleSend(last, after(4 * DAY - 1))).toBe(true)
  })

  it('is false from 4 days on', () => {
    expect(isPossibleDoubleSend(last, after(4 * DAY))).toBe(false)
    expect(isPossibleDoubleSend(last, after(7 * DAY))).toBe(false)
  })

  it('is false when there was no earlier send', () => {
    expect(isPossibleDoubleSend(null, after(DAY))).toBe(false)
    expect(isPossibleDoubleSend(undefined, after(DAY))).toBe(false)
  })

  it('is false for dates it cannot read, or a last send in the future', () => {
    expect(isPossibleDoubleSend('soon', after(DAY))).toBe(false)
    expect(isPossibleDoubleSend(last, 'now')).toBe(false)
    expect(isPossibleDoubleSend(last, after(-DAY))).toBe(false)
  })

  it('accepts Date objects', () => {
    expect(isPossibleDoubleSend(new Date(last), new Date(Date.parse(last) + DAY))).toBe(true)
  })
})

describe('countsAsNewOrder', () => {
  it('only a clear yes counts the send as a new order', () => {
    expect(countsAsNewOrder('new')).toBe(true)
    expect(countsAsNewOrder('same')).toBe(false)
    expect(countsAsNewOrder(undefined)).toBe(false)
    expect(countsAsNewOrder('')).toBe(false)
  })
})
