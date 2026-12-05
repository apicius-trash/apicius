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
