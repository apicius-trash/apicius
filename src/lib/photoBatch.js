// Upload review for photos without a place: group them by day, select several, and act on the
// selection. Pure; the screen is FoodPhotosCard. Tested in src/tests/photoBatch.test.js.
//
// An item is { id, exif: { takenOn: 'YYYY-MM-DD' | null }, place, fromPhoto, ... }.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayLabel(day) {
  const [y, m, d] = day.split('-')
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`
}

/** [{ key, label, items }]: one group per day taken, oldest first; photos with no date last. */
export function groupByDay(items) {
  if (!Array.isArray(items)) return []
  const byDay = new Map()
  for (const item of items) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(item?.exif?.takenOn ?? '') ? item.exif.takenOn : 'unknown'
    if (!byDay.has(day)) byDay.set(day, [])
    byDay.get(day).push(item)
  }
  const days = [...byDay.keys()].filter(k => k !== 'unknown').sort()
  if (byDay.has('unknown')) days.push('unknown')
  return days.map(key => ({ key, label: key === 'unknown' ? 'Unknown date' : dayLabel(key), items: byDay.get(key) }))
}

/** A new set: these ids selected when not all of them are yet, otherwise deselected. */
export function toggleIds(selected, ids) {
  const next = new Set(selected)
  if (ids.every(id => next.has(id))) ids.forEach(id => next.delete(id))
  else ids.forEach(id => next.add(id))
  return next
}

/** The selected photos get this place (null removes it); a place read from the photo is never replaced. */
export function placeForSelected(items, selected, place) {
  return items.map(i => (selected.has(i.id) && !i.fromPhoto ? { ...i, place } : i))
}

/** The batch without the selected photos. */
export function dropSelected(items, selected) {
  return items.filter(i => !selected.has(i.id))
}

/** The batch without any photo that has no place. */
export function dropWithoutPlace(items) {
  return items.filter(i => Boolean(i.place))
}
