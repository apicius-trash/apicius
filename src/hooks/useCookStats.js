import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

// Cooked counts and ratings for recipes (ADR 0014 point 7): totals only, from recipe_cook_stats().
// Returns { [recipeId]: { cooks, people, rating_avg, rating_count, household_cooks } };
// recipes nobody has cooked are simply missing.
export function useCookStats(recipeIds) {
  const key = [...new Set((recipeIds ?? []).filter(Boolean))].sort().join(',')
  const [stats, setStats] = useState({})

  useEffect(() => {
    let cancelled = false
    setStats({})
    if (!key) return undefined
    supabase.rpc('recipe_cook_stats', { p_recipes: key.split(',').slice(0, 200) })
      .then(({ data, error }) => {
        if (cancelled || error || !data) return
        setStats(Object.fromEntries(data.map(row => [row.recipe_id, row])))
      })
    return () => { cancelled = true }
  }, [key])

  return stats
}
