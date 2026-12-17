// Previews of a share link in chat apps (docs/adr/0032): the page tags that WhatsApp, iMessage and Slack read to
// show a recipe's name and photo. Pure, and no '@/' imports, because the Vercel function that serves the page uses it too.

const NAME_MAX = 90
const DEFAULT_DESCRIPTION = 'A recipe shared on Apicius'
const TOKEN = /^[0-9a-f]{64}$/

/** A link token: 64 lowercase hex characters (the same rule as supabase/functions/_shared/sharedRecipe.ts). */
export function isShareToken(value) {
  return typeof value === 'string' && TOKEN.test(value)
}

/** Text that is safe inside an HTML attribute or element. */
export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** The recipe's name for a preview: one line, at most 90 characters, "Apicius" when there is none. */
export function previewName(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return 'Apicius'
  return clean.length > NAME_MAX ? `${clean.slice(0, NAME_MAX - 1).trimEnd()}…` : clean
}

/** "Serves 4 · 10 min prep · 20 min cooking", leaving out what is missing. */
export function previewDescription(recipe) {
  const parts = []
  if (recipe?.servings > 0) parts.push(`Serves ${recipe.servings}`)
  if (recipe?.prep_time_minutes > 0) parts.push(`${recipe.prep_time_minutes} min prep`)
  if (recipe?.cook_time_minutes > 0) parts.push(`${recipe.cook_time_minutes} min cooking`)
  return parts.length > 0 ? parts.join(' · ') : DEFAULT_DESCRIPTION
}

/**
 * The head tags for a link's preview, from the public view of the recipe. The image is always our own address
 * (/r/<token>/image), never the cover's signed link, and only when the recipe has a cover.
 */
export function previewTags(recipe, origin, token) {
  const base = String(origin ?? '').replace(/\/+$/, '')
  const url = `${base}/r/${token}`
  const name = escapeHtml(previewName(recipe?.name))
  const description = escapeHtml(previewDescription(recipe))
  const hasImage = Boolean(recipe?.cover_url)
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
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
    )
  }
  tags.push(`<meta name="twitter:card" content="${hasImage ? 'summary_large_image' : 'summary'}" />`)
  return tags.join('\n')
}

/** The built index.html with its title and description replaced and the preview tags added to the head. */
export function withPreview(html, tags) {
  if (!html.includes('</head>')) return html
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/i, '')
    .replace('</head>', () => `${tags}\n</head>`)
}
