// "Upload a cooking video" (docs/adr/0036): the pure steps of the upload screen — which type a file
// is, the recipe row to save, and the plain message for an upload error. No browser APIs.

import { checkVideoCreator, cleanCaption, videoStoragePath } from '../../supabase/functions/_shared/videoImport.ts'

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
 * The pending recipe row for an uploaded video: { ok: true, row } or { ok: false, message }.
 * The creator and caption are checked and tidied here; the database checks the creator again.
 */
export function videoRecipeRow({ userId, recipeId, type, name, creator, caption }) {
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
