import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { chunkIds } from '@/lib/cookDetection'

// Cooked counts and ratings for recipes (ADR 0014 point 7): totals only, from recipe_cook_stats(),
// asked in batches of 200. Returns { [recipeId]: { cooks, people, rating_avg, rating_count,
// household_cooks } }; recipes nobody has cooked are simply missing. Change `refresh` to load again.
export function useCookStats(recipeIds, refresh = 0) {
  const key = [...new Set((recipeIds ?? []).filter(Boolean))].sort().join(',')
  const [stats, setStats] = useState({})

  useEffect(() => {
    let cancelled = false
    if (!key) { setStats({}); return undefined }
    Promise.all(chunkIds(key.split(','), 200).map(ids => supabase.rpc('recipe_cook_stats', { p_recipes: ids })))
      .then(results => {
        if (cancelled) return
        const rows = results.flatMap(({ data, error }) => (error || !data ? [] : data))
        setStats(Object.fromEntries(rows.map(row => [row.recipe_id, row])))
      })
    return () => { cancelled = true }
  }, [key, refresh])

  return stats
}
