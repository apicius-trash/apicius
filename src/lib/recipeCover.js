// A cover photo added by the uploader, for recipes that have none — e.g. link recipes whose
// site refuses our server the photo (Serious Eats). Stored like other covers, set with
// set_recipe_cover() (migration 20261205000002).

/** Only the uploader, only once the recipe is ready, only when it has no cover yet. */
export function canAddCover(recipe, userId) {
  return Boolean(userId && recipe && recipe.uploaded_by === userId && recipe.status === 'ready' && !recipe.cover_path && !recipe.is_copy)
}

/** The uploader of a ready recipe that already has a cover can change or remove it. */
export function canChangeCover(recipe, userId) {
  return Boolean(userId && recipe && recipe.uploaded_by === userId && recipe.status === 'ready' && recipe.cover_path && !recipe.is_copy)
}

/** Whether a stored cover file is in my own covers folder, so I may delete it when the cover changes. */
export function ownCoverFile(path, userId) {
  return Boolean(userId && typeof path === 'string' && path.startsWith(`covers/${userId}/`) && !path.includes('..'))
}

/** covers/<user>/<id>.jpg — the uploader's own folder, which the storage policy lets them write. */
export function coverPhotoPath(userId, id) {
  return `covers/${userId}/${id}.jpg`
}
