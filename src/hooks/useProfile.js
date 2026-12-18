import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { uploadedRecipes, shownPhotos, recentComments } from '@/lib/profile'

// One person's profile page (docs/adr/0021). The person's name, picture and join date come from
// get_profile() (nothing for a suspended person). Their recipes, food photos and comments are read with
// my own login, so row level security returns only what I may already see; nothing is counted on the
// server. state: 'loading' | 'ok' | 'unavailable' | 'error'.
const RECIPE_LIMIT = 200
const PHOTO_LIMIT = 300
const COMMENT_LIMIT = 30

export function useProfile(personId) {
  const [result, setResult] = useState({ state: 'loading', person: null, recipes: [], photos: [], comments: [], coverUrls: {} })

  useEffect(() => {
    let cancelled = false
    setResult({ state: 'loading', person: null, recipes: [], photos: [], comments: [], coverUrls: {} })

    async function load() {
      const { data: found, error: profileError } = await supabase.rpc('get_profile', { p_person: personId })
      if (profileError) return { state: 'error' }
      const person = Array.isArray(found) ? found[0] : found
      if (!person) return { state: 'unavailable' }

      const [recipeRows, photoRows, commentRows] = await Promise.all([
        supabase.from('recipes')
          .select('id, name, filename, cover_path, uploaded_by, status, is_copy, created_at')
          .eq('uploaded_by', personId).eq('status', 'ready').eq('is_copy', false)
          .order('created_at', { ascending: false }).limit(RECIPE_LIMIT),
        supabase.from('food_photos')
          .select('id, owner_id, photo_path, thumb_path, place_name, taken_on, created_at, check_status, dish_name, extra_dishes:food_photo_extra_dishes(position, dish_name, dish_cuisine, dish_country, dish_from)')
          .eq('owner_id', personId).order('created_at', { ascending: false }).limit(PHOTO_LIMIT),
        supabase.from('recipe_comments')
          .select('id, author, body, created_at, hidden_at, recipe:recipes(id, name, filename)')
          .eq('author', personId).order('created_at', { ascending: false }).limit(COMMENT_LIMIT),
      ])
      if (recipeRows.error || photoRows.error || commentRows.error) return { state: 'error' }

      const recipes = uploadedRecipes(recipeRows.data, personId)
      const photos = shownPhotos(photoRows.data, personId)
      const comments = recentComments((commentRows.data ?? []).filter(c => c.recipe), personId)

      const coverPaths = [...new Set(recipes.map(r => r.cover_path).filter(Boolean))]
      let coverUrls = {}
      if (coverPaths.length) {
        const { data: signed } = await supabase.storage.from('recipe-pdfs').createSignedUrls(coverPaths, 3600)
        coverUrls = Object.fromEntries((signed ?? []).filter(s => s.signedUrl).map(s => [s.path, s.signedUrl]))
      }
      let withThumbs = photos
      if (photos.length) {
        const { data: signed } = await supabase.storage.from('food-photos').createSignedUrls(photos.map(p => p.thumb_path), 3600)
        const urls = Object.fromEntries((signed ?? []).filter(s => s.signedUrl).map(s => [s.path, s.signedUrl]))
        withThumbs = photos.map(p => ({ ...p, thumbUrl: urls[p.thumb_path] ?? null }))
      }
      return { state: 'ok', person, recipes, photos: withThumbs, comments, coverUrls }
    }

    load()
      .then(next => { if (!cancelled) setResult(prev => ({ ...prev, ...next })) })
      .catch(() => { if (!cancelled) setResult(prev => ({ ...prev, state: 'error' })) })
    return () => { cancelled = true }
  }, [personId])

  return result
}
