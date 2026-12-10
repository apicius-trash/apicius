// Remove and suspend on the Review uploads page (docs/adr/0017, step f part 3b). Pure; tested in
// src/tests/suspensions.test.js. The suspending itself is the suspend-user Edge Function.

/** The person who added a reported item: a recipe's uploader, a photo's owner or a comment's author. */
export function suspensionTarget(kind, row) {
  if (!row) return null
  const id = kind === 'recipe' ? row.uploaded_by : kind === 'photo' ? row.owner_id : kind === 'comment' ? row.author : null
  return id ?? null
}

/** Whether the admin sees "Remove and suspend" for this item: it has an owner, and it is not the admin. */
export function canOfferSuspend(kind, row, me) {
  const target = suspensionTarget(kind, row)
  return Boolean(target && me && target !== me)
}

/** What to tell the admin when the suspend-user function refused or failed; the code is its `error` field. */
export function suspendErrorMessage(code) {
  switch (code) {
    case 'self': return 'You cannot suspend yourself.'
    case 'admin': return 'An admin cannot be suspended.'
    case 'ban_failed': return 'Could not block their sign-in, so nothing was changed. Try again.'
    default: return 'Something went wrong. Try again.'
  }
}

/** The message for the login page when the address the sign-in came back to says the account is banned; otherwise null. */
export function signInErrorMessage(urlText) {
  const text = String(urlText ?? '')
  let decoded = text
  try { decoded = decodeURIComponent(text.replace(/\+/g, ' ')) } catch { /* keep the raw text */ }
  return /user_banned|user is banned/i.test(decoded) ? 'This account is suspended. Contact an admin.' : null
}
