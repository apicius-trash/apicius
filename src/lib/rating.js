// Ratings in tenths of a star, 1.0 to 5.0 (docs/adr/0014 point 5). 0 means no rating yet. The database checks the
// same limits (log_cook, answer_cook). Pure; tested in src/tests/rating.test.js.

export const RATING_MIN = 1
export const RATING_MAX = 5

const tenth = (n) => Math.round(n * 10) / 10

/** True for 1, 1.1, 1.2 … 5. */
export function isRating(value) {
  return typeof value === 'number' && value >= RATING_MIN && value <= RATING_MAX && Math.abs(value - tenth(value)) < 1e-9
}

/** Tapping star n: its whole number; tapped again on exactly that number, the rating is cleared. */
export function tapStar(current, n) {
  return current === n ? 0 : n
}

/** One tenth up (1) or down (-1), kept within the limits; no rating stays no rating. */
export function stepRating(current, direction) {
  if (!current) return 0
  return Math.min(RATING_MAX, Math.max(RATING_MIN, tenth(current + direction / 10)))
}

/** How full star n is, from 0 to 1: at 4.3 the fifth star is 0.3. */
export function starFill(rating, n) {
  return Math.min(1, Math.max(0, tenth(rating - (n - 1))))
}

/** "1 star", "4 stars", "4.3 stars". */
export function ratingText(rating) {
  return `${rating} ${rating === 1 ? 'star' : 'stars'}`
}
