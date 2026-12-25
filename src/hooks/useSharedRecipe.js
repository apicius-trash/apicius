import { useEffect, useState } from 'react'

// The public link page's data (docs/adr/0020): two Edge Functions that need no login.
const FUNCTIONS = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`

export async function post(name, body) {
  const res = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON },
    body: JSON.stringify(body),
  })
  let data = null
  try { data = await res.json() } catch { /* no body */ }
  return { status: res.status, data }
}

/** Loads the recipe for a link. state: 'loading' | 'ok' | 'unavailable' | 'error'. */
export function useSharedRecipe(token) {
  const [result, setResult] = useState({ state: 'loading', recipe: null, daysLeft: 0 })

  useEffect(() => {
    let cancelled = false
    setResult({ state: 'loading', recipe: null, daysLeft: 0 })
    post('shared-recipe', { token })
      .then(({ status, data }) => {
        if (cancelled) return
        if (status === 200 && data?.state === 'ok') setResult({ state: 'ok', recipe: data.recipe, sharedBy: data.shared_by ?? null, daysLeft: data.days_left })
        else if (status === 404 || status === 429) setResult({ state: status === 429 ? 'error' : 'unavailable', recipe: null, daysLeft: 0 })
        else setResult({ state: 'error', recipe: null, daysLeft: 0 })
      })
      .catch(() => { if (!cancelled) setResult({ state: 'error', recipe: null, daysLeft: 0 }) })
    return () => { cancelled = true }
  }, [token])

  return result
}

/** Asks for an invite from the person who shared. → { ok: true, message } or { ok: false, status }. */
export async function joinFromLink(token, email) {
  try {
    const { status, data } = await post('invite-from-link', { token, email })
    return status === 200 && data?.message ? { ok: true, message: data.message } : { ok: false, status }
  } catch {
    return { ok: false, status: 0 }
  }
}
