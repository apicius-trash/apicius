import { useCallback, useEffect, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { missingSwapFamilies, recipeDiet, swapFamilyLabel } from '@/lib/proteinSwap'

// Protein swaps (docs/adr/0010).

/** The recipe_swaps rows for these ids, as { [id]: row } (for the Shopping tab and AH preview). */
export function useSwapsById(swapIds) {
  const key = [...new Set((swapIds ?? []).filter(Boolean))].sort().join(',')
  const [byId, setById] = useState({})
  useEffect(() => {
    if (!key) { setById({}); return undefined }
    let cancelled = false
    supabase.from('recipe_swaps').select('*').in('id', key.split(',')).then(({ data }) => {
      if (!cancelled) setById(Object.fromEntries((data ?? []).map(r => [r.id, r])))
    })
    return () => { cancelled = true }
  }, [key])
  return byId
}

/** A readable message for a failed suggest-swaps call. */
async function suggestSwapsErrorMessage(fnError) {
  let message = 'Could not get suggestions. Try again.'
  if (fnError instanceof FunctionsHttpError) {
    try { message = (await fnError.context.json())?.message || message } catch { /* keep default */ }
  }
  return message
}

/**
 * The swap options for one recipe and direction, from the suggest-swaps Edge Function
 * (saved options, or Gemini's new ones the first time). load() runs once on demand;
 * more() asks for other options. Errors come back as readable messages.
 */
export function useRecipeSwapOptions(recipeId, direction) {
  const [options, setOptions] = useState(null) // null = not loaded yet
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => { setOptions(null); setError(null) }, [recipeId, direction])

  const fetchOptions = useCallback(async (more) => {
    if (!recipeId || !direction) return
    setLoading(true)
    setError(null)
    const { data, error: fnError } = await supabase.functions.invoke('suggest-swaps', { body: { recipeId, direction, more } })
    setLoading(false)
    if (fnError) {
      setError(await suggestSwapsErrorMessage(fnError))
      return
    }
    setOptions(data?.swaps ?? [])
  }, [recipeId, direction])

  return {
    options, loading, error,
    load: () => fetchOptions(false),
    more: () => fetchOptions(true),
  }
}

/**
 * For the Share panel (docs/adr/0029): which kinds of swap option this recipe still has none saved for, and
 * fill() to create them, one kind after another through suggest-swaps (the same daily limit as the recipe page).
 * It stops at the first problem and says what it was; kinds already done stay saved.
 */
export function useSwapFill(recipe) {
  const [rows, setRows] = useState(null) // null = not loaded yet
  const [progress, setProgress] = useState(null) // { index, total, family } while working
  const [error, setError] = useState(null)
  const diet = recipeDiet(recipe)

  useEffect(() => {
    let cancelled = false
    setRows(null); setError(null)
    supabase.from('recipe_swaps').select('direction').eq('recipe_id', recipe.id)
      .then(({ data }) => { if (!cancelled) setRows(data ?? []) })
    return () => { cancelled = true }
  }, [recipe.id])

  const missing = rows ? missingSwapFamilies(recipe, rows) : []

  const fill = useCallback(async () => {
    setError(null)
    const todo = missingSwapFamilies(recipe, rows ?? [])
    for (let index = 0; index < todo.length; index += 1) {
      const family = todo[index]
      setProgress({ index, total: todo.length, family })
      const { data, error: fnError } = await supabase.functions.invoke('suggest-swaps', { body: { recipeId: recipe.id, direction: family, more: false } })
      if (fnError) { setError(await suggestSwapsErrorMessage(fnError)); break }
      const got = (data?.swaps ?? []).map((s) => ({ direction: s.direction ?? family }))
      if (got.length === 0) { setError(`No options were found for ${swapFamilyLabel(family, diet).toLowerCase()}. Try again later.`); break }
      setRows((prev) => [...(prev ?? []), ...got])
    }
    setProgress(null)
  }, [recipe, rows, diet])

  return { diet, missing, loaded: rows != null, progress, error, fill }
}
