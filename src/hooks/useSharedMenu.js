import { useEffect, useState } from 'react'
import { post } from '@/hooks/useSharedRecipe'

// The public menu link page's data (docs/adr/0031): the shared-menu Edge Function, no login.
// Without `item` it loads the menu page; with `item` (a position on the menu) it loads that recipe.
// state: 'loading' | 'ok' | 'unavailable' | 'error'.
export function useSharedMenu(token, item = null) {
  const [result, setResult] = useState({ state: 'loading', menu: null, recipe: null, daysLeft: 0 })

  useEffect(() => {
    let cancelled = false
    setResult({ state: 'loading', menu: null, recipe: null, daysLeft: 0 })
    post('shared-menu', item == null ? { token } : { token, item })
      .then(({ status, data }) => {
        if (cancelled) return
        if (status === 200 && data?.state === 'ok') setResult({ state: 'ok', menu: data.menu, recipe: data.recipe ?? null, daysLeft: data.days_left })
        else setResult({ state: status === 404 ? 'unavailable' : 'error', menu: null, recipe: null, daysLeft: 0 })
      })
      .catch(() => { if (!cancelled) setResult({ state: 'error', menu: null, recipe: null, daysLeft: 0 }) })
    return () => { cancelled = true }
  }, [token, item])

  return result
}
