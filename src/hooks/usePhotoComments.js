import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { socialErrorMessage } from '@/lib/social'
import { findPersonalData, personalDataMessage } from '@/lib/personalData'

// Comments on one food photo, oldest first, with the authors' names (docs/adr/0035). Who may read
// them is decided by RLS (whoever can see the photo). add / edit / remove return null or a message.
export function usePhotoComments(photoId) {
  const [comments, setComments] = useState(null) // null while loading
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    if (!photoId) { setComments([]); return }
    const { data, error: loadError } = await supabase.from('food_photo_comments')
      .select('id, author, body, created_at, edited_at, hidden_at').eq('photo_id', photoId).order('created_at').limit(200)
    if (loadError) { setError(loadError.message); setComments([]); return }
    const ids = [...new Set((data ?? []).map(c => c.author))]
    let people = {}
    if (ids.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, display_name, avatar_url').in('id', ids)
      people = Object.fromEntries((profiles ?? []).map(p => [p.id, p]))
    }
    setComments((data ?? []).map(c => ({ ...c, by: { display_name: people[c.author]?.display_name ?? 'Someone', avatar_url: people[c.author]?.avatar_url ?? null } })))
    setError(null)
  }, [photoId])

  useEffect(() => { setComments(null); load() }, [load])

  const add = useCallback(async (body) => {
    const found = findPersonalData(body)
    if (found) return personalDataMessage(found)
    const { error: rpcError } = await supabase.rpc('add_food_photo_comment', { p_photo: photoId, p_body: body })
    if (rpcError) return socialErrorMessage(rpcError.message)
    await load()
    return null
  }, [photoId, load])

  const edit = useCallback(async (id, body) => {
    const found = findPersonalData(body)
    if (found) return personalDataMessage(found)
    const { error: rpcError } = await supabase.rpc('edit_food_photo_comment', { p_comment: id, p_body: body })
    if (rpcError) return socialErrorMessage(rpcError.message)
    await load()
    return null
  }, [load])

  const remove = useCallback(async (id) => {
    const { error: rpcError } = await supabase.rpc('delete_food_photo_comment', { p_comment: id })
    if (rpcError) return socialErrorMessage(rpcError.message)
    await load()
    return null
  }, [load])

  return { comments, error, add, edit, remove, reload: load }
}
