import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { photosForSteps } from '@/lib/recipeEdit'

// Fetches a single recipe's per-step photos (see src/lib/pdfStepImages.js
// for how they're extracted, and the recipe_step_images migration for how
// they're stored), resolved to signed URLs the same way recipe covers are
// in RecipeCatalogue.jsx.
//
// Returns stepImageUrls and stepPhotoIds, both aligned by index with recipe.steps
// (stepImageUrls[i] is the photo for steps[i]; stepPhotoIds[i] is that photo row's id, for the
// edit sheet), but ONLY when the photos found for this recipe are a complete, gapless
// 0..N-1 set whose count exactly matches the number of parsed steps. Extraction (at upload
// time) and parsing (afterward, once Gemini responds) run independently, so
// there's no guarantee they'll agree — if they don't, we can't be confident
// a given photo pairs with the right step, so this returns [] rather than
// risk showing a wrong one. Same fail-safe approach as the blank-cover fix.
//
// allowGaps (link recipes, docs/adr/0009; edited recipes, docs/adr/0028): the photos are tied to their
// steps on purpose, so steps without a photo are fine: stepImageUrls[i] is null for them.
//
// photoIds (a copy's recipes.step_photo_ids, docs/adr/0028): one photo row id or null per step, looked
// up on the original (recipeId). A copy without the list shows no step photos.
export function useRecipeStepImages(recipeId, stepCount, { allowGaps = false, photoIds = undefined, isCopy = false } = {}) {
  const [state, setState] = useState({ stepImageUrls: [], stepPhotoIds: [] })
  const [loading, setLoading] = useState(false)
  const idsKey = Array.isArray(photoIds) ? photoIds.join(',') : ''
  const hasIds = Array.isArray(photoIds)

  useEffect(() => {
    const empty = { stepImageUrls: [], stepPhotoIds: [] }
    if (!recipeId || !stepCount || (isCopy && !hasIds)) {
      setState(empty)
      return
    }

    let cancelled = false
    setLoading(true)

    let query = supabase
      .from('recipe_step_images')
      .select('id, step_index, storage_path')
      .eq('recipe_id', recipeId)
      .order('step_index', { ascending: true })
    if (hasIds) {
      const wanted = photoIds.filter(Boolean)
      if (wanted.length === 0) { setState(empty); setLoading(false); return }
      query = query.in('id', wanted)
    }

    query.then(async ({ data, error }) => {
        if (cancelled) return

        const isCompleteMatch =
          !error &&
          data &&
          (hasIds
            ? data.length > 0
            : allowGaps
              ? data.length > 0 && data.every(row => row.step_index >= 0 && row.step_index < stepCount)
              : data.length === stepCount && data.every((row, i) => row.step_index === i))

        if (!isCompleteMatch) {
          if (error) console.error('Failed to load step images:', error)
          setState(empty)
          setLoading(false)
          return
        }

        const { data: signed, error: signError } = await supabase.storage
          .from('recipe-pdfs')
          .createSignedUrls(data.map(row => row.storage_path), 3600)

        if (cancelled) return
        if (signError || !signed) {
          console.error('Failed to sign step image URLs:', signError)
          setState(empty)
        } else {
          const urlByPath = {}
          signed.forEach(s => { if (s.signedUrl) urlByPath[s.path] = s.signedUrl })
          const rows = photosForSteps(stepCount, data, hasIds ? photoIds : null)
          const urls = rows.map(row => (row ? urlByPath[row.storage_path] ?? null : null))
          const ids = rows.map(row => row?.id ?? null)
          // Without gaps allowed every step must have its photo, or none is shown.
          if (!hasIds && !allowGaps && !urls.every(Boolean)) setState(empty)
          else setState({ stepImageUrls: urls, stepPhotoIds: ids })
        }
        setLoading(false)
      })

    return () => { cancelled = true }
  }, [recipeId, stepCount, allowGaps, hasIds, idsKey, isCopy]) // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, loading }
}
