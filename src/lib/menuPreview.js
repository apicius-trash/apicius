// Previews of a menu link in chat apps (docs/adr/0032, decision 9): the page tags and the collage of dish photos.
// Pure, and no '@/' imports, because the Vercel functions that serve the page and the image use it too.
import { escapeHtml, previewName } from './linkPreview.js'

export const COLLAGE = { width: 1200, height: 630 }
const MAX_PHOTOS = 4
const DEFAULT_DESCRIPTION = 'A menu shared on Apicius'

// The order courses go in on a meal (the same as MEAL_ORDER in src/lib/menus.js, which this file cannot import).
const MEAL_ORDER = ['Breakfast', 'Drinks', 'Starters', 'Soups', 'Mains', 'Sides', 'Sauces', 'Desserts', 'Baked goods', 'Other']

/** "6 recipes · serves 8" from the public view of a menu. */
export function menuPreviewDescription(menu) {
  const count = menu?.items?.length ?? 0
  if (count === 0) return DEFAULT_DESCRIPTION
  const parts = [`${count} ${count === 1 ? 'recipe' : 'recipes'}`]
  if (menu.guests > 0) parts.push(`serves ${menu.guests}`)
  return parts.join(' · ')
}

/**
 * The head tags for a menu link's preview, from the public view of the menu. The image is always our own address
 * (/m/<token>/image), never a cover's signed link, and only when at least one recipe has a photo. The note is not used.
 */
export function menuPreviewTags(menu, origin, token) {
  const base = String(origin ?? '').replace(/\/+$/, '')
  const url = `${base}/m/${token}`
  const name = escapeHtml(previewName(menu?.name))
  const description = escapeHtml(menuPreviewDescription(menu))
  const hasImage = (menu?.items ?? []).some(item => item?.cover_url)
  const tags = [
    `<title>${name}</title>`,
    `<meta name="description" content="${description}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Apicius" />',
    `<meta property="og:title" content="${name}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
  ]
  if (hasImage) {
    tags.push(
      `<meta property="og:image" content="${escapeHtml(`${url}/image`)}" />`,
      `<meta property="og:image:width" content="${COLLAGE.width}" />`,
      `<meta property="og:image:height" content="${COLLAGE.height}" />`,
    )
  }
  tags.push(`<meta name="twitter:card" content="${hasImage ? 'summary_large_image' : 'summary'}" />`)
  return tags.join('\n')
}

/** Up to four recipes with a photo: the first of each course in meal order, then the rest in menu order. */
export function collagePicks(items) {
  const withPhoto = (items ?? []).filter(item => item?.cover_url)
  const courseOf = (item) => (MEAL_ORDER.includes(item.course) ? item.course : 'Other')
  const firsts = MEAL_ORDER
    .map(course => withPhoto.find(item => courseOf(item) === course))
    .filter(Boolean)
  const rest = withPhoto.filter(item => !firsts.includes(item))
  return [...firsts, ...rest].slice(0, MAX_PHOTOS)
}

/** Where each photo goes in the 1200 × 630 picture: 1 whole, 2 side by side, 3 (one large, two small), 4 in a grid. */
export function collageLayout(count) {
  const n = Math.min(Math.max(Math.floor(count) || 0, 0), MAX_PHOTOS)
  const { width: W, height: H } = COLLAGE
  const half = W / 2
  switch (n) {
    case 0: return []
    case 1: return [{ x: 0, y: 0, w: W, h: H }]
    case 2: return [{ x: 0, y: 0, w: half, h: H }, { x: half, y: 0, w: half, h: H }]
    case 3: return [{ x: 0, y: 0, w: half, h: H }, { x: half, y: 0, w: half, h: H / 2 }, { x: half, y: H / 2, w: half, h: H / 2 }]
    default: return [
      { x: 0, y: 0, w: half, h: H / 2 }, { x: half, y: 0, w: half, h: H / 2 },
      { x: 0, y: H / 2, w: half, h: H / 2 }, { x: half, y: H / 2, w: half, h: H / 2 },
    ]
  }
}
