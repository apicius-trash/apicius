// The admin review page for flagged uploads (docs/adr/0017-moderating-uploads.md).

const GROUP = { flagged: 0, held: 1 }

// Flagged uploads first, then those on hold; oldest first within each, so nothing waits
// at the bottom. Anything else (an upload just approved or removed) drops off the list.
export function reviewQueue(rows) {
  const time = r => (r.processing_completed_at ? Date.parse(r.processing_completed_at) : Infinity)
  return (rows ?? [])
    .filter(r => Object.hasOwn(GROUP, r.status))
    .sort((a, b) => GROUP[a.status] - GROUP[b.status] || (time(a) === time(b) ? 0 : time(a) - time(b)))
}

// What was uploaded, in a word or two, for the review list.
export function uploadKind(recipe) {
  if (recipe.storage_path) return 'PDF'
  const photos = recipe.page_photos?.length ?? 0
  if (photos > 0) return `${photos} cookbook photo${photos === 1 ? '' : 's'}`
  if (recipe.source_url) return 'Link'
  return 'Upload'
}

// Held food photos (step e, part 2): the photos Gemini flagged, oldest first so none waits at the
// bottom. Anything else (a photo just approved or removed) drops off the list.
export function photoReviewQueue(rows) {
  const time = r => (r.created_at ? Date.parse(r.created_at) : Infinity)
  return (rows ?? [])
    .filter(r => r.check_status === 'held')
    .sort((a, b) => (time(a) === time(b) ? 0 : time(a) - time(b)))
}
