import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

const BUCKET = 'food-photos'

// Food map (docs/adr/0012, F2): every food photo with a place that I may see — mine, my
// friends' "friends" photos and my groups' photos (RLS decides) — with the owners' names.
// Thumbnails and full photos are signed links made only for the place someone opens.
export function useFoodMap() {
  const { session } = useAuth()
  const me = session?.user?.id
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    if (!me) return
    const { data, error: e } = await supabase.from('food_photos')
      .select('id, owner_id, photo_path, thumb_path, place_name, lat, lon, precision, taken_on, visibility, group_id, created_at, dish_name, dish_cuisine, dish_country, dish_from, view_count, extra_dishes:food_photo_extra_dishes(position, dish_name, dish_cuisine, dish_country, dish_from)')
      .not('lat', 'is', null)
      .neq('check_status', 'removed')
      .order('created_at', { ascending: false })
      .limit(5000)
    if (e) { setError(e.message); setLoading(false); return }
    const rows = data ?? []
    const ids = [...new Set(rows.map(r => r.owner_id))]
    let names = {}
    if (ids.length) {
      const { data: people } = await supabase.from('profiles').select('id, display_name').in('id', ids)
      names = Object.fromEntries((people ?? []).map(p => [p.id, p.display_name]))
    }
    setPhotos(rows.map(r => ({ ...r, owner_name: r.owner_id === me ? 'You' : (names[r.owner_id] ?? 'A friend') })))
    setError(null)
    setLoading(false)
  }, [me])

  useEffect(() => { load() }, [load])

  return { me, photos, loading, error, reload: load }
}

/** Signed links (1 hour) for some files: { path: url }. */
export async function signedUrls(paths) {
  if (!paths.length) return {}
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)
  return Object.fromEntries((data ?? []).filter(s => s.signedUrl).map(s => [s.path, s.signedUrl]))
}

/**
 * Records that I opened a photo (once per person; the owner's own opens are not counted, and the
 * database refuses a photo I may not see). Never blocks or fails what the person is doing.
 */
export async function recordPhotoView(photoId) {
  try {
    await supabase.rpc('record_food_photo_view', { p_photo: photoId })
  } catch {
    // best effort
  }
}
