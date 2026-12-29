// Pantry photo on the Recipes tab (docs/adr/0037): what the photos' food list becomes in the ingredient chips,
// and the words shown. Pure: no I/O; tested in src/tests/pantryPhotoClient.test.js. The function and the
// cleaning of Gemini's list are in supabase/functions/_shared/pantryPhoto.ts.

/** Photos taken at once (the function accepts the same number). */
export const MAX_PICK = 5

const same = (text) => text.trim().toLowerCase()

/**
 * The chips with the detected names added after them. Names already there (any case) or repeated are skipped.
 * → { chips, added } (added: the names that were new, as they were added).
 */
export function mergeChips(existing, detected) {
  const chips = [...(existing ?? [])]
  const seen = new Set(chips.map(c => same(String(c))))
  const added = []
  for (const item of detected ?? []) {
    if (typeof item !== 'string') continue
    const name = item.trim()
    if (!name || seen.has(same(name))) continue
    seen.add(same(name))
    chips.push(name)
    added.push(name)
  }
  return { chips, added }
}

/** The line shown after reading the photos: found = names Gemini gave, added = the ones that were new. */
export function pantrySummary({ found, added }) {
  if (found === 0) return 'No food found in those photos. Try a clearer photo of one shelf.'
  if (added === 0) return 'Everything in those photos is already in your list.'
  const noun = added === 1 ? 'ingredient' : 'ingredients'
  const already = found > added ? ` (${found - added} already there)` : ''
  return `Added ${added} ${noun} from your photos${already}. Remove any that are wrong.`
}

const MESSAGES = {
  daily_limit: 'You have used the pantry photo many times today. Try again tomorrow.',
  unreadable: "Couldn't read those photos. Try different ones.",
  bad_request: "Couldn't read those photos. Choose up to 5 photos and try again.",
  unsupported: "That photo format can't be opened here. Try a JPEG or PNG.",
}

/** A plain message for an answer of the pantry-photo function ('daily_limit', …) or 'unsupported' (a photo the browser can't open). */
export function pantryErrorMessage(code) {
  return MESSAGES[code] ?? 'Something went wrong. Try again.'
}
