// Guard against sending the same order twice (ADR 0024).
//
// Every real send counts as one order for the staples. A second send within DOUBLE_SEND_DAYS of
// the last real send asks "Is this a new order?": 'new' counts as an order, anything else sends
// the lines but changes no staple counter. The default answer is the safe one.

export const DOUBLE_SEND_DAYS = 4

const DAY_MS = 24 * 60 * 60 * 1000

function toMs(value) {
  if (value == null) return null
  const ms = value instanceof Date ? value.getTime() : Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

/** Whether a send at `now` follows the last real send (lastSentAt) closely enough to ask. */
export function isPossibleDoubleSend(lastSentAt, now) {
  const last = toMs(lastSentAt)
  const current = toMs(now)
  if (last == null || current == null) return false
  const elapsed = current - last
  return elapsed >= 0 && elapsed < DOUBLE_SEND_DAYS * DAY_MS
}

/** The answer to "Is this a new order?": only 'new' counts. */
export function countsAsNewOrder(answer) {
  return answer === 'new'
}
