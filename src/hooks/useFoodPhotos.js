import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { linkFilename } from '../../supabase/functions/_shared/recipeLink.ts'
import { foodPhotoErrorMessage, updatePhotoArgs } from '@/lib/foodPhotoUpload'
import { photosToCheck } from '@/lib/foodMap'
import { clearDishArgs, dishErrorMessage, keepDishArgs, keepPlateArgs, plateArgs, removePlateArgs, setDishArgs } from '@/lib/foodDishes'

const BUCKET = 'food-photos'

// Food photos (docs/adr/0012, F1d/F1e): my photos with signed thumbnail links, my default
// visibility (Settings), place search through the place-search Edge Function, change and delete.
// Adding is done by useAddFoodPhotos (it needs the browser-only shrinking).
export function useFoodPhotos() {
  const { session } = useAuth()
  const me = session?.user?.id
  const [photos, setPhotos] = useState([]) // rows + thumbUrl
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    if (!me) return
    const { data, error: e } = await supabase.from('food_photos')
      .select('id, photo_path, thumb_path, place_name, lat, lon, precision, taken_on, visibility, group_id, created_at, dish_name, dish_cuisine, dish_country, dish_from, view_count, check_status, extra_dishes:food_photo_extra_dishes(position, dish_name, dish_cuisine, dish_country, dish_from)')
      .eq('owner_id', me).order('created_at', { ascending: false })
    if (e) { setError(e.message); setLoading(false); return }
    const rows = data ?? []
    let urls = {}
    if (rows.length) {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(rows.map(r => r.thumb_path), 3600)
      urls = Object.fromEntries((signed ?? []).filter(s => s.signedUrl).map(s => [s.path, s.signedUrl]))
    }
    setPhotos(rows.map(r => ({ ...r, thumbUrl: urls[r.thumb_path] ?? null })))
    setError(null)
    setLoading(false)
  }, [me])

  useEffect(() => { load() }, [load])

  // Photos still waiting for their safety check (ADR 0017 step e, e.g. Gemini was busy): ask again
  // once per photo each time this page opens, then reload to show the result.
  const asked = useRef(new Set())
  useEffect(() => {
    // Photos added a moment ago are being checked by the upload itself; leave those alone.
    const settled = photos.filter(p => Date.now() - Date.parse(p.created_at) > 2 * 60 * 1000)
    const ids = photosToCheck(settled, me).filter(id => !asked.current.has(id))
    if (!ids.length) return
    ids.forEach(id => asked.current.add(id))
    suggestDishesInBackground(ids).then(() => load())
  }, [photos, me, load])

  // Deletes the row first (nobody can see the files after that), then both files.
  const remove = useCallback(async (photo) => {
    const { error: e } = await supabase.from('food_photos').delete().eq('id', photo.id)
    if (e) return { message: foodPhotoErrorMessage(e.message) }
    const { error: fileError } = await supabase.storage.from(BUCKET).remove([photo.photo_path, photo.thumb_path])
    if (fileError) console.warn('food photo files not removed', fileError.message)
    setPhotos(list => list.filter(p => p.id !== photo.id))
    return {}
  }, [])

  // Changes a photo's place and/or who can see it (update_food_photo), then reloads.
  const update = useCallback(async (photo, changes) => {
    const { error: e } = await supabase.rpc('update_food_photo', updatePhotoArgs(photo, changes))
    if (e) return { message: foodPhotoErrorMessage(e.message) }
    await load()
    return {}
  }, [load])

  return { me, photos, loading, error, reload: load, remove, update }
}

/** How many food photos I have; 0 when it can't be read (the database keeps the limit anyway). */
export async function countMyFoodPhotos(me) {
  const { count } = await supabase.from('food_photos').select('id', { count: 'exact', head: true }).eq('owner_id', me)
  return count ?? 0
}

/** A signed link to a photo file (1 hour), or null. */
export async function foodPhotoUrl(path) {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}

