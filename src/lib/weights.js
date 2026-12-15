// Estimated ingredient weights (ADR 0026). Gemini estimates the grams for the
// amount written on a line when it reads the recipe; it is stored as
// ingredients.weight_g and shown as "~120 g" beside the recipe's own amount.
// Everything here is pure display logic.

import { toBaseUnit } from '@/lib/units'

const GRAMS_PER_OUNCE = 28.3495
const QUARTERS = { 0: '', 1: '¼', 2: '½', 3: '¾' }

/**
 * Rounds an estimate to a believable step: whole grams under 20 g, the
 * nearest 5 g up to 500 g, the nearest 10 g above. Never less than 1 g.
 * Returns null for anything that is not a number above 0.
 */
export function roundWeightGrams(grams) {
  if (typeof grams !== 'number' || !Number.isFinite(grams) || grams <= 0) return null
  if (grams < 20) return Math.max(1, Math.round(grams))
  if (grams <= 500) return Math.round(grams / 5) * 5
  return Math.round(grams / 10) * 10
}

// 4.25 → "4¼", 5 → "5", 0.75 → "¾". `value` must be a multiple of ¼.
function quartersText(value) {
  const whole = Math.floor(value)
  const frac = QUARTERS[Math.round((value - whole) * 4)]
  return `${whole === 0 && frac ? '' : whole}${frac}`
}

/**
 * Text for a weight in the viewer's mass system ('metric' → g / kg, 'us' →
 * oz / lb; metric when no system is given). Null when there is no usable weight.
 */
export function formatWeight(grams, system = 'metric') {
  const rounded = roundWeightGrams(grams)
  if (rounded === null) return null

  if (system !== 'us') {
    if (rounded < 1000) return `${rounded} g`
    return `${Number((rounded / 1000).toFixed(2))} kg`
  }

  const ounces = rounded / GRAMS_PER_OUNCE
  // Quarters under 2 oz, halves up to a pound, never below ¼ oz.
  const step = ounces < 2 ? 0.25 : 0.5
  const ozRounded = Math.max(0.25, Math.round(ounces / step) * step)
  if (ozRounded < 16) return `${quartersText(ozRounded)} oz`
  return `${quartersText(Math.round((ounces / 16) * 4) / 4)} lb`
}

/**
 * The weight to show beside one ingredient line, as { text, estimated } with
 * text like "~120 g", or null when nothing should be shown: no stored weight,
 * no amount on the line, or a line already given by weight (g, kg, oz, lb),
 * where the line itself is the weight in the viewer's unit. `prefs.mass_unit`
 * is 'us' or 'metric'.
 */
export function ingredientWeight(ingredient, prefs) {
  if (ingredient?.quantity == null) return null
  if (toBaseUnit(ingredient.quantity, ingredient.unit)?.type === 'mass') return null
  const text = formatWeight(ingredient.weight_g, prefs?.mass_unit)
  return text ? { text: `~${text}`, estimated: true } : null
}
