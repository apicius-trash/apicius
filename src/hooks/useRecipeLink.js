import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { shareLinkErrorMessage } from '@/lib/shareLink'

// My active share link for a recipe (docs/adr/0020). RLS lets me read my own links; making and
// ending them goes through create_recipe_link() / revoke_recipe_link().
export function useRecipeLink(recipeId) {
  const [link, setLink] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    supabase.from('recipe_links').select('token, expires_at')
      .eq('recipe_id', recipeId).is('revoked_at', null).gt('expires_at', new Date().toISOString())
      .maybeSingle()
      .then(({ data }) => { if (!cancelled) { setLink(data ?? null); setLoading(false) } })
    return () => { cancelled = true }
  }, [recipeId])

  /** → null on success, or a message to show. */
  const create = useCallback(async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('create_recipe_link', { p_recipe: recipeId })
    setBusy(false)
    if (error) return shareLinkErrorMessage(error.message)
    setLink({ token: data.token, expires_at: data.expires_at })
    return null
  }, [recipeId])

  const revoke = useCallback(async () => {
    setBusy(true)
    const { error } = await supabase.rpc('revoke_recipe_link', { p_recipe: recipeId })
    setBusy(false)
    if (error) return shareLinkErrorMessage(error.message)
    setLink(null)
    return null
  }, [recipeId])

  return { link, loading, busy, create, revoke }
}
