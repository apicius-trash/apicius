// Food map, phase F4 (docs/adr/0012 point 7): recipes for a photo's dish. Gemini with Google
// Search grounding finds recipe pages; the app shows up to 3 of them as Google returned them,
// with Google's Search Suggestions, and stores nothing. The person opens a page themselves and
// imports it by pasting its link (the existing link import); the app never fetches these links.
// Pure: used by the find-recipes Edge Function.

export const MAX_RECIPE_PAGES = 3
const MAX_SUGGESTIONS_HTML = 64_000

const oneLine = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v : '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)

/** The prompt: find full recipe pages for the dish (name, with cuisine and country when known). */
export function recipeSearchPrompt(dish: { name?: unknown; cuisine?: unknown; country?: unknown }): string {
  const name = oneLine(dish?.name, 80)
  const extra = [oneLine(dish?.cuisine, 40), oneLine(dish?.country, 60)].filter(Boolean).join(', ')
  return `Search the web for the 3 best full recipes (ingredients and steps) for the dish ${name}${extra ? ` (${extra})` : ''}. ` +
    'Prefer well-known recipe sites and authentic versions. Reply in one short sentence; the sources are what matters.'
}

type Candidate = { groundingMetadata?: { groundingChunks?: unknown[]; searchEntryPoint?: { renderedContent?: unknown } } } | null | undefined

/** Up to 3 pages, in Google's order: { title, url } with https links only, no repeats. */
export function recipePagesFrom(candidate: Candidate): { title: string; url: string }[] {
  const chunks = Array.isArray(candidate?.groundingMetadata?.groundingChunks) ? candidate!.groundingMetadata!.groundingChunks! : []
  const pages: { title: string; url: string }[] = []
  const seen = new Set<string>()
  for (const c of chunks) {
    const web = (c as { web?: { uri?: unknown; title?: unknown } })?.web
    const uri = typeof web?.uri === 'string' ? web.uri : ''
    let url: URL
    try { url = new URL(uri) } catch { continue }
    if (url.protocol !== 'https:' || seen.has(url.href)) continue
    seen.add(url.href)
    pages.push({ title: oneLine(web?.title, 120) || url.hostname, url: url.href })
    if (pages.length === MAX_RECIPE_PAGES) break
  }
  return pages
}

/** Google's Search Suggestions (HTML to show as is), or null. */
export function searchSuggestionsHtml(candidate: Candidate): string | null {
  const html = candidate?.groundingMetadata?.searchEntryPoint?.renderedContent
  return typeof html === 'string' && html.trim() && html.length <= MAX_SUGGESTIONS_HTML ? html : null
}