/** { mode: 'reverse', lat, lon } or { mode: 'search', q } → the function's answer, or { message }. */
export async function placeSearch(body) {
  const { data, error } = await supabase.functions.invoke('place-search', { body })
  if (!error) return data
  let code = ''
  try { code = (await error.context?.json?.())?.error ?? '' } catch { /* not JSON */ }
  return { message: foodPhotoErrorMessage(code) }
}

export async function getFoodPhotoDefault() {
  const { data, error } = await supabase.rpc('food_photo_default')
  return error ? 'friends' : (data ?? 'friends')
}

export async function setFoodPhotoDefault(visibility, applyExisting) {
  const { data, error } = await supabase.rpc('set_food_photo_default', { p_visibility: visibility, p_apply_existing: applyExisting })
  return error ? { message: foodPhotoErrorMessage(error.message) } : { changed: data ?? 0 }
}

/** Uploads the two shrunk files, then the row; removes the files again if the row is refused. */
export async function addFoodPhoto({ paths, full, thumb, args }) {
  const bucket = supabase.storage.from(BUCKET)
  const up1 = await bucket.upload(paths.photo, full, { contentType: 'image/jpeg', upsert: false })
  if (up1.error) return { message: foodPhotoErrorMessage(up1.error.message) }
  const up2 = await bucket.upload(paths.thumb, thumb, { contentType: 'image/jpeg', upsert: false })
  if (up2.error) { await bucket.remove([paths.photo]); return { message: foodPhotoErrorMessage(up2.error.message) } }
  const { data, error } = await supabase.rpc('add_food_photo', args)
  if (error) { await bucket.remove([paths.photo, paths.thumb]); return { message: foodPhotoErrorMessage(error.message), code: error.message } }
  return { id: data }
}

// Dishes (docs/adr/0012, F3b). Suggestions are read only by the owner (RLS).

/** The photo's saved suggestions: { suggestions (plate 1), extra_suggestions (plates 2 to 6, one list each) }, empty when there are none. */
export async function savedDishSuggestions(photoId) {
  const { data } = await supabase.from('food_photo_dish_suggestions').select('suggestions, extra_suggestions').eq('photo_id', photoId).maybeSingle()
  return {
    suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
    extra_suggestions: Array.isArray(data?.extra_suggestions) ? data.extra_suggestions : [],
  }
}

/** Asks suggest-dish (again: new ones even if some are saved) → { suggestions, extra_suggestions } or { message, code }. */
export async function suggestDish(photoId, again = false) {
  const { data, error } = await supabase.functions.invoke('suggest-dish', { body: { photoId, again } })
  if (!error) {
    return {
      suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
      extra_suggestions: Array.isArray(data?.extra_suggestions) ? data.extra_suggestions : [],
    }
  }
  let code = ''
  try { code = (await error.context?.json?.())?.error ?? '' } catch { /* not JSON */ }
  return { message: dishErrorMessage(code), code }
}

/** Ids of my photos that have saved suggestions. */
export async function photoIdsWithSuggestions() {
  const { data } = await supabase.from('food_photo_dish_suggestions').select('photo_id')
  return new Set((data ?? []).map(r => r.photo_id))
}

/**
 * Suggestions for several photos, two at a time, without a message per failure.
 * onProgress(done, total) after each; resolves to { done, failed, limitHit }.
 */
export async function suggestDishesInBackground(photoIds, onProgress) {
  const queue = [...photoIds]
  let done = 0, failed = 0, limitHit = false
  async function worker() {
    while (queue.length && !limitHit) {
      const { code } = await suggestDish(queue.shift())
      if (code === 'daily_limit') limitHit = true
      else if (code) { failed++; console.warn('dish suggestion failed', code) }
      onProgress?.(++done, photoIds.length)
    }
  }
  await Promise.all([worker(), worker()])
  return { done, failed, limitHit }
}

export async function setFoodPhotoDish(photoId, dish, from) {
  const { error } = await supabase.rpc('set_food_photo_dish', setDishArgs(photoId, dish, from))
  return error ? { message: dishErrorMessage(error.message) } : {}
}

