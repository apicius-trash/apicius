import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { signedUrls } from '@/hooks/useFoodMap'
import { recipePhotoList } from '@/lib/recipePhotos'

// The food map photos linked to a recipe that I may see (RLS decides), with owner names and
// signed thumbnail links (7 Dec 2026).
export function useRecipePhotos(recipeId) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [photos, setPhotos] = useState([])

  useEffect(() => {
    setPhotos([])
    if (!recipeId || !me) return undefined
    let live = true
    ;(async () => {
      const { data, error } = await supabase.from('food_photo_recipes')
        .select('photo:food_photos(id, owner_id, photo_path, thumb_path, place_name, precision, taken_on, created_at, dish_name, dish_cuisine, dish_country, dish_from, view_count, extra_dishes:food_photo_extra_dishes(position, dish_name, dish_cuisine, dish_country, dish_from))')
        .eq('recipe_id', recipeId)
      if (error || !live) return
      const rows = data ?? []
      const ids = [...new Set(rows.map(r => r.photo?.owner_id).filter(id => id && id !== me))]
      let names = {}
      if (ids.length) {
        const { data: people } = await supabase.from('profiles').select('id, display_name').in('id', ids)
        names = Object.fromEntries((people ?? []).map(p => [p.id, p.display_name]))
      }
      const list = recipePhotoList(rows, names, me)
      const urls = await signedUrls(list.map(p => p.thumb_path))
      if (live) setPhotos(list.map(p => ({ ...p, thumbUrl: urls[p.thumb_path] ?? null })))
    })()
    return () => { live = false }
  }, [recipeId, me])

  return photos
}
