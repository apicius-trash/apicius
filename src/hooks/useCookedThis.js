import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { cookErrorMessage, photoRoom, todaysCook } from '@/lib/cookedThis'
import { findPersonalData, personalDataMessage } from '@/lib/personalData'

// "I cooked this" (docs/adr/0022): whether I already logged this recipe today, and logging it.
// log(rating, comment) → { ok: true, again } or { ok: false, message }.
export function useCookedThis(recipeId) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [today, setToday] = useState(null)

  const reload = useCallback(async () => {
    if (!recipeId || !me) { setToday(null); return }
    // My own rows only (RLS); from yesterday on, so a UTC-day edge never hides today's cook.
    const since = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString()
    const { data } = await supabase.from('recipe_cooks')
      .select('id, user_id, recipe_id, status, answered_at')
      .eq('user_id', me).eq('recipe_id', recipeId).eq('status', 'yes').gte('answered_at', since)
    setToday(todaysCook(data ?? [], { recipeId, me }))
  }, [recipeId, me])

  useEffect(() => { reload() }, [reload])

  const log = useCallback(async (rating, comment) => {
    if (comment) {
      const found = findPersonalData(comment)
      if (found) return { ok: false, message: personalDataMessage(found) }
    }
    const phone = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
    const { data, error } = await supabase.rpc('log_cook', {
      p_recipe: recipeId, p_rating: rating, p_comment: comment, p_device: phone ? 'phone' : 'computer',
    })
    if (error) return { ok: false, message: cookErrorMessage(error.message) }
    const row = Array.isArray(data) ? data[0] : data
    await reload()
    return { ok: true, again: Boolean(row?.again), cookId: row?.cook_id ?? null }
  }, [recipeId, reload])

  // How many more photos I can add now: what is left on today's cook and in my 24-hour limit (ADR 0022).
  const loadRoom = useCallback(async () => {
    if (!me) return 0
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const count = (q) => q.then(({ count: n }) => n ?? 0)
    const base = () => supabase.from('recipe_cook_photos').select('id', { count: 'exact', head: true }).eq('owner_id', me)
    const [day, cook] = await Promise.all([
      count(base().gte('created_at', since)),
      today ? count(base().eq('cook_id', today.id)) : Promise.resolve(0),
    ])
    return photoRoom({ onCook: cook, today: day })
  }, [me, today])

  return { today, loggedToday: Boolean(today), log, loadRoom }
}
