import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { EVERYONE, socialErrorMessage } from '@/lib/social'
import { findPersonalData, personalDataMessage } from '@/lib/personalData'

// Comments on a recipe, oldest first, with authors' names, for one thread:
//   EVERYONE  public comments (public.recipe_comments, 4 Dec 2026): every signed-in user reads;
//             add_recipe_comment() / delete_recipe_comment()
//   group id  that group's comments (docs/adr/0011, step G5): members only;
//             add_group_comment() / delete_group_comment()
// add / remove return null or a message.
export function useRecipeComments(recipeId, thread) {
  const [comments, setComments] = useState(null) // null while loading
  const [error, setError] = useState(null)
  const isPublic = thread === EVERYONE

  const load = useCallback(async () => {
    if (!recipeId || !thread) { setComments([]); return }
    let query = supabase.from(isPublic ? 'recipe_comments' : 'recipe_group_comments')
      .select(isPublic ? 'id, author, body, created_at, hidden_at' : 'id, author, body, created_at').eq('recipe_id', recipeId)
    if (!isPublic) query = query.eq('group_id', thread)
    const { data, error: loadError } = await query.order('created_at').limit(200)
    if (loadError) { setError(loadError.message); setComments([]); return }
    const ids = [...new Set((data ?? []).map(c => c.author))]
    let people = {}
    if (ids.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, display_name, avatar_url').in('id', ids)
      people = Object.fromEntries((profiles ?? []).map(p => [p.id, p]))
    }
    setComments((data ?? []).map(c => ({ ...c, by: { display_name: people[c.author]?.display_name ?? 'Someone', avatar_url: people[c.author]?.avatar_url ?? null } })))
    setError(null)
  }, [recipeId, thread, isPublic])

  useEffect(() => { setComments(null); load() }, [load])

  const add = useCallback(async (body) => {
    const found = findPersonalData(body)
    if (found) return personalDataMessage(found)
    const { error: rpcError } = isPublic
      ? await supabase.rpc('add_recipe_comment', { p_recipe: recipeId, p_body: body })
      : await supabase.rpc('add_group_comment', { p_group: thread, p_recipe: recipeId, p_body: body })
    if (rpcError) return socialErrorMessage(rpcError.message)
    await load()
    return null
  }, [isPublic, thread, recipeId, load])

  const remove = useCallback(async (id) => {
    const { error: rpcError } = isPublic
      ? await supabase.rpc('delete_recipe_comment', { p_comment: id })
      : await supabase.rpc('delete_group_comment', { p_comment: id })
    if (rpcError) return socialErrorMessage(rpcError.message)
    await load()
    return null
  }, [isPublic, load])

  return { comments, error, add, remove, reload: load }
}
