// Comments on food photos (docs/adr/0035). The database functions check the same rules; these
// decide what the app shows. The 500-character check is checkComment in social.js.
import { commentAlertText, commentPreview } from './social'

/**
 * Whether I may delete a comment on a photo: my own; as the photo's owner; as an admin; or, on a
 * photo shared with a group, as the group's creator.
 */
export function canDeletePhotoComment(comment, { me, photoOwner = null, isAdmin = false, groupCreator = null }) {
  if (!me) return false
  if (comment?.author === me) return true
  return photoOwner === me || Boolean(isAdmin) || groupCreator === me
}

/** Only the author edits, and not while a report is open. */
export function canEditPhotoComment(comment, me) {
  return Boolean(me) && comment?.author === me && !comment?.hidden_at
}

/** The small label on a comment: 'Under review' (a report is open), 'edited', or ''. */
export function photoCommentMark(comment) {
  if (comment?.hidden_at) return 'Under review'
  return comment?.edited_at ? 'edited' : ''
}

/** { title, preview, where } for an alert about a comment on my photo (photo_title: its dishes, may be empty). */
export function photoCommentAlertText(alert) {
  const who = alert?.author_name || 'Someone'
  const dish = typeof alert?.photo_title === 'string' ? alert.photo_title.trim() : ''
  return {
    title: `${who} commented on ${dish ? `your photo of ${dish}` : 'your food photo'}`,
    preview: commentPreview(alert?.body),
    where: 'Food map',
  }
}

/**
 * One row of my_comment_alerts() as the Social tab shows it: the text plus where tapping it goes.
 * A recipe comment opens the recipe; a photo comment opens the photo on the food map.
 */
export function commentAlertView(alert) {
  if (alert?.kind === 'photo') {
    return { ...photoCommentAlertText(alert), to: '/social/map', state: { openPhotoId: alert.photo_id } }
  }
  return { ...commentAlertText(alert), to: '/recipes', state: { openRecipeId: alert?.recipe_id } }
}
