// Importing a recipe from a link when our own fetch of the page is refused (docs/adr/0009):
// Gemini is asked to read the page itself. Sites with a paywall or bot protection can refuse
// Gemini too, and then it may write a plausible recipe from the link's wording alone. These
// helpers keep such a reply from being saved. Pure: no I/O.

// Added to the prompt when Gemini reads the link itself.
export const UNREAD_PAGE_RULE =
  'If you cannot open the page, or it does not show the full recipe (for example it is behind a paywall or a login), do not invent a recipe from the link or the title. ' +
  'Return {"unreadable": true} and nothing else.\n\n'

// Gemini lists every page its link reader tried, with how each went. The key spelling differs
// between the REST reply (camelCase) and some client libraries (snake_case): accept both.
type UrlMeta = { urlRetrievalStatus?: unknown; url_retrieval_status?: unknown }

// True when Gemini really retrieved at least one page for this reply (first candidate only).
export function pageWasRead(result: unknown): boolean {
  const candidate = (result as { candidates?: Record<string, unknown>[] } | null | undefined)?.candidates?.[0]
  if (!candidate) return false
  const meta = (candidate.urlContextMetadata ?? candidate.url_context_metadata) as
    | { urlMetadata?: UrlMeta[]; url_metadata?: UrlMeta[] }
    | undefined
  const pages = meta?.urlMetadata ?? meta?.url_metadata
  if (!Array.isArray(pages)) return false
  return pages.some((page) => (page?.urlRetrievalStatus ?? page?.url_retrieval_status) === 'URL_RETRIEVAL_STATUS_SUCCESS')
}
