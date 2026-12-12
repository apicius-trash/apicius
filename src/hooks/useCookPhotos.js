import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { cookErrorMessage, cookPhotoList, cookPhotosToCheck } from '@/lib/cookedThis'
import { foodPhotoErrorMessage } from '@/lib/foodPhotoUpload'

const BUCKET = 'cook-photos'

/** Signed links for files in the cook-photos bucket → { [path]: url }. */
export async function cookPhotoUrls(paths, seconds = 3600) {
  const list = [...new Set((paths ?? []).filter(Boolean))]
  if (list.length === 0) return {}
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(list, seconds)
  return Object.fromEntries((data ?? []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]))
}

/** Uploads the two shrunk files, then the row; removes the files again if the row is refused. → { id } or { message }. */
export async function addCookPhoto({ cookId, paths, full, thumb }) {
  const bucket = supabase.storage.from(BUCKET)
  const up1 = await bucket.upload(paths.photo, full, { contentType: 'image/jpeg', upsert: false })
  if (up1.error) return { message: foodPhotoErrorMessage(up1.error.message) }
  const up2 = await bucket.upload(paths.thumb, thumb, { contentType: 'image/jpeg', upsert: false })
  if (up2.error) { await bucket.remove([paths.photo]); return { message: foodPhotoErrorMessage(up2.error.message) } }
  const { data, error } = await supabase.rpc('add_cook_photo', { p_cook: cookId, p_photo_path: paths.photo, p_thumb_path: paths.thumb })
  if (error) { await bucket.remove([paths.photo, paths.thumb]); return { message: cookErrorMessage(error.message) } }
  return { id: data }
}

/** Asks check-cook-photo to judge a pending photo (ADR 0022 point 7). → the status, or null when it could not say. */
export async function checkCookPhoto(photoId) {
  const { data, error } = await supabase.functions.invoke('check-cook-photo', { body: { photoId } })
  return error ? null : (data?.status ?? null)
}

/** Deletes my photo: the row, then its files. → null or a message. */
export async function deleteCookPhoto(photo) {
  const { error } = await supabase.from('recipe_cook_photos').delete().eq('id', photo.id)
  if (error) return 'Could not delete the photo. Try again.'
  await supabase.storage.from(BUCKET).remove([photo.photo_path, photo.thumb_path])
  return null
}

// The photos of the result on a recipe that I may see (RLS decides), newest first, with owner names and signed
// thumbnails (ADR 0022). My own photos still waiting for their check are sent to check-cook-photo, once each per visit.
export function useCookPhotos(recipeId, refresh = 0) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [photos, setPhotos] = useState([])
  const [tick, setTick] = useState(0)
  const asked = useRef(new Set())

  useEffect(() => {
    setPhotos([])
    if (!recipeId || !me) return undefined
    let live = true
    ;(async () => {
      const { data, error } = await supabase.from('recipe_cook_photos')
        .select('id, owner_id, recipe_id, photo_path, thumb_path, check_status, created_at')
        .eq('recipe_id', recipeId).order('created_at', { ascending: false }).limit(60)
      if (error || !live) return
      const rows = data ?? []
      const ids = [...new Set(rows.map(r => r.owner_id).filter(id => id && id !== me))]
      let names = {}
      if (ids.length) {
        const { data: people } = await supabase.from('profiles').select('id, display_name').in('id', ids)
        names = Object.fromEntries((people ?? []).map(p => [p.id, p.display_name]))
      }
      const list = cookPhotoList(rows, names, me)
      const urls = await cookPhotoUrls(list.map(p => p.thumb_path))
      if (live) setPhotos(list.map(p => ({ ...p, thumbUrl: urls[p.thumb_path] ?? null })))
      const waiting = cookPhotosToCheck(list, me).filter(id => !asked.current.has(id))
      if (waiting.length) {
        waiting.forEach(id => asked.current.add(id))
        const results = await Promise.all(waiting.map(checkCookPhoto))
        if (live && results.some(Boolean)) setTick(t => t + 1)
      }
    })()
    return () => { live = false }
  }, [recipeId, me, refresh, tick])

  const reload = useCallback(() => setTick(t => t + 1), [])
  return { photos, reload }
}
