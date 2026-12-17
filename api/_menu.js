// Reads a menu link through the public shared-menu Edge Function only: no database access and no secrets here
// (docs/adr/0032, decision 9). Files starting with _ in api/ are not served as functions.

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON

/** The public view of the menu behind a link token ({ name, guests, items }), or null (wrong, ended, limited, any failure). */
export async function publicMenu(token) {
  if (!SUPABASE_URL || !SUPABASE_ANON) return null
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/shared-menu`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON },
      body: JSON.stringify({ token, purpose: 'preview' }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) { await res.body?.cancel(); return null }
    const data = await res.json()
    return data?.state === 'ok' ? data.menu : null
  } catch {
    return null
  }
}