/** Keeps an AI-estimated dish as the owner's own pick (the "AI estimate" label goes). */
export async function keepFoodPhotoDish(photo) {
  const { error } = await supabase.rpc('set_food_photo_dish', keepDishArgs(photo))
  return error ? { message: dishErrorMessage(error.message) } : {}
}

export async function clearFoodPhotoDish(photoId) {
  const { error } = await supabase.rpc('set_food_photo_dish', clearDishArgs(photoId))
  return error ? { message: dishErrorMessage(error.message) } : {}
}

// One plate of a photo with several dishes (docs/adr/0034).

/** Sets (or adds, at the next free position) the dish on a plate: from 'suggestion' or 'own'. */
export async function setFoodPhotoPlate(photoId, position, dish, from) {
  const { error } = await supabase.rpc('set_food_photo_plate', plateArgs(photoId, position, dish, from))
  return error ? { message: dishErrorMessage(error.message) } : {}
}

/** Keeps a plate's AI estimate as the owner's own pick. */
export async function keepFoodPhotoPlate(photoId, dish) {
  const { error } = await supabase.rpc('set_food_photo_plate', keepPlateArgs(photoId, dish))
  return error ? { message: dishErrorMessage(error.message) } : {}
}

/** Removes a plate; the plates after it move up. */
export async function removeFoodPhotoPlate(photoId, position) {
  const { error } = await supabase.rpc('remove_food_photo_plate', removePlateArgs(photoId, position))
  return error ? { message: dishErrorMessage(error.message) } : {}
}

// Recipes for a photo's dish (docs/adr/0012 point 7, F4).

/** find-recipes for one plate (1 to 6) → { pages, suggestionsHtml } or { message }. Nothing is stored. */
export async function findRecipes(photoId, position = 1) {
  const { data, error } = await supabase.functions.invoke('find-recipes', { body: { photoId, position } })
  if (!error) return { pages: data?.pages ?? [], suggestionsHtml: data?.suggestionsHtml ?? null }
  let message = ''
  try { message = (await error.context?.json?.())?.message ?? '' } catch { /* not JSON */ }
  return { message: message || 'Couldn’t find recipes right now. Try again.' }
}

/** The recipes linked to a photo (those I may see), with their names. */
export async function photoRecipes(photoId) {
  const { data } = await supabase.from('food_photo_recipes')
    .select('recipe_id, created_at, recipe:recipes(id, name, filename, status)')
    .eq('photo_id', photoId).order('created_at')
  return (data ?? []).filter(r => r.recipe)
}

/** The normal link import: a recipes row with source_url → { recipeId } or { message }. */
export async function importRecipeLink(url) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { message: 'You are signed out. Sign in and try again.' }
  const { data: recipe, error } = await supabase.from('recipes')
    .insert({ uploaded_by: user.id, filename: linkFilename(url), source_url: url })
    .select('id').single()
  if (error) {
    return { message: /rate limit/i.test(error.message) ? 'You have added 20 recipes in the last hour. Try again a bit later.' : 'Could not add the link. Try again.' }
  }
  return { recipeId: recipe.id, userId: user.id }
}

/** The link import, then the link to my own photo. */
export async function importRecipeForPhoto(photoId, url) {
  const { recipeId, userId, message } = await importRecipeLink(url)
  if (message) return { message }
  const { error: linkError } = await supabase.from('food_photo_recipes')
    .insert({ photo_id: photoId, recipe_id: recipeId, owner_id: userId })
  if (linkError) console.warn('recipe added but not linked to the photo', linkError.message)
  return {}
}

export async function unlinkPhotoRecipe(photoId, recipeId) {
  const { error } = await supabase.from('food_photo_recipes').delete().eq('photo_id', photoId).eq('recipe_id', recipeId)
  return error ? { message: 'Could not unlink it. Try again.' } : {}
}
