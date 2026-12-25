import { useEffect, useState } from 'react'
import { post } from '@/hooks/useSharedRecipe'
import { publicCookRecipes } from '@/lib/cookPage'

// The public menu link page's data (docs/adr/0031): the shared-menu Edge Function, no login.
// Without `item` it loads the menu page; with `item` (a position on the menu) it loads that recipe.
// state: 'loading' | 'ok' | 'unavailable' | 'error'.
export function useSharedMenu(token, item = null) {
  const [result, setResult] = useState({ state: 'loading', menu: null, recipe: null, servings: null, daysLeft: 0 })

  useEffect(() => {
    let cancelled = false
    setResult({ state: 'loading', menu: null, recipe: null, servings: null, daysLeft: 0 })
    post('shared-menu', item == null ? { token } : { token, item })
      .then(({ status, data }) => {
        if (cancelled) return
        if (status === 200 && data?.state === 'ok') setResult({ state: 'ok', menu: data.menu, recipe: data.recipe ?? null, servings: data.servings ?? null, sharedBy: data.shared_by ?? null, daysLeft: data.days_left })
        else setResult({ state: status === 404 ? 'unavailable' : 'error', menu: null, recipe: null, servings: null, daysLeft: 0 })
      })
      .catch(() => { if (!cancelled) setResult({ state: 'error', menu: null, recipe: null, servings: null, daysLeft: 0 }) })
    return () => { cancelled = true }
  }, [token, item])

  return result
}

/**
 * Every recipe of a menu for the link's cook page (docs/adr/0033): { state, menu, recipes, daysLeft }, the recipes as
 * the cook page needs them (the menu's swap applied). state: 'loading' | 'ok' | 'unavailable' | 'error'.
 */
export function useSharedMenuCook(token) {
  const [result, setResult] = useState({ state: 'loading', menu: null, recipes: [], daysLeft: 0 })

  useEffect(() => {
    let cancelled = false
    setResult({ state: 'loading', menu: null, recipes: [], daysLeft: 0 })
    post('shared-menu', { token, cook: true })
      .then(({ status, data }) => {
        if (cancelled) return
        if (status === 200 && data?.state === 'ok') {
          setResult({ state: 'ok', menu: data.menu, recipes: publicCookRecipes(data.recipes), sharedBy: data.shared_by ?? null, daysLeft: data.days_left })
        } else setResult({ state: status === 404 ? 'unavailable' : 'error', menu: null, recipes: [], daysLeft: 0 })
      })
      .catch(() => { if (!cancelled) setResult({ state: 'error', menu: null, recipes: [], daysLeft: 0 }) })
    return () => { cancelled = true }
  }, [token])

  return result
}
