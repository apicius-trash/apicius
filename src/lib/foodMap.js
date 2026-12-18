// Food map, phase F2 (docs/adr/0012): which photos the map shows and how they become points.
// Pure: no map library, no network. Photos are food_photos rows the viewer may see (RLS).

import { dishesTitle } from './foodDishes'

const round5 = (n) => Math.round(n * 1e5) / 1e5 + 0

/**
 * Filter choices: everyone, mine, friends' photos, each of my groups by name, then each person
 * with photos on the map ("Photos by Ann", 4 Dec 2026; people from mapPeople()).
 */
export function mapFilterOptions(groups = [], people = []) {
  return [
    { value: 'all', label: 'Everyone' },
    { value: 'mine', label: 'Mine' },
    { value: 'friends', label: 'Friends' },
    ...[...groups].sort((a, b) => a.name.localeCompare(b.name)).map(g => ({ value: `group:${g.id}`, label: g.name })),
    ...people.map(p => ({ value: `person:${p.id}`, label: `Photos by ${p.name}` })),
  ]
}

const hasPlace = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon)

/** The other people with photos on the map (only photos with a place), by name, once each. */
export function mapPeople(photos, me) {
  const byId = new Map()
  for (const p of photos ?? []) {
    if (!hasPlace(p) || p.owner_id === me || byId.has(p.owner_id)) continue
    byId.set(p.owner_id, { id: p.owner_id, name: p.owner_name || 'A friend' })
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Photos with a place, for one filter: 'all' | 'mine' | 'friends' | 'group:<id>' | 'person:<id>'. `groups` (with members) lets a group show its members' photos. */
export function filterMapPhotos(photos, filter, me, groups = []) {
  const list = (photos ?? []).filter(hasPlace)
  if (filter === 'mine') return list.filter(p => p.owner_id === me)
  if (filter === 'friends') return list.filter(p => p.owner_id !== me)
  if (typeof filter === 'string' && filter.startsWith('person:')) {
    const id = filter.slice(7)
    return list.filter(p => p.owner_id === id)
  }
  if (typeof filter === 'string' && filter.startsWith('group:')) {
    const id = filter.slice(6)
    // Photos by any member of the group (12 Dec 2026), plus photos shared with it by someone who has left.
    const members = new Set((groups ?? []).find(g => g.id === id)?.members?.map(m => m.user_id) ?? [])
    return list.filter(p => members.has(p.owner_id) || (p.visibility === 'group' && p.group_id === id))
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

/**
 * Map gestures (bug 6 Dec 2026): on touch screens the full-height map caught every swipe, so the
 * photos below couldn't be reached. There, one finger scrolls the page and two fingers move the
 * map (MapLibre's cooperative gestures, with its hint). Computers keep the normal gestures.
 */
export function mapGestures({ touch = false } = {}) {
  return { cooperativeGestures: Boolean(touch) }
}

/** The newest photos from other people (friends and groups), for the Social tab; not mine. */
export function newFromFriends(photos, me, limit = 3) {
  return (photos ?? [])
    .filter(p => hasPlace(p) && p.owner_id !== me)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limit)
}

/** A photo's lines in a list: the dish (else the place) as the title, then who, where and when. */
export function latestPhotoLines(p) {
  const dishes = dishesTitle(p)
  const title = dishes || p.place_name || 'Food photo'
  const detail = [p.owner_name, dishes ? p.place_name : null, p.taken_on].filter(Boolean).join(' · ')
  return { title, detail }
}

/** "142 photos from 9 people", counting photos with a place; '' when there are none. */
export function mapSummaryText(photos) {
  const list = (photos ?? []).filter(hasPlace)
  if (!list.length) return ''
  const people = new Set(list.map(p => p.owner_id)).size
  return `${list.length} ${list.length === 1 ? 'photo' : 'photos'} from ${people} ${people === 1 ? 'person' : 'people'}`
}


/** "Viewed by 3 people" for a photo's view count; '' for none or an unknown count. */
export function viewCountText(count) {
  if (!Number.isFinite(count) || count < 1) return ''
  return `Viewed by ${count} ${count === 1 ? 'person' : 'people'}`
}

/** Whether opening this photo should record a view: someone else's photo, and I am known. */
export function shouldRecordView(photo, me) {
  return Boolean(photo && me && photo.owner_id !== me)
}

/** What the owner is told about a photo that others can't see yet (ADR 0017 step e); '' once checked. */
export function photoCheckText(photo) {
  if (photo?.check_status === 'pending') return 'Checking this photo. Only you can see it until then.'
  if (photo?.check_status === 'removed') return 'Removed: it broke the terms of use.'
  if (photo?.check_status === 'held') return 'Under review. Only you and the admins can see it.'
  return ''
}

/** Ids of my own photos still waiting for their check, oldest first: the app asks again for these. */
export function photosToCheck(photos, me) {
  if (!Array.isArray(photos) || !me) return []
  return photos
    .filter(p => p.owner_id === me && p.check_status === 'pending')
    .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))
    .map(p => p.id)
}

// The People tick list on the food map (decided 11 Dec 2026). `hidden` is a Set of owner ids that are
// unticked; an empty set means everyone is ticked, so new friends appear ticked.

/** Everyone who can be ticked: me first, then every friend and anyone else with a photo on the map, by name. */
export function mapTickList(friends, photos, me) {
  const byId = new Map()
  for (const f of friends ?? []) {
    if (!f?.id || f.id === me || byId.has(f.id)) continue
    byId.set(f.id, { id: f.id, name: f.display_name || 'A friend' })
  }
  for (const p of photos ?? []) {
    if (!hasPlace(p) || p.owner_id === me || byId.has(p.owner_id)) continue
    byId.set(p.owner_id, { id: p.owner_id, name: p.owner_name || 'A friend' })
  }
  const others = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
  return [{ id: me, name: 'Me' }, ...others]
}

/** The photos whose owner is ticked (not in `hidden`). */
export function hideOwners(photos, hidden) {
  const list = photos ?? []
  return hidden && hidden.size > 0 ? list.filter(p => !hidden.has(p.owner_id)) : list
}

/** A new set with `id` added when it was ticked, removed when it was unticked. */
export function togglePerson(hidden, id) {
  const next = new Set(hidden)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** The hidden set for "Only me": everyone in the list except me. */
export function onlyMe(list, me) {
  return new Set((list ?? []).filter(p => p.id !== me).map(p => p.id))
}

/** The tick list button's text: Everyone, Only me, No one, or "3 of 5 people". */
export function peopleSummary(list, hidden, me) {
  const people = list ?? []
  const shown = people.filter(p => !hidden?.has(p.id))
  if (shown.length === people.length) return 'Everyone'
  if (shown.length === 0) return 'No one'
  if (shown.length === 1 && shown[0].id === me) return 'Only me'
  return `${shown.length} of ${people.length} people`
}
