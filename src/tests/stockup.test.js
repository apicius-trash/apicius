import { describe, it, expect } from 'vitest'
import { parseBonusMechanism, planStockUp } from '@/lib/stockup'

// AH bonus labels, as returned in the API's bonusMechanism / discountDescription fields.
describe('parseBonusMechanism', () => {
  it('reads percentage discounts as single-pack deals', () => {
    expect(parseBonusMechanism('10% KORTING')).toEqual({ kind: 'percent', groupSize: 1 })
    expect(parseBonusMechanism('25% korting')).toEqual({ kind: 'percent', groupSize: 1 })
  })

  it('reads "second free" deals as pairs', () => {
    expect(parseBonusMechanism('2e GRATIS')).toEqual({ kind: 'free', groupSize: 2 })
    expect(parseBonusMechanism('1+1 GRATIS')).toEqual({ kind: 'free', groupSize: 2 })
  })

  it('reads "N+1 free" deals as groups of N+1', () => {
    expect(parseBonusMechanism('2+1 GRATIS')).toEqual({ kind: 'free', groupSize: 3 })
  })

  it('reads "second half price" as pairs', () => {
    expect(parseBonusMechanism('2e HALVE PRIJS')).toEqual({ kind: 'half_price', groupSize: 2 })
  })

  it('reads multi-buy prices as groups', () => {
    expect(parseBonusMechanism('3 VOOR 5,00')).toEqual({ kind: 'multi_buy', groupSize: 3 })
    expect(parseBonusMechanism('2 voor 4.50')).toEqual({ kind: 'multi_buy', groupSize: 2 })
  })

  it('reads a plain bonus price as a single-pack deal', () => {
    expect(parseBonusMechanism('VOOR 1,99')).toEqual({ kind: 'price', groupSize: 1 })
  })

  it('treats an unrecognised label as a single-pack deal', () => {
    expect(parseBonusMechanism('OP=OP')).toEqual({ kind: 'other', groupSize: 1 })
  })

  it('returns null when there is no bonus', () => {
    expect(parseBonusMechanism(null)).toBeNull()
    expect(parseBonusMechanism('')).toBeNull()
    expect(parseBonusMechanism('   ')).toBeNull()
  })
})

// ADR 0024: stock is counted in orders. Coffee: 1 pack every 2 orders = 0.5 packs per order,
// up to 8 orders of stock. covered_orders (saved after the order) = upcoming orders after this one
// that need no purchase; the stock bought now also covers this order, so it is the total minus 1.
const coffee = (overrides = {}) => ({
  id: 'coffee',
  quantity: 1,
  cadence_weeks: 2,
  usage_per_week: 0.5,
  perishable: false,
  max_weeks_stock: 8,
  active: true,
  skip_next: false,
  orders_since_added: null,
  covered_orders: 0,
  ...overrides,
})

describe('planStockUp', () => {
  it('buys enough for the maximum orders of stock, rounded up to the deal', () => {
    // 8 orders × 0.5 = 4 packs; 4 is already a multiple of 2. Covers this order and 7 more.
    expect(planStockUp(coffee(), { mechanism: '2e GRATIS' }))
      .toEqual({ packs: 4, covered_orders: 7, reason: 'stock_up' })
  })

  it('rounds up to a whole deal group', () => {
    // 4 packs → next multiple of 3 is 6 → covers 12 orders → 11 after this one.
    expect(planStockUp(coffee(), { mechanism: '2+1 GRATIS' }))
      .toEqual({ packs: 6, covered_orders: 11, reason: 'stock_up' })
  })

  it('needs no rounding for a percentage discount', () => {
    expect(planStockUp(coffee({ max_weeks_stock: 6 }), { mechanism: '10% KORTING' }))
      .toEqual({ packs: 3, covered_orders: 5, reason: 'stock_up' })
  })

  it('counts stock already at home from an earlier stock-up', () => {
    // 2 orders already covered. Needs 6 more = 3 packs → pair deal → 4 packs (8 orders). Total 10 → 9 after this one.
    expect(planStockUp(coffee({ covered_orders: 2 }), { mechanism: '2e GRATIS' }))
      .toEqual({ packs: 4, covered_orders: 9, reason: 'stock_up' })
  })

  it('counts stock from the last normal purchase', () => {
    // Added in the last order, cadence 2: it still covers this order (1). Needs 7 more × 0.5 = 3.5 → 4 packs
    // (pair deal) = 8 orders. Total 9 → 8 after this one.
    expect(planStockUp(coffee({ orders_since_added: 0 }), { mechanism: '2e GRATIS' }))
      .toEqual({ packs: 4, covered_orders: 8, reason: 'stock_up' })
  })

  it('does not count a last purchase whose cadence has already run out', () => {
    expect(planStockUp(coffee({ orders_since_added: 1 }), { mechanism: '2e GRATIS' }).covered_orders).toBe(7)
  })

  it('does nothing when stock already reaches the maximum', () => {
    expect(planStockUp(coffee({ covered_orders: 8 }), { mechanism: '2e GRATIS' }))
      .toEqual({ packs: 0, covered_orders: 8, reason: 'stocked' })
  })

  it('works out usage from quantity and cadence when usage_per_week is empty', () => {
    expect(planStockUp(coffee({ usage_per_week: null }), { mechanism: '2e GRATIS' }).packs).toBe(4)
  })

  it('leaves perishables to the normal due rules', () => {
    expect(planStockUp(coffee({ perishable: true }), { mechanism: '2e GRATIS' }))
      .toEqual({ packs: 0, covered_orders: 0, reason: 'perishable' })
  })

  it('does nothing without a bonus and keeps the cover it had', () => {
    expect(planStockUp(coffee({ covered_orders: 3 }), { mechanism: null }))
      .toEqual({ packs: 0, covered_orders: 3, reason: 'no_bonus' })
  })

  it('does nothing when the maximum stock is not set', () => {
    expect(planStockUp(coffee({ max_weeks_stock: null }), { mechanism: '2e GRATIS' }).reason).toBe('not_configured')
    expect(planStockUp(coffee({ max_weeks_stock: 0 }), { mechanism: '2e GRATIS' }).reason).toBe('not_configured')
  })

  it('does nothing when usage cannot be worked out', () => {
    expect(planStockUp(coffee({ usage_per_week: null, quantity: 0 }), { mechanism: '2e GRATIS' }).reason)
      .toBe('not_configured')
  })

  it('respects inactive and skip-next staples', () => {
    expect(planStockUp(coffee({ active: false }), { mechanism: '2e GRATIS' }).reason).toBe('inactive')
    expect(planStockUp(coffee({ skip_next: true }), { mechanism: '2e GRATIS' }).reason).toBe('skipped')
  })

  it('does not depend on the day the order is built', () => {
    expect(planStockUp(coffee(), { mechanism: '2e GRATIS', runDate: '2026-11-01' }))
      .toEqual(planStockUp(coffee(), { mechanism: '2e GRATIS', runDate: '2026-10-26' }))
  })
})
