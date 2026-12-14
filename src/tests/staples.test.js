import { describe, it, expect } from 'vitest'
import { weekStartOf, checkStaple, planDueStaples, afterOrder, nextDueOrder, nextOrderText, nextDueText } from '@/lib/staples'

// ADR 0024: staples count orders, not calendar weeks. A real send to AH is one order.
// orders_since_added: orders sent since the staple was last added (null = never added).
// covered_orders: upcoming orders, starting with the one being planned, that a bonus
// stock-up already covers (0 = none).

const staple = (overrides = {}) => ({
  id: 's1',
  quantity: 1,
  cadence_weeks: 1,
  active: true,
  skip_next: false,
  orders_since_added: null,
  covered_orders: 0,
  ...overrides,
})

describe('weekStartOf', () => {
  it('returns the Monday of the week', () => {
    expect(weekStartOf('2026-10-26')).toBe('2026-10-26') // Monday
    expect(weekStartOf('2026-10-28')).toBe('2026-10-26') // Wednesday
    expect(weekStartOf('2026-11-01')).toBe('2026-10-26') // Sunday belongs to the week before it
  })

  it('crosses month and year boundaries', () => {
    expect(weekStartOf('2026-11-03')).toBe('2026-11-02')
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28')
  })

  it('returns null for missing or malformed dates', () => {
    expect(weekStartOf(null)).toBeNull()
    expect(weekStartOf('')).toBeNull()
    expect(weekStartOf('26-10-2026')).toBeNull()
    expect(weekStartOf('2026-02-30')).toBeNull()
  })
})

describe('checkStaple', () => {
  it('is due the first time it is ever planned', () => {
    expect(checkStaple(staple())).toEqual({ due: true, reason: 'first_time' })
  })

  it('a weekly staple is due in every order, also right after it was added', () => {
    expect(checkStaple(staple({ orders_since_added: 0 }))).toEqual({ due: true, reason: 'cadence' })
    expect(checkStaple(staple({ orders_since_added: 3 }))).toEqual({ due: true, reason: 'cadence' })
  })

  it('waits until N orders have gone by', () => {
    const everyThree = { cadence_weeks: 3 }
    expect(checkStaple(staple({ ...everyThree, orders_since_added: 0 }))).toEqual({ due: false, reason: 'not_yet' })
    expect(checkStaple(staple({ ...everyThree, orders_since_added: 1 }))).toEqual({ due: false, reason: 'not_yet' })
    expect(checkStaple(staple({ ...everyThree, orders_since_added: 2 }))).toEqual({ due: true, reason: 'cadence' })
    expect(checkStaple(staple({ ...everyThree, orders_since_added: 5 }))).toEqual({ due: true, reason: 'cadence' })
  })

  it('treats a missing or zero cadence as every order', () => {
    expect(checkStaple(staple({ cadence_weeks: null, orders_since_added: 0 })).due).toBe(true)
    expect(checkStaple(staple({ cadence_weeks: 0, orders_since_added: 0 })).due).toBe(true)
  })

  it('skips inactive staples', () => {
    expect(checkStaple(staple({ active: false }))).toEqual({ due: false, reason: 'inactive' })
  })

  it('skips one order when skip_next is set, even if otherwise due', () => {
    expect(checkStaple(staple({ skip_next: true }))).toEqual({ due: false, reason: 'skipped' })
    expect(checkStaple(staple({ skip_next: true, orders_since_added: 9 }))).toEqual({ due: false, reason: 'skipped' })
  })

  it('is not due while a bonus stock-up still covers this order', () => {
    expect(checkStaple(staple({ orders_since_added: 7, covered_orders: 1 }))).toEqual({ due: false, reason: 'covered' })
    expect(checkStaple(staple({ orders_since_added: 7, covered_orders: 5 }))).toEqual({ due: false, reason: 'covered' })
  })

  it('goes back to the normal cadence when the cover is used up', () => {
    expect(checkStaple(staple({ cadence_weeks: 4, orders_since_added: 0, covered_orders: 0 })))
      .toEqual({ due: false, reason: 'not_yet' })
    expect(checkStaple(staple({ cadence_weeks: 4, orders_since_added: 6, covered_orders: 0 })))
      .toEqual({ due: true, reason: 'cadence' })
  })

  it('checks inactive before skip_next, and skip_next before stock cover', () => {
    expect(checkStaple(staple({ active: false, skip_next: true })).reason).toBe('inactive')
    expect(checkStaple(staple({ skip_next: true, covered_orders: 2 })).reason).toBe('skipped')
  })

  it('does not depend on any date: the same staple gives the same answer', () => {
    const s = staple({ orders_since_added: 0 })
    expect(checkStaple(s)).toEqual(checkStaple(s))
    expect(checkStaple.length).toBe(1)
  })
})

