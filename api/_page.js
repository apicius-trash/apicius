// The app's own built index.html, shared by the page functions (docs/adr/0032). It belongs to this deployment,
// so it can be kept for a few minutes. Files starting with _ in api/ are not served as functions.
const PAGE_TTL_MS = 5 * 60 * 1000
let page = { html: null, at: 0 }

/** The built index.html of this deployment, or null when it cannot be loaded. */
export async function loadPage(origin) {
  if (page.html && Date.now() - page.at < PAGE_TTL_MS) return page.html
  try {
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
    const res = await fetch(`${origin}/index.html`, {
      headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {},
      signal: AbortSignal.timeout(5000),
    })
    const html = res.ok ? await res.text() : ''
    if (!html.includes('id="root"')) return null
    page = { html, at: Date.now() }
    return html
  } catch {
    return null
  }
}
