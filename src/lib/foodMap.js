// Food map, phase F2 (docs/adr/0012): which photos the map shows and how they become points.
// Pure: no map library, no network. Photos are food_photos rows the viewer may see (RLS).

const round5 = (n) => Math.round(n * 1e5) / 1e5 + 0

/** Filter choices: everyone, mine, friends' photos, then each of my groups by name. */
export function mapFilterOptions(groups = []) {
  return [
    { value: 'all', label: 'Everyone' },
    { value: 'mine', label: 'Mine' },
    { value: 'friends', label: 'Friends' },
    ...[...groups].sort((a, b) => a.name.localeCompare(b.name)).map(g => ({ value: `group:${g.id}`, label: g.name })),
  ]
}

const hasPlace = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon)

/** Photos with a place, for one filter: 'all' | 'mine' | 'friends' | 'group:<id>'. */
export function filterMapPhotos(photos, filter, me) {
  const list = (photos ?? []).filter(hasPlace)
  if (filter === 'mine') return list.filter(p => p.owner_id === me)
  if (filter === 'friends') return list.filter(p => p.owner_id !== me)
  if (typeof filter === 'string' && filter.startsWith('group:')) {
    const id = filter.slice(6)
    return list.filter(p => p.visibility === 'group' && p.group_id === id)
  }
  return list
}

/** The key of a photo's place (photos in the same city share the city's coordinates). */
export const placeKey = (p) => `${round5(p.lat)},${round5(p.lon)}`

/** GeoJSON for the map: one point per place, with how many photos are there and its name. */
export function placePoints(photos) {
  const byPlace = new Map()
  for (const p of photos ?? []) {
    if (!hasPlace(p)) continue
    const key = placeKey(p)
    const at = byPlace.get(key)
    if (at) at.properties.count++
    else byPlace.set(key, {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [round5(p.lon), round5(p.lat)] },
      properties: { key, count: 1, label: p.place_name ?? '' },
    })
  }
  return { type: 'FeatureCollection', features: [...byPlace.values()] }
}

/** The photos at one place, newest first. */
export function photosAt(photos, key) {
  return (photos ?? []).filter(p => hasPlace(p) && placeKey(p) === key)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
}

/** [[west, south], [east, north]] around the photos (half a degree around a single place), or null. */
export function mapBounds(photos) {
  const list = (photos ?? []).filter(hasPlace)
  if (!list.length) return null
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  for (const p of list) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat) }
  if (w === e && s === n) return [[round5(w - 0.5), round5(s - 0.5)], [round5(e + 0.5), round5(n + 0.5)]]
  return [[round5(w), round5(s)], [round5(e), round5(n)]]
}
