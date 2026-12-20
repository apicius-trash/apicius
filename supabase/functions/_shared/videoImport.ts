// Recipes from an uploaded cooking video (docs/adr/0036): the pure parts shared by the app
// (upload screen, recipe view) and parse-recipe. No network, no storage.

import { isPlainText, tidyTyped } from './recipeOutput.ts'

/** The longest video, in seconds (ADR 0036 point 2). The browser reads it from the file. */
export const VIDEO_MAX_SECONDS = 120
/** The biggest video file. The bucket enforces the same limit. */
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024
/** Video imports one person can start a day (ADR 0036 point 4). */
export const VIDEO_IMPORTS_PER_DAY = 5
/** The longest caption sent to Gemini, in characters. */
export const CAPTION_MAX = 2000
/** The longest creator name or handle. */
export const CREATOR_MAX = 80

const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
}

const SAFE_ID = /^[A-Za-z0-9-]+$/

/**
 * Whether a chosen video may be uploaded: { type, size (bytes), duration (seconds) }, as the
 * browser reads them. Returns { ok: true } or { ok: false, message }.
 */
export function checkVideoFile(file: { type?: unknown; size?: unknown; duration?: unknown } | null | undefined):
  { ok: true } | { ok: false; message: string } {
  const type = typeof file?.type === 'string' ? file.type : ''
  const size = Number(file?.size)
  const duration = Number(file?.duration)
  if (!EXTENSIONS[type]) return { ok: false, message: 'Use an MP4, MOV or WebM video.' }
  if (!(size > 0)) return { ok: false, message: 'That video file is empty.' }
  if (size > VIDEO_MAX_BYTES) return { ok: false, message: 'That video is over 50 MB. Trim it or save a shorter one.' }
  if (!Number.isFinite(duration) || duration <= 0) {
    return { ok: false, message: 'Could not read that video. Try saving it again as an MP4.' }
  }
  if (duration > VIDEO_MAX_SECONDS) {
    return { ok: false, message: 'That video is longer than 2 minutes. Trim it or save a shorter one.' }
  }
  return { ok: true }
}

/** Storage path (recipe-videos bucket) of a recipe's video: <uploader>/<recipe>.<ext>, or null for an unsupported type or unsafe id. */
export function videoStoragePath(userId: string, recipeId: string, type: string): string | null {
  const ext = EXTENSIONS[type]
  if (!ext || !SAFE_ID.test(userId ?? '') || !SAFE_ID.test(recipeId ?? '')) return null
  return `${userId}/${recipeId}.${ext}`
}

/**
 * The creator's name or handle the uploader typed, tidied: { ok: true, creator } (empty is null),
 * or { ok: false, message }. Plain text only (docs/adr/0016): a link is refused. The database checks the same.
 */
export function checkVideoCreator(raw: unknown):
  { ok: true; creator: string | null } | { ok: false; message: string } {
  const creator = tidyTyped(raw)
  if (creator.length > CREATOR_MAX) return { ok: false, message: 'Keep the creator name under 80 characters.' }
  if (!isPlainText(creator)) {
    return { ok: false, message: 'Remove links and code from the creator name. Use a name or a handle like @nina.cooks.' }
  }
  return { ok: true, creator: creator || null }
}

// Control and invisible characters, but not the tab or the line break.
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g

/**
 * The post's caption for Gemini: hidden characters dropped, line breaks kept (ingredients are often
 * one to a line), long runs of blank lines squeezed, cut at CAPTION_MAX; null when nothing is left.
 * Links stay: the caption is read for the one call and never stored.
 */
export function cleanCaption(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(HIDDEN, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, CAPTION_MAX)
    .trim()
  return text || null
}

/** "Video by <creator>" for the recipe view, or null without a creator. */
export function videoCreatorLabel(creator: string | null | undefined): string | null {
  return creator ? `Video by ${creator}` : null
}

/** An amount's text with ~ in front when the amount is only a guess from what the video shows. */
export function estimateText(text: string | null | undefined, estimated: boolean | null | undefined): string {
  if (!text) return ''
  return estimated && !text.startsWith('~') ? `~${text}` : text
}
