import { useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { dishRequest, dishErrorMessage, topSources } from '@/lib/dishIdeas'

// Dish ideas (docs/adr/0038): ask suggest-dishes for dish names, and count the sources used most in the recipes the
// person can see. Nothing is asked until ask() is called; nothing is stored.
export function useDishIdeas() {
  const [dishes, setDishes] = useState([])
  const [sources, setSources] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sourcesLoaded = useRef(false)

  async function loadSources() {
    if (sourcesLoaded.current) return
    sourcesLoaded.current = true
    const { data, error: sourceError } = await supabase
      .from('recipes').select('source_name, source_url').eq('status', 'ready').limit(1000)
    if (sourceError || !data) { sourcesLoaded.current = false; return }
    setSources(topSources(data))
  }

  async function ask(chips, choices) {
    setBusy(true)
    setError('')
    const [result] = await Promise.all([
      supabase.functions.invoke('suggest-dishes', { body: dishRequest(chips, choices) }),
      loadSources(),
    ])
    setBusy(false)
    if (result.error) {
      let code = ''
      try { code = (await result.error.context?.json?.())?.error ?? '' } catch { /* not JSON */ }
      setError(dishErrorMessage(code))
      return
    }
    const list = Array.isArray(result.data?.dishes) ? result.data.dishes : []
    setDishes(list)
    if (list.length === 0) setError(dishErrorMessage('unreadable'))
  }

  return { dishes, sources, busy, error, ask }
}
