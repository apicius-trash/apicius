// "Upload a cooking video" (docs/adr/0036): the pure steps of the upload screen — which type a file
// is, the recipe row to save, and the plain message for an upload error. No browser APIs.

import { checkVideoCreator, cleanCaption, videoStoragePath } from '../../supabase/functions/_shared/videoImport.ts'
import { ownCoverFile } from './recipeCover'

const TYPE_BY_EXTENSION = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
}
const SUPPORTED = Object.values(TYPE_BY_EXTENSION)

/** The video type of a chosen file: the browser's own when supported, else from the file name, else ''. */
export function videoTypeOf(file) {
  const type = typeof file?.type === 'string' ? file.type : ''
  if (SUPPORTED.includes(type)) return type
  const name = typeof file?.name === 'string' ? file.name : ''
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : ''
  return TYPE_BY_EXTENSION[ext] ?? ''
}

/** The recipe row's `filename` (shown while it is being read): "Cooking video - <file name>". */
export function videoFilename(name) {
  const clean = String(name ?? '').replace(/[^a-zA-Z0-9 \-_.]/g, '').trim()
  return clean ? `Cooking video - ${clean}` : 'Cooking video'
}

/**
 * Where the frame picker opens, in seconds: 85% of the way through (the finished dish is usually near
 * the end), at least half a second before the very end (often a fade or a logo). null when the length
 * could not be read, so the form shows no picker.
 */
export function defaultFrameTime(duration) {
  const length = Number(duration)
  if (!Number.isFinite(length) || length <= 0) return null
  return Math.max(0, Math.min(length * 0.85, length - 0.5))
}

/** A picked time kept inside the video: a number from 0 to its length; 0 for anything that is not a number. */
export function clampFrameTime(time, duration) {
  const t = typeof time === 'string' && time.trim() === '' ? NaN : Number(time)
  if (!Number.isFinite(t)) return 0
  const length = Number(duration)
  return Math.max(0, Number.isFinite(length) ? Math.min(t, length) : t)
}

/**
 * The pending recipe row for an uploaded video: { ok: true, row } or { ok: false, message }.
 * The creator and caption are checked and tidied here; the database checks the creator again.
 */
export function videoRecipeRow({ userId, recipeId, type, name, creator, caption, coverPath = null }) {
  const path = videoStoragePath(userId, recipeId, type)
  if (!path) return { ok: false, message: 'Use an MP4, MOV or WebM video.' }
  const who = checkVideoCreator(creator)
  if (!who.ok) return { ok: false, message: who.message }
  return {
    ok: true,
    row: {
      id: recipeId,
      uploaded_by: userId,
      filename: videoFilename(name),
      from_video: true,
      video_path: path,
      video_creator: who.creator,
      video_caption: cleanCaption(caption),
      // The still picked as the cover (uploaded first); only ever from the uploader's own covers folder.
      ...(ownCoverFile(coverPath, userId) ? { cover_path: coverPath } : {}),
      status: 'pending',
    },
  }
}

/** A plain message for an error from the upload or the insert. */
export function videoUploadMessage(message) {
  const text = String(message ?? '')
  if (/video import limit/i.test(text)) return 'You have added 5 videos today. Try again tomorrow.'
  if (/rate limit/i.test(text)) return 'You have added 20 recipes in the last hour. Try again a bit later.'
  if (/maximum allowed size|too large/i.test(text)) return 'That video is over 50 MB. Trim it or save a shorter one.'
  return `Could not add the video: ${text || 'try again'}`
}
