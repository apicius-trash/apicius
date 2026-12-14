// Decides which household staples go into an order.
//
// ADR 0024: staples count ORDERS, not calendar weeks. Every real send to AH is one order,
// whichever day it is built on. Two counters on each staple carry the state:
//   orders_since_added  orders sent since the staple was last added (null = never added)
//   covered_orders      upcoming orders, starting with the one being planned, that a bonus
//                       stock-up already covers (0 = none)
// cadence_weeks is read as "every N orders".
//
// Order of checks for one staple:
//   1. inactive                          → not due
//   2. skip_next                         → not due this order (flag cleared after the order)
//   3. covered_orders > 0                → not due (bonus stock covers this order)
//   4. never added before                → due ("first_time")
//   5. orders_since_added + 1 >= cadence → due ("cadence"), otherwise "not_yet"
//
// The only date left is weekStartOf(): the Monday of the day an order is built, kept as the
// record on household_weekly_runs. It no longer decides anything about staples.

const DAY_MS = 24 * 60 * 60 * 1000
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

// 'YYYY-MM-DD' → UTC midnight in ms, or null if malformed or not a real date.
function parseDate(text) {
  if (typeof text !== 'string') return null
  const match = text.match(DATE_PATTERN)
  if (!match) return null
  const [, y, m, d] = match.map(Number)
  const ms = Date.UTC(y, m - 1, d)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null
  return ms
}

/** The Monday ('YYYY-MM-DD') of the week containing the given date, or null if the date is invalid. */
export function weekStartOf(dateText) {
  const ms = parseDate(dateText)
  if (ms == null) return null
  const daysSinceMonday = (new Date(ms).getUTCDay() + 6) % 7
  return new Date(ms - daysSinceMonday * DAY_MS).toISOString().slice(0, 10)
}

const cadenceOf = (staple) => (staple.cadence_weeks > 0 ? staple.cadence_weeks : 1)

/**
 * Whether one staple is due in the order being planned.
 * Returns { due: boolean, reason } where reason is one of:
 * 'inactive', 'skipped', 'covered', 'first_time', 'cadence', 'not_yet'.
 */
export function checkStaple(staple) {
  if (staple.active === false) return { due: false, reason: 'inactive' }
  if (staple.skip_next) return { due: false, reason: 'skipped' }
  if (staple.covered_orders > 0) return { due: false, reason: 'covered' }
  if (staple.orders_since_added == null) return { due: true, reason: 'first_time' }
  return staple.orders_since_added + 1 >= cadenceOf(staple)
    ? { due: true, reason: 'cadence' }
    : { due: false, reason: 'not_yet' }
}

/**
 * Plans the staples for the order being built.
 * Returns {
 *   due:       [{ staple_id, quantity, reason }]  — in the order given
 *   clearSkip: [staple_id]                        — skip_next flags to reset after the order
 * }
 */
export function planDueStaples(staples) {
  const due = []
  const clearSkip = []

  for (const staple of staples) {
    const { due: isDue, reason } = checkStaple(staple)
    if (isDue) {
      due.push({ staple_id: staple.id, quantity: Math.max(1, staple.quantity ?? 1), reason })
    } else if (reason === 'skipped') {
      clearSkip.push(staple.id)
    }
  }

  return { due, clearSkip }
}

/**
 * What one real order does to a staple's counters (the send saves these; a preview never does).
 * added: the staple was in the order. coveredOrders: the cover a stock-up has just set;
 * left out, one order of existing cover is used up. skip_next is only returned when it was set.
 */
export function afterOrder(staple, { added = false, coveredOrders } = {}) {
  const result = {
    orders_since_added: added ? 0 : (staple.orders_since_added == null ? null : staple.orders_since_added + 1),
    covered_orders: coveredOrders !== undefined ? coveredOrders : Math.max(0, (staple.covered_orders ?? 0) - 1),
  }
  if (staple.skip_next) result.skip_next = false
  return result
}

/**
 * In how many orders a staple is next ordered, counted after the order being planned:
 * 1 = the next order. update: what this order saves on the staple (planWeek's stapleUpdates);
 * left out, this order is counted as passing without adding the staple. Uses checkStaple(), so
 * cadence, skip and stock-up cover count the same way an order counts them. Null for a paused
 * staple or nothing within two years of weekly orders.
 */
export function nextDueOrder(staple, update) {
  if (staple?.active === false) return null
  let state = update === undefined ? { ...staple, ...afterOrder(staple) } : { ...staple, ...update }
  if (update === undefined) state.skip_next = false
  else if (update.skip_next === undefined && staple.skip_next) state.skip_next = false // a skip is used up
  for (let i = 1; i <= 104; i++) {
    if (checkStaple(state).due) return i
    state = { ...state, ...afterOrder(state) }
  }
  return null
}

/** "next order" / "in 3 orders" (nextDueOrder()'s number); '' when there is none. */
export function nextOrderText(next) {
  if (!next) return ''
  return next === 1 ? 'next order' : `in ${next} orders`
}

/** "every 4 orders · next: in 4 orders" (next: nextDueOrder()'s number, or null). */
export function nextDueText(next, cadence) {
  const often = cadence > 1 ? `every ${cadence} orders` : 'every order'
  if (!next) return often
  return `${often} · next: ${nextOrderText(next)}`
}
