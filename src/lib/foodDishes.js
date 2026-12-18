// Food map dishes (docs/adr/0012, F3b): labels, arguments for set_food_photo_dish, messages,
// and the TasteAtlas link (the same one supabase/functions/_shared/dishes.ts builds).

const MAX_NAME = 80
const tidy = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** The photo's chosen dish name, or null. */
export function dishLabel(photo) {
  return tidy(photo?.dish_name) || null
}

/** "Thai · Thailand" from a suggestion ({ cuisine, country }) or a photo (dish_cuisine, dish_country). */
export function dishDetail(d) {
  const cuisine = tidy(d?.cuisine ?? d?.dish_cuisine)
  const country = tidy(d?.country ?? d?.dish_country)
  if (cuisine && country && cuisine.toLowerCase() === country.toLowerCase()) return cuisine
  return [cuisine, country].filter(Boolean).join(' · ')
}

/** Arguments for set_food_photo_dish: from 'suggestion' (a Gemini suggestion) or 'own' (typed). */
export function setDishArgs(photoId, dish, from) {
  const own = from === 'own'
  return {
    p_photo: photoId,
    p_name: tidy(dish?.name),
    p_cuisine: own ? null : (tidy(dish?.cuisine) || null),
    p_country: own ? null : (tidy(dish?.country) || null),
    p_from: own ? 'own' : 'suggestion',
  }
}

export function clearDishArgs(photoId) {
  return { p_photo: photoId, p_name: '', p_cuisine: null, p_country: null, p_from: null }
}

/** Why a typed dish name can't be saved, or null. */
export function ownDishError(text) {
  const t = tidy(text)
  if (!t) return 'Type the name of the dish.'
  if (t.length > MAX_NAME) return `Use at most ${MAX_NAME} characters.`
  return null
}

export function isChosen(photo, suggestion) {
  const a = tidy(photo?.dish_name).toLowerCase()
  return Boolean(a) && a === tidy(suggestion?.name).toLowerCase()
}

export function dishErrorMessage(code) {
  switch (code) {
    case 'daily_limit': return 'You have asked for many dish suggestions today. Try again tomorrow.'
    case 'not_found': return 'That photo is no longer there.'
    case 'invalid_dish': return `Use at most ${MAX_NAME} characters for the dish.`
    case 'invalid_position': return 'That dish is no longer where it was. Reload and try again.'
    case 'no_answer': return "Couldn't suggest a dish right now. Try again."
    default: return 'Something went wrong. Try again.'
  }
}

/** A Google search limited to tasteatlas.com (TasteAtlas has no documented search address). */
export function tasteAtlasLink(dishName) {
  return `https://www.google.com/search?${new URLSearchParams({ q: `site:tasteatlas.com ${tidy(dishName)}` })}`
}

/** Ids of photos with no dish and no saved suggestions (suggestedIds: Set or array), in order. */
export function photosNeedingDishes(photos, suggestedIds) {
  const done = new Set(suggestedIds ?? [])
  return (photos ?? []).filter(p => !tidy(p?.dish_name) && !done.has(p.id)).map(p => p.id)
}

/** The dish was tagged automatically from Gemini's top suggestion and not yet kept or replaced. */
export function isAiDish(photo) {
  return Boolean(tidy(photo?.dish_name)) && photo?.dish_from === 'ai'
}

/** Arguments for set_food_photo_dish that keep the AI estimate as the owner's own pick. */
export function keepDishArgs(photo) {
  return setDishArgs(photo.id, { name: photo.dish_name, cuisine: photo.dish_cuisine, country: photo.dish_country }, 'suggestion')
}

// Several plates in one photo (docs/adr/0034): plate 1 is the photo's own dish_* columns, plates 2 to 6
// are its extra_dishes rows ({ position, dish_name, dish_cuisine, dish_country, dish_from }).
export const MAX_PLATES = 6

/** Every dish of a photo, plate 1 first then the extra plates by position: { position, name, cuisine, country, from }. */
export function photoDishes(photo) {
  if (!photo) return []
  const out = []
  const first = tidy(photo.dish_name)
  if (first) {
    out.push({ position: 1, name: first, cuisine: tidy(photo.dish_cuisine) || null, country: tidy(photo.dish_country) || null, from: photo.dish_from ?? null })
  }
  const extras = (Array.isArray(photo.extra_dishes) ? photo.extra_dishes : [])
    .filter(e => Number.isInteger(e?.position) && e.position >= 2 && e.position <= MAX_PLATES && tidy(e.dish_name))
    .sort((a, b) => a.position - b.position)
  for (const e of extras) {
    out.push({ position: e.position, name: tidy(e.dish_name), cuisine: tidy(e.dish_cuisine) || null, country: tidy(e.dish_country) || null, from: e.dish_from ?? null })
  }
  return out
}

/** The lowest free plate position (1 to 6) for a new dish, or null when the photo has 6. */
export function nextDishPosition(photo) {
  const used = new Set(photoDishes(photo).map(d => d.position))
  for (let position = 1; position <= MAX_PLATES; position++) {
    if (!used.has(position)) return position
  }
  return null
}

/** The owner can add another dish while the photo has fewer than 6. */
export function canAddDish(photo) {
  return nextDishPosition(photo) !== null
}

/** One line for every dish of a photo: "Pad Thai", "Pad Thai + Satay", "Pad Thai + 2 more"; '' when there is none. */
export function dishesTitle(photo) {
  const names = photoDishes(photo).map(d => d.name)
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} + ${names[1]}`
  return `${names[0]} + ${names.length - 1} more`
}

/** Arguments for set_food_photo_plate: a picked suggestion ('suggestion') or a typed dish ('own') at a position. */
export function plateArgs(photoId, position, dish, from) {
  const { p_name, p_cuisine, p_country, p_from } = setDishArgs(photoId, dish, from)
  return { p_photo: photoId, p_position: position, p_name, p_cuisine, p_country, p_from }
}

/** Arguments for remove_food_photo_plate. */
export function removePlateArgs(photoId, position) {
  return { p_photo: photoId, p_position: position }
}

/** The alternatives Gemini saved for one plate: plate 1 is row.suggestions, plate N is row.extra_suggestions[N - 2]. */
export function plateSuggestions(row, position) {
  if (!Number.isInteger(position) || position < 1 || position > MAX_PLATES) return []
  const list = position === 1 ? row?.suggestions : (Array.isArray(row?.extra_suggestions) ? row.extra_suggestions[position - 2] : null)
  return Array.isArray(list) ? list : []
}

/** Arguments for keeping a plate's AI estimate as the owner's own pick: the plate ({ position, name, cuisine, country }) as a 'suggestion'. */
export function keepPlateArgs(photoId, dish) {
  return plateArgs(photoId, dish.position, dish, 'suggestion')
}
