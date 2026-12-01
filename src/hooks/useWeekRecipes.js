import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

// This week's recipes (1 Dec 2026): the household's saved set (public.household_week_recipes)
// with each recipe and a signed cover link. Saved by save_week_recipes() from the Shopping tab,
// or by retailer-send when a send reaches AH. Members can remove a recipe from the set.
export function useWeekRecipes(refreshKey) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [rows, setRows] = useState([]) // saved rows + recipe + coverUrl
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    if (!me) return
    const { data, error: e } = await supabase.from('household_week_recipes')
      .select('recipe_id, servings, swap_id, swap_mode, source, saved_at, recipe:recipes(*)')
    if (e) { setError(e.message); setLoading(false); return }
    const list = (data ?? []).filter(r => r.recipe)
      .sort((a, b) => (a.recipe.name ?? '').localeCompare(b.recipe.name ?? ''))
    const paths = [...new Set(list.map(r => r.recipe.cover_path).filter(Boolean))]
    let urls = {}
    if (paths.length) {
      const { data: signed } = await supabase.storage.from('recipe-pdfs').createSignedUrls(paths, 3600)
      urls = Object.fromEntries((signed ?? []).filter(s => s.signedUrl).map(s => [s.path, s.signedUrl]))
    }
    setRows(list.map(r => ({ ...r, coverUrl: urls[r.recipe.cover_path] ?? null })))
    setError(null)
    setLoading(false)
  }, [me])

  useEffect(() => { load() }, [load, refreshKey])

  // Refetch when the tab gets focus again (the other member may have saved or sent).
  useEffect(() => {
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load])

  const remove = useCallback(async (recipeId) => {
    const { error: e } = await supabase.from('household_week_recipes').delete().eq('recipe_id', recipeId)
    if (e) return 'Could not remove it. Try again.'
    setRows(list => list.filter(r => r.recipe_id !== recipeId))
    return null
  }, [])

  return { rows, loading, error, reload: load, remove }
}

/** "Save as this week's recipes" → { count } or { message }. */
export async function saveWeekRecipes() {
  const { data, error } = await supabase.rpc('save_week_recipes')
  if (!error) return { count: data ?? 0 }
  if (/empty_list/.test(error.message)) return { message: 'Add recipes to the list first.' }
  if (/not_in_household/.test(error.message)) return { message: 'Your household is not loaded yet. Try again.' }
  return { message: 'Could not save this week’s recipes. Try again.' }
}
