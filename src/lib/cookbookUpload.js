// Cookbook photos, phase C2 (docs/adr/0013): the pure steps of the upload screen —
// ordering the photos, the cover crop, and the recipe row's file name. No browser APIs.

/** A copy of the list with the item at `from` moved to `to`; unchanged when `to` is past either end. */
export function moveItem(list, from, to) {
  if (to < 0 || to >= list.length || from < 0 || from >= list.length) return [...list]
  const out = [...list]
  const [item] = out.splice(from, 1)
  out.splice(to, 0, item)
  return out
}

const COVER_RATIO = 4 / 3
const round = Math.round

/** The cover box to start with: 4:3, centred, 80% of the photo's width (or as much as fits). */
export function defaultCrop({ width, height }) {
  let w = width * 0.8
  let h = w / COVER_RATIO
  if (h > height * 0.8) { h = height * 0.8; w = h * COVER_RATIO }
  return { x: round((width - w) / 2), y: round((height - h) / 2), width: round(w), height: round(h) }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/**
 * A drag from `a` to `b` on the photo as shown (CSS pixels) → the box on the real photo, kept
 * inside it. Null when the box is under 5% of the photo in either direction (a tap).
 */
export function dragToCrop(a, b, shown, natural) {
  const sx = natural.width / shown.width
  const sy = natural.height / shown.height
  const x1 = clamp(Math.min(a.x, b.x), 0, shown.width) * sx
  const x2 = clamp(Math.max(a.x, b.x), 0, shown.width) * sx
  const y1 = clamp(Math.min(a.y, b.y), 0, shown.height) * sy
  const y2 = clamp(Math.max(a.y, b.y), 0, shown.height) * sy
  if (x2 - x1 < natural.width * 0.05 || y2 - y1 < natural.height * 0.05) return null
  return { x: round(x1), y: round(y1), width: round(x2 - x1), height: round(y2 - y1) }
}

const MAX_COVER_WIDTH = 1200

/** Size of the cover file for a crop: at most 1200 px wide, same shape, never enlarged. */
export function cropOutputSize({ width, height }) {
  const scale = Math.min(1, MAX_COVER_WIDTH / width)
  return { width: round(width * scale), height: round(height * scale) }
}

/** The recipe row's `filename` (shown while it is being read): "Cookbook photos - <first photo>". */
export function cookbookFilename(names) {
  const first = String(names?.[0] ?? '').replace(/[^a-zA-Z0-9 \-_.]/g, '').trim()
  return first ? `Cookbook photos - ${first}` : 'Cookbook photos'
}
