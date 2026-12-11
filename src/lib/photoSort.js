// Sorting and grouping my food photos in Settings (decided 11 Dec 2026). Pure; tested in
// src/tests/photoSort.test.js.

export const PHOTO_SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'place', label: 'Place A-Z' },
]

export const NO_PLACE = 'No place'

// The date a photo counts as taken: the date taken, else the date it was added (YYYY-MM-DD, sorts as text).
const dayOf = (p) => p.taken_on || (p.created_at ?? '').slice(0, 10)
const placeOf = (p) => (typeof p.place_name === 'string' ? p.place_name.trim() : '')

// Newest first; photos on the same day: the one added last first.
const newestFirst = (a, b) => {
  const byDay = dayOf(b).localeCompare(dayOf(a))
  return byDay !== 0 ? byDay : (b.created_at ?? '').localeCompare(a.created_at ?? '')
}

/** A sorted copy. An unknown sort id counts as 'newest'. Photos without a place come last when sorting by place. */
export function sortPhotos(photos, sortId) {
  const list = [...photos]
  if (sortId === 'oldest') return list.sort((a, b) => -newestFirst(a, b))
  if (sortId === 'place') {
    return list.sort((a, b) => {
      const pa = placeOf(a)
      const pb = placeOf(b)
      if (pa && !pb) return -1
      if (!pa && pb) return 1
      return pa.localeCompare(pb) || newestFirst(a, b)
    })
  }
  return list.sort(newestFirst)
}

/**
 * Photos sorted, then grouped by place: [{ key, label, photos }]. Groups come in the order of their
 * first photo in the sort (so oldest first puts the city of the oldest photo first, place A-Z puts the
 * cities A-Z); photos without a place are the last group, left out when there are none.
 */
export function groupPhotosByPlace(photos, sortId) {
  const groups = new Map()
  for (const p of sortPhotos(photos, sortId)) {
    const label = placeOf(p) || NO_PLACE
    if (!groups.has(label)) groups.set(label, { key: label === NO_PLACE ? 'no-place' : `place:${label}`, label, photos: [] })
    groups.get(label).photos.push(p)
  }
  const list = [...groups.values()]
  return [...list.filter(g => g.label !== NO_PLACE), ...list.filter(g => g.label === NO_PLACE)]
}
