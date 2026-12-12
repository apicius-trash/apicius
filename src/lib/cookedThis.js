// "I cooked this" (docs/adr/0022): the rules the button, its sheet and the "Cooked by" strip follow.
// The database enforces the same limits; these keep the screen honest before anything is sent.
import { COMMENT_MAX, checkComment, socialErrorMessage } from '@/lib/social'

export const COOK_LIMITS = { photosPerCook: 3, photosPerDay: 20 }

/** The UTC calendar day of a date or ISO string, as 'YYYY-MM-DD'; '' when it isn't a date. */
export function cookDay(value) {
  if (value == null) return ''
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
}

/** My Yes cook of this recipe answered today (UTC), or null. A second tap updates it rather than adding one. */
export function todaysCook(cooks, { recipeId, me, now = new Date() } = {}) {
  const today = cookDay(now)
  return (Array.isArray(cooks) ? cooks : []).find(c =>
    c.user_id === me && c.recipe_id === recipeId && c.status === 'yes' && cookDay(c.answered_at) === today,
  ) ?? null
}

/** How many more photos I can add: the cook's limit and the day's limit, never below zero. */
export function photoRoom({ onCook = 0, today = 0 } = {}) {
  return Math.max(0, Math.min(COOK_LIMITS.photosPerCook - onCook, COOK_LIMITS.photosPerDay - today))
}

/** The first image files that fit in `room`, and how many files were left out. */
export function pickPhotoFiles(files, room) {
  const list = Array.from(files ?? [])
  const images = list.filter(f => typeof f?.type === 'string' && f.type.startsWith('image/'))
  const picked = images.slice(0, Math.max(0, room))
  return { files: picked, skipped: list.length - picked.length }
}

/** → { ok: true, rating, comment } (rating and comment are null when left out) or { ok: false, message }. */
export function checkCookInput({ rating = null, comment = '' } = {}) {
  if (rating != null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) {
    return { ok: false, message: 'Pick 1 to 5 stars.' }
  }
  const text = typeof comment === 'string' ? comment.trim() : ''
  if (!text) return { ok: true, rating, comment: null }
  const checked = checkComment(text)
  if (!checked.ok) return { ok: false, message: checked.message }
  return { ok: true, rating, comment: checked.body }
}

/** What the toast says after saving. */
export function cookSavedMessage({ rating = null, photos = 0, again = false } = {}) {
  if (again) return 'Updated today’s cook.'
  let text = 'Logged: you cooked this'
  if (rating) text += ` and rated it ${rating} ${rating === 1 ? 'star' : 'stars'}`
  text += '.'
  if (photos > 0) {
    text += photos === 1
      ? ' Your photo shows to others once it is checked.'
      : ` Your ${photos} photos show to others once they are checked.`
  }
  return text
}

const COOK_ERRORS = {
  invalid_rating: 'Pick 1 to 5 stars.',
  cook_photo_limit: `A cook can have ${COOK_LIMITS.photosPerCook} photos.`,
  cook_photo_daily_limit: `You can add ${COOK_LIMITS.photosPerDay} photos a day. Try again tomorrow.`,
  not_found: 'That recipe is not available.',
  not_signed_in: 'Sign in again, then try once more.',
}

/** A readable message for an error from the cook functions (its message holds the code). */
export function cookErrorMessage(raw) {
  const text = typeof raw === 'string' ? raw : ''
  const code = Object.keys(COOK_ERRORS).find(c => new RegExp(`\\b${c}\\b`).test(text))
  return code ? COOK_ERRORS[code] : socialErrorMessage(raw)
}

// Photos of the result (step e) ------------------------------------------------------------

const SAFE = /^[A-Za-z0-9-]+$/

/** Storage paths for a photo and its thumbnail in the poster's folder of the cook-photos bucket. */
export function cookPhotoPaths(userId, id) {
  if (!SAFE.test(userId ?? '') || !SAFE.test(id ?? '')) throw new Error('invalid_path')
  return { photo: `${userId}/${id}.jpg`, thumb: `${userId}/${id}_t.jpg` }
}

/** The line above the strip on the recipe page. */
export function cookPhotosLabel(count) {
  return `${count} ${count === 1 ? 'photo' : 'photos'} from people who cooked this`
}

export function cookPhotoTitle(photo) {
  return photo.owner_name === 'You' ? 'Your photo' : `${photo.owner_name}\u2019s photo`
}

/**
 * Rows of recipe_cook_photos → the photos to show, newest first, with owner_name. Others' photos only once
 * checked; mine until an admin removes them (pending and held ones show with their status).
 */
export function cookPhotoList(rows, names, me) {
  return (Array.isArray(rows) ? rows : [])
    .filter(p => (p.owner_id === me ? p.check_status !== 'removed' : p.check_status === 'ok'))
    .map(p => ({ ...p, owner_name: p.owner_id === me ? 'You' : (names?.[p.owner_id] || 'A cook') }))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
}

/** Ids of my photos still waiting for their check: the app asks again for these. */
export function cookPhotosToCheck(photos, me) {
  if (!me) return []
  return (Array.isArray(photos) ? photos : []).filter(p => p.owner_id === me && p.check_status === 'pending').map(p => p.id)
}

export { COMMENT_MAX }
