// Food map photos linked to a recipe (food_photo_recipes), shown as a strip under the
// recipe's cover (7 Dec 2026). RLS hides photos I may not see: their rows come back with
// photo = null.

const sortKey = (p) => p.taken_on ?? p.created_at ?? ''

/** Rows of { photo } → the photos I may see, once each, newest first, with owner_name. */
export function recipePhotoList(rows, names, me) {
  const byId = new Map()
  for (const row of rows ?? []) {
    const p = row?.photo
    if (!p || byId.has(p.id)) continue
    const owner_name = p.owner_id === me ? 'You' : (names?.[p.owner_id] || 'A friend')
    byId.set(p.id, { ...p, owner_name })
  }
  return [...byId.values()].sort((a, b) => sortKey(b).localeCompare(sortKey(a)))
}

export function recipePhotosLabel(count) {
  return `${count} ${count === 1 ? 'photo' : 'photos'} of this dish`
}

export function recipePhotoTitle(photo) {
  return photo.owner_name === 'You' ? 'Your photo' : `${photo.owner_name}'s photo`
}

/** "Rome · 2026-06-12", "Rome (city)", "2026-06-12" or "". */
export function recipePhotoCaption(photo) {
  const place = photo.place_name ? `${photo.place_name}${photo.precision === 'exact' ? '' : ' (city)'}` : null
  return [place, photo.taken_on].filter(Boolean).join(' · ')
}
