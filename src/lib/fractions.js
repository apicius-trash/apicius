// US cups, teaspoons and tablespoons are shown as fractions, not decimals (idea-us-fractions).
// Allowed fractions follow the measuring tools:
//   teaspoons:        eighths (⅛ … ⅞) and thirds (⅓ ⅔)
//   cups, tablespoons: quarters (¼ ½ ¾) and thirds (⅓ ⅔), plus ⅛ below ¼
// Metric units, weights and counts stay decimal.
import { normalizeUnit } from './units'

const SYMBOLS = {
  [1 / 8]: '⅛', [1 / 4]: '¼', [1 / 3]: '⅓', [3 / 8]: '⅜', [1 / 2]: '½',
  [5 / 8]: '⅝', [2 / 3]: '⅔', [3 / 4]: '¾', [7 / 8]: '⅞',
}

const TSP_FRACTIONS = [0, 1 / 8, 1 / 4, 1 / 3, 3 / 8, 1 / 2, 5 / 8, 2 / 3, 3 / 4, 7 / 8, 1]
const BIG_FRACTIONS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]

export const PINCH = 'a pinch'
const PINCH_BELOW_TSP = 1 / 16

function fractionUnit(rawUnit) {
  const unit = normalizeUnit(rawUnit)?.unit
  return unit === 'tsp' || unit === 'tbsp' || unit === 'cup' ? unit : null
}

/** True for cups, teaspoons and tablespoons, however written (cups, Tbsp, T, t…). */
export function isFractionUnit(rawUnit) {
  return fractionUnit(rawUnit) !== null
}

/**
 * The amount as a fraction: 1½, ⅓, ⅞. null when the unit stays decimal or the value isn't a positive number.
 * Rounds to the nearest allowed fraction (ties go up) and carries into the whole number.
 * Below 1/16 tsp it says "a pinch"; for cups and tablespoons the smallest amount is ⅛.
 */
export function fractionText(value, rawUnit) {
  const unit = fractionUnit(rawUnit)
  if (!unit || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  if (unit === 'tsp' && value < PINCH_BELOW_TSP) return PINCH

  let whole = Math.floor(value + 1e-9)
  const rest = Math.max(0, value - whole)
  const allowed = unit === 'tsp' ? TSP_FRACTIONS : whole === 0 ? [0, 1 / 8, ...BIG_FRACTIONS.slice(1)] : BIG_FRACTIONS

  let best = allowed[0]
  for (const f of allowed) {
    if (Math.abs(rest - f) <= Math.abs(rest - best) + 1e-9) best = f
  }

  if (best === 1) { whole += 1; best = 0 }
  if (whole === 0 && best === 0) best = 1 / 8
  return `${whole > 0 ? whole : ''}${best > 0 ? SYMBOLS[best] : ''}`
}

/**
 * { amount, unit } ready to show. Cups, teaspoons and tablespoons come as fractions
 * ("a pinch" drops the unit); other units use fallbackText (default: the number as is).
 */
export function measureParts(value, rawUnit, fallbackText = String(value)) {
  const unit = typeof rawUnit === 'string' ? rawUnit : ''
  if (typeof value !== 'number' || !Number.isFinite(value)) return { amount: '', unit }
  const fraction = fractionText(value, rawUnit)
  if (fraction === PINCH) return { amount: PINCH, unit: '' }
  if (fraction) return { amount: fraction, unit }
  return { amount: fallbackText, unit }
}

/** "1½ cup", "a pinch", "250 g": amount and unit as one piece of text. */
export function measureText(value, rawUnit, fallbackText) {
  const { amount, unit } = measureParts(value, rawUnit, fallbackText)
  return [amount, unit].filter(Boolean).join(' ')
}
