// Cookbook photos (docs/adr/0013): the pure parts shared by the app (upload screen, recipe
// view) and parse-recipe. No network, no storage.

import { cleanText, isPlainText, tidyTyped } from './recipeOutput.ts'

/** Photos one cookbook recipe can have (ADR 0013 point 1). */
export const MAX_COOKBOOK_PHOTOS = 4

const SAFE_ID = /^[A-Za-z0-9-]+$/

/** Storage paths (recipe-pdfs bucket) for a recipe's page photos, in reading order: pages/<uploader>/<recipe>/<n>.jpg. */
export function cookbookPhotoPaths(userId: string, recipeId: string, count: number): string[] {
  if (!SAFE_ID.test(userId ?? '') || !SAFE_ID.test(recipeId ?? '')) throw new Error('invalid_path')
  if (!Number.isInteger(count) || count < 1 || count > MAX_COOKBOOK_PHOTOS) throw new Error('invalid_count')
  return Array.from({ length: count }, (_, i) => `pages/${userId}/${recipeId}/${i + 1}.jpg`)
}

/** What parse-recipe tells Gemini before the usual extraction prompt, for photos of cookbook pages. */
export function cookbookPromptPrefix(count: number): string {
  const photos = count === 1 ? '1 photo' : `${count} photos`
  return `This recipe comes from ${photos} of cookbook pages, not a PDF, in reading order (the recipe may continue from one photo to the next). Wherever the instructions below say "the PDF" or "the card", read "the cookbook pages". Use only this recipe: ignore other recipes, page headers and footers, and text on the facing page that belongs to another recipe.

Also add two more fields to the JSON:
"cookbook_title": the cookbook's title if it is printed on the pages (often in a page header or footer), copied as written; null if it is not shown — never guess it from the recipe.
"cookbook_page": the page number where the recipe starts if it is printed, as text (for example "189"); null if not shown.

`
}

const PLACEHOLDER = /^(null|none|unknown|n\/a|-)$/i
const PAGE = /^[0-9ivxlcdm]{1,6}([–-][0-9ivxlcdm]{1,6})?$/i

// Typed or pasted text: invisible characters dropped silently (docs/adr/0016).
const tidy = (v: unknown): string => (typeof v === 'string' ? tidyTyped(v) : '')

/** The book and page Gemini read, cleaned: { title, page }, each null when missing or not sensible. */
export function cleanCookbookSource(raw: unknown): { title: string | null; page: string | null } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  // Gemini reads the title off the photos, so it is cleaned like all recipe text (docs/adr/0016).
  const title = cleanText(r.cookbook_title) ?? ''
  const pageRaw = typeof r.cookbook_page === 'number' && Number.isInteger(r.cookbook_page) && r.cookbook_page > 0
    ? String(r.cookbook_page)
    : tidy(r.cookbook_page)
  return {
    title: title && !PLACEHOLDER.test(title) && title.length <= 120 ? title : null,
    page: pageRaw && pageRaw.length <= 10 && PAGE.test(pageRaw) ? pageRaw : null,
  }
}

/** A JPEG file starts with FF D8 FF. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

/** "From: <title>, p. <page>" for the recipe view, or null when neither is known. */
export function cookbookSourceLabel(title: string | null, page: string | null): string | null {
  if (!title && !page) return null
  const p = page ? `, p. ${page}` : ''
  return title ? `From: ${title}${p}` : `From a cookbook${p}`
}

/**
 * The book and page the uploader typed (C3), tidied: { ok: true, title, page } with empty
 * values as null (clearing them), or { ok: false, message }. The database checks the same.
 */
export function checkCookbookSourceEdit(title: unknown, page: unknown):
  { ok: true; title: string | null; page: string | null } | { ok: false; message: string } {
  const t = tidy(title)
  const p = tidy(page)
  if (t.length > 120) return { ok: false, message: 'Keep the book title under 120 characters.' }
  if (!isPlainText(t)) return { ok: false, message: 'Remove links and code from the book title.' }
  if (p && (p.length > 10 || !PAGE.test(p))) return { ok: false, message: 'Use a page number, like 189 or 42–43.' }
  return { ok: true, title: t || null, page: p || null }
}