describe('planDueStaples', () => {
  it('lists due staples with their quantities and reasons', () => {
    const result = planDueStaples([
      staple({ id: 'milk', quantity: 2, orders_since_added: 0 }),
      staple({ id: 'coffee', cadence_weeks: 3, orders_since_added: 0 }),
      staple({ id: 'eggs' }),
    ])

    expect(result.due).toEqual([
      { staple_id: 'milk', quantity: 2, reason: 'cadence' },
      { staple_id: 'eggs', quantity: 1, reason: 'first_time' },
    ])
  })

  it('returns the ids whose skip_next flag should be cleared after this order', () => {
    const result = planDueStaples([
      staple({ id: 'wine', skip_next: true }),
      staple({ id: 'milk' }),
    ])

    expect(result.due.map(d => d.staple_id)).toEqual(['milk'])
    expect(result.clearSkip).toEqual(['wine'])
  })

  it('uses at least 1 as the quantity', () => {
    const result = planDueStaples([staple({ quantity: 0 }), staple({ id: 's2', quantity: null })])
    expect(result.due.map(d => d.quantity)).toEqual([1, 1])
  })

  it('handles an empty list', () => {
    expect(planDueStaples([])).toEqual({ due: [], clearSkip: [] })
  })
})

// What an order does to a staple's counters (saved by the send, never by the preview).
describe('afterOrder', () => {
  it('a staple added in the order starts counting from 0', () => {
    expect(afterOrder(staple({ orders_since_added: 5 }), { added: true }))
      .toEqual({ orders_since_added: 0, covered_orders: 0 })
  })

  it('a staple left out counts one more order', () => {
    expect(afterOrder(staple({ cadence_weeks: 3, orders_since_added: 1 }), { added: false }))
      .toEqual({ orders_since_added: 2, covered_orders: 0 })
  })

  it('a staple that was never added stays never added', () => {
    expect(afterOrder(staple({ skip_next: true }), { added: false }))
      .toEqual({ orders_since_added: null, covered_orders: 0, skip_next: false })
  })

  it('uses up one order of stock cover, never below 0', () => {
    expect(afterOrder(staple({ orders_since_added: 2, covered_orders: 3 }), { added: false }).covered_orders).toBe(2)
    expect(afterOrder(staple({ orders_since_added: 2, covered_orders: 0 }), { added: false }).covered_orders).toBe(0)
  })

  it('takes the cover a stock-up has just set instead of using one up', () => {
    expect(afterOrder(staple({ orders_since_added: 4, covered_orders: 0 }), { added: true, coveredOrders: 7 }))
      .toEqual({ orders_since_added: 0, covered_orders: 7 })
  })

  it('clears skip_next only when it was set', () => {
    expect(afterOrder(staple({ skip_next: true, orders_since_added: 0 }), { added: false }).skip_next).toBe(false)
    expect('skip_next' in afterOrder(staple({ orders_since_added: 0 }), { added: false })).toBe(false)
  })
})

// The preview shows when a staple is next ordered, counted in orders: 1 = the next order.
describe('nextDueOrder', () => {
  it('a staple added in this order comes back after its cadence', () => {
    const sponges = staple({ cadence_weeks: 4, orders_since_added: 3 })
    expect(nextDueOrder(sponges, { orders_since_added: 0, covered_orders: 0 })).toBe(4)
  })
  it('a weekly staple is in the next order', () => {
    expect(nextDueOrder(staple(), { orders_since_added: 0, covered_orders: 0 })).toBe(1)
  })
  it('a staple not due yet: the order its cadence comes round', () => {
    const tablets = staple({ cadence_weeks: 3, orders_since_added: 1 })
    // Not in this order (1 + 1 < 3); after it the count is 2, so the next one is due.
    expect(nextDueOrder(tablets)).toBe(1)
    expect(nextDueOrder(staple({ cadence_weeks: 3, orders_since_added: 0 }))).toBe(2)
  })
  it('skipped in this order: the next order (the skip is used up)', () => {
    expect(nextDueOrder(staple({ skip_next: true, orders_since_added: 0 }), { skip_next: false, orders_since_added: 1, covered_orders: 0 })).toBe(1)
  })
  it('stocked up on a bonus: the order the stock runs out', () => {
    expect(nextDueOrder(staple({ orders_since_added: 0 }), { orders_since_added: 0, covered_orders: 3 })).toBe(4)
  })
  it('a paused staple has no next order', () => {
    expect(nextDueOrder(staple({ active: false }))).toBeNull()
  })
})

describe('nextOrderText', () => {
  it('says in how many orders a staple is next ordered', () => {
    expect(nextOrderText(1)).toBe('next order')
    expect(nextOrderText(2)).toBe('in 2 orders')
    expect(nextOrderText(12)).toBe('in 12 orders')
  })
  it('is empty when there is no next order', () => {
    expect(nextOrderText(null)).toBe('')
    expect(nextOrderText(undefined)).toBe('')
  })
})

describe('nextDueText', () => {
  it('says how often and in how many orders', () => {
    expect(nextDueText(4, 4)).toBe('every 4 orders · next: in 4 orders')
    expect(nextDueText(1, 1)).toBe('every order · next: next order')
    expect(nextDueText(null, 2)).toBe('every 2 orders')
  })
})
