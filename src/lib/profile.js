// Profile pages (docs/adr/0021): what a person's page shows. Everything here works on rows the viewer's own
// login could already read (row level security decides which rows exist); these functions only pick,
// order and count them. Pure; tested in src/tests/profile.test.js.
import { sortPhotos } from '@/lib/photoSort'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The address of a person's page, or null when the value is not an id (so a name never links somewhere wrong). */
export function profileLink(id) {
  return typeof id === 'string' && ID.test(id) ? `/people/${id}` : null
}

/** "Member since December 2026", or '' when the date is missing or unreadable. */
export function memberSinceText(createdAt) {
  const ms = Date.parse(createdAt)
  if (Number.isNaN(ms)) return ''
  const date = new Date(ms)
  return `Member since ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

/** The person's ready uploads, newest first. Edited copies are not uploads and never listed. */
export function uploadedRecipes(recipes, personId) {
  return (recipes ?? [])
    .filter(r => r.uploaded_by === personId && r.status === 'ready' && !r.is_copy)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
}

/** The person's food photos that passed the safety check, newest first. */
export function shownPhotos(photos, personId) {
  return sortPhotos((photos ?? []).filter(p => p.owner_id === personId && p.check_status === 'ok'), 'newest')
}

/** [{ name, count }]: places with their number of photos, most photos first, then A-Z. Case and spaces ignored. */
export function photoPlaces(photos) {
  const places = new Map()
  for (const photo of photos ?? []) {
    const name = typeof photo?.place_name === 'string' ? photo.place_name.trim() : ''
    if (!name) continue
    const key = name.toLowerCase()
    const entry = places.get(key)
    if (entry) entry.count += 1
    else places.set(key, { name, count: 1 })
  }
  return [...places.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** The person's recent comments that are not hidden, newest first (10 by default). */
export function recentComments(comments, personId, limit = 10) {
  return (comments ?? [])
    .filter(c => c.author === personId && !c.hidden_at)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limit)
}

/** The three numbers at the top of a page: recipes, photos and places, of what the viewer can see. */
export function profileSummary({ recipes, photos } = {}) {
  return { recipes: (recipes ?? []).length, photos: (photos ?? []).length, places: photoPlaces(photos).length }
}

const OWN_EMPTY = {
  recipes: "You haven't added any recipes yet.",
  photos: "You haven't added any food photos yet.",
  comments: "You haven't commented on any recipes yet.",
}

/** What an empty list says: your own page speaks to you; on others' pages only that nothing is visible to you. */
export function profileEmptyText(section, { isMe = false } = {}) {
  return isMe ? (OWN_EMPTY[section] ?? 'Nothing here yet.') : 'Nothing here that you can see yet.'
}
