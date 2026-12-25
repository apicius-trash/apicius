// Social tab cards (docs/adr/0008): every card starts collapsed so the page is short, except one with something waiting
// for you (a friend request, a new share), which starts open. Pure; tested in src/tests/socialCards.test.js.

/** True when `waiting` is a count above zero: the card has something for the person, so it starts open. */
export function cardStartsOpen(waiting) {
  return typeof waiting === 'number' && Number.isFinite(waiting) && waiting > 0
}

/**
 * Whether a card is open. `choice` is what the person chose by tapping (true, false, or null before they have tapped);
 * `forced` keeps it open while something is in progress inside it (an upload, say).
 */
export function cardIsOpen({ choice = null, waiting = 0, forced = false }) {
  if (forced) return true
  return typeof choice === 'boolean' ? choice : cardStartsOpen(waiting)
}
