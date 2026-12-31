import { supabase } from '@/lib/supabase'
import { shrinkTo } from '@/lib/photoShrink'
import { MAX_PICK, pantryErrorMessage } from '@/lib/pantryPhoto'

// Pantry photo (docs/adr/0037): shrink up to 5 chosen photos in the browser (no file metadata), send them to the
// pantry-photo function, get food names back. Nothing is stored.
const LONGEST = 1600
const SMALLER = 1000
const MAX_BYTES = 1_400_000 // the function refuses more than 1.5 MB a photo

function base64Of(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('read_failed'))
    reader.readAsDataURL(blob)
  })
}

/** files (from a file input) → { items: [names], details: [{ name, category, perishable }] } or { message, code }. */
export async function readPantryPhotos(files) {
  const photos = []
  for (const file of [...(files ?? [])].slice(0, MAX_PICK)) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      let blob = await shrinkTo(bytes, LONGEST)
      if (blob.size > MAX_BYTES) blob = await shrinkTo(bytes, SMALLER)
      photos.push(await base64Of(blob))
    } catch {
      return { message: pantryErrorMessage('unsupported'), code: 'unsupported' }
    }
  }
  if (photos.length === 0) return { message: pantryErrorMessage('bad_request'), code: 'bad_request' }

  const { data, error } = await supabase.functions.invoke('pantry-photo', { body: { photos } })
  if (!error) return { items: Array.isArray(data?.items) ? data.items : [], details: Array.isArray(data?.details) ? data.details : [] }
  let code = ''
  try { code = (await error.context?.json?.())?.error ?? '' } catch { /* not JSON */ }
  return { message: pantryErrorMessage(code), code }
}
