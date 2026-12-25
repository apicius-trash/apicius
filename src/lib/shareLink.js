// Share links (docs/adr/0020): wording and formatting for the public page /r/:token and the Link part of
// the Share panel. Pure.
import { convertIngredientUnit, roundForDisplay } from '@/lib/units'
import { measureParts } from '@/lib/fractions'
import { estimateText } from '../../supabase/functions/_shared/videoImport.ts'

const DAY_MS = 24 * 60 * 60 * 1000

/** The address people open: the app address, /r/ and the token. */
export function shareLinkAddress(origin, token) {
  return `${String(origin ?? '').replace(/\/+$/, '')}/r/${token}`
}

/** How long a link still works, in words. */
export function linkExpiryText(expiresAt, now = new Date()) {
  const left = Date.parse(expiresAt) - now.getTime()
  if (!(left > 0)) return 'This link has ended'
  if (left < DAY_MS) return 'Works for less than a day more'
  const days = Math.ceil(left / DAY_MS)
  return `Works for ${days} more ${days === 1 ? 'day' : 'days'}`
}

/** One ingredient as a line: "2 tbsp olive oil", "1 onion, finely diced". prefs (unitPrefsFor) converts the amount. */
export function sharedIngredientLine(ingredient, prefs) {
  const { name, preparation } = ingredient ?? {}
  const converted = convertIngredientUnit(ingredient?.quantity, ingredient?.unit, prefs)
  const { quantity } = converted
  const { amount, unit } = typeof quantity === 'number' && quantity > 0
    ? measureParts(quantity, converted.unit, String(roundForDisplay(quantity, converted.unit)))
    : { amount: '', unit: converted.unit }
  const main = [estimateText(amount, ingredient?.amount_estimated), unit, name].filter(part => typeof part === 'string' ? part.trim() : part).join(' ')
  return preparation ? `${main}, ${preparation}` : main
}

/** Unit choices for visitors, who have no saved preferences: 'us' (cups, ounces, °F) or 'metric' (mL, g, °C). */
export function unitPrefsFor(system) {
  return system === 'metric'
    ? { volume_unit: 'metric', mass_unit: 'metric', temperature_unit: 'C' }
    : { volume_unit: 'us', mass_unit: 'us', temperature_unit: 'F' }
}

/** The system to start on, from the browser language: US (or no region) → 'us', everything else 'metric'. */
export function unitSystemFor(locale) {
  if (typeof locale !== 'string' || !locale) return 'us'
  const [language, region] = locale.split('-')
  if (region) return region.toUpperCase() === 'US' ? 'us' : 'metric'
  return language.toLowerCase() === 'en' ? 'us' : 'metric'
}

/** "10 min prep · 20 min cooking", leaving out what is missing. */
export function sharedTimes(prepMinutes, cookMinutes) {
  const parts = []
  if (prepMinutes > 0) parts.push(`${prepMinutes} min prep`)
  if (cookMinutes > 0) parts.push(`${cookMinutes} min cooking`)
  return parts.join(' · ')
}

const LINK_ERRORS = {
  link_limit: 'You can make 20 links a day. Try again tomorrow.',
  not_ready: "This recipe can't be shared by link yet.",
}

/** A message for an error from create_recipe_link (its message holds the code). */
export function shareLinkErrorMessage(raw) {
  const text = typeof raw === 'string' ? raw : ''
  const code = Object.keys(LINK_ERRORS).find(c => new RegExp(`\\b${c}\\b`).test(text))
  return code ? LINK_ERRORS[code] : 'Something went wrong. Try again.'
}

/**
 * The join box on a recipe or menu link page (25 Dec 2026): invite-only as a selling point, naming the person who shared
 * (their first name; "your friend" when there is none). → { headline, line, button }
 */
export function joinWording(sharedBy) {
  const name = typeof sharedBy === 'string' ? sharedBy.trim() : ''
  const about = 'an invite-only community for people who love to cook, eat and travel.'
  return {
    headline: 'Everyone here was brought by a friend.',
    line: name ? `${name} is part of Apicius, ${about} Ask ${name} to bring you in.` : `Your friend is part of Apicius, ${about} Ask them to bring you in.`,
    button: name ? `Ask ${name} for an invite` : 'Ask for an invite',
  }
}

/** Why the join form on the link page failed, from the HTTP status. */
export function joinFailureMessage(status) {
  if (status === 429) return 'Too many tries. Please try again later.'
  if (status === 404) return 'This link is no longer available.'
  if (status === 400) return 'Enter a valid email address, like name@example.com.'
  return 'Something went wrong. Try again.'
}
