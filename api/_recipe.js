// Shared by the two preview functions (docs/adr/0032). Files starting with _ in api/ are not served as functions.
// Reads a link through the public shared-recipe Edge Function only: no database access and no secrets here.

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON

/** The public view of the recipe behind a link token, or null (wrong, ended, limited, or any failure). */
export async function publicRecipe(token) {
  if (!SUPABASE_URL || !SUPABASE_ANON) return null
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/shared-recipe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON },
      body: JSON.stringify({ token, purpose: 'preview' }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) { await res.body?.cancel(); return null }
    const data = await res.json()
    return data?.state === 'ok' ? data.recipe : null
  } catch {
    return null
  }
}

/** Only our own storage may be fetched for the image, whatever the view says. */
export function isOurStorage(url) {
  try { return new URL(url).origin === new URL(SUPABASE_URL).origin } catch { return false }
}
