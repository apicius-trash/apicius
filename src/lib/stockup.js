// Bonus stock-up: when a non-perishable staple is on bonus, buy enough to
// last max_weeks_stock orders, rounded up to whole deal groups ("2e GRATIS"
// → pairs), and record how long that stock lasts in covered_orders so the
// due rules in staples.js skip the staple until it runs out.
//
// ADR 0024: stock is counted in ORDERS, not weeks or dates. The names usage_per_week and
// max_weeks_stock stay in the database; read them as "per order" and "orders of stock".
//
// Usage is measured in packs per order: usage_per_week if set, otherwise
// quantity ÷ cadence_weeks (one pack every two orders = 0.5).
//
// Stock already at home counts toward the target, as a number of upcoming orders (this one
// first). It is whichever lasts longer of: an earlier stock-up (covered_orders), or the last
// normal purchase (cadence orders from the order it was added).
//
// covered_orders in the result is what to SAVE after this order: the stock covers this order
// too, so it is the total minus 1.

const EPSILON = 1e-9

/**
 * Reads an AH bonus label into { kind, groupSize }: how many packs make one
 * deal. Returns null when there is no bonus.
 */
export function parseBonusMechanism(label) {
  if (typeof label !== 'string' || !label.trim()) return null
  const text = label.trim().toUpperCase()

  let m
  if ((m = text.match(/(\d+)\s*%\s*KORTING/))) return { kind: 'percent', groupSize: 1 }
  if ((m = text.match(/^(\d+)\s*\+\s*(\d+)\s*GRATIS/))) return { kind: 'free', groupSize: Number(m[1]) + Number(m[2]) }
  if ((m = text.match(/(\d+)E\s+GRATIS/))) return { kind: 'free', groupSize: Number(m[1]) }
  if ((m = text.match(/(\d+)E\s+HALVE\s+PRIJS/))) return { kind: 'half_price', groupSize: Number(m[1]) }
  if ((m = text.match(/^(\d+)\s+VOOR\s/))) return { kind: 'multi_buy', groupSize: Number(m[1]) }
  if (/^VOOR\s/.test(text)) return { kind: 'price', groupSize: 1 }
  return { kind: 'other', groupSize: 1 }
}

function packsPerOrder(staple) {
  if (staple.usage_per_week > 0) return staple.usage_per_week
  const cadence = staple.cadence_weeks > 0 ? staple.cadence_weeks : 1
  return staple.quantity > 0 ? staple.quantity / cadence : null
}

/**
 * Plans a bonus stock-up for one staple in the order being planned.
 * Returns { packs, covered_orders, reason } where reason is one of:
 *   'stock_up'        buy `packs`; save `covered_orders` on the staple
 *   'stocked'         stock already reaches max_weeks_stock
 *   'no_bonus', 'perishable', 'not_configured', 'inactive', 'skipped'
 * Anything but 'stock_up' returns packs 0 and the staple's current covered_orders;
 * the normal due rules then decide.
 */
export function planStockUp(staple, { mechanism }) {
  const unchanged = (reason) => ({ packs: 0, covered_orders: staple.covered_orders ?? 0, reason })

  if (staple.active === false) return unchanged('inactive')
  if (staple.skip_next) return unchanged('skipped')

  const deal = parseBonusMechanism(mechanism)
  if (!deal) return unchanged('no_bonus')
  if (staple.perishable) return unchanged('perishable')

  const usage = packsPerOrder(staple)
  if (!(staple.max_weeks_stock > 0) || !usage) return unchanged('not_configured')

  // Orders of stock at home, counting this one: an earlier stock-up, or the last purchase.
  const cadence = staple.cadence_weeks > 0 ? staple.cadence_weeks : 1
  const fromPurchase = staple.orders_since_added == null ? 0 : Math.max(0, cadence - 1 - staple.orders_since_added)
  const atHome = Math.max(staple.covered_orders ?? 0, fromPurchase)

  const neededOrders = staple.max_weeks_stock - atHome
  if (neededOrders <= 0) return unchanged('stocked')

  const packsForTarget = Math.ceil(neededOrders * usage - EPSILON)
  const packs = Math.ceil(packsForTarget / deal.groupSize) * deal.groupSize
  const boughtOrders = Math.floor(packs / usage + EPSILON)

  return {
    packs,
    covered_orders: atHome + boughtOrders - 1,
    reason: 'stock_up',
  }
}
