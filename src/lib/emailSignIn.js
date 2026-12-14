// Sign in with an emailed code (docs/adr/0023): checks and messages for the login page. Pure; tested in
// src/tests/emailSignIn.test.js. The page calls Supabase's signInWithOtp and verifyOtp and passes any error here.

export const CODE_LENGTH = 6
export const RESEND_WAIT_SECONDS = 60
export const MAX_WRONG_CODES = 5

// Said after every request for a code, whether or not the address is invited (ADR 0023 point 5).
export const SENT_MESSAGE = 'If that address is invited, we sent a code. It is valid for 10 minutes.'

const DOWN_MESSAGE = 'The sign-in service is not answering. Try again in a minute.'
const NETWORK_MESSAGE = 'Could not reach the server. Check your connection and try again.'
const SUSPENDED_MESSAGE = 'This account is suspended. Contact an admin.'
const MAX_EMAIL = 254

/** The address trimmed and lowercased; '' when it is not text. */
export function normalizeEmail(text) {
  return typeof text === 'string' ? text.trim().toLowerCase() : ''
}

/** { ok: true, email } or { ok: false, message } for the address typed on the login page. */
export function checkEmail(text) {
  const email = normalizeEmail(text)
  if (!email) return { ok: false, message: 'Type your email address.' }
  const shape = /^[^\s@,;]+@[^\s@,;.]+(\.[^\s@,;.]+)+$/
  if (email.length > MAX_EMAIL || !shape.test(email)) return { ok: false, message: 'That does not look like an email address.' }
  return { ok: true, email }
}

/** Only the digits of what was typed or pasted, at most CODE_LENGTH of them. */
export function normalizeCode(text) {
  return String(text ?? '').replace(/\D/g, '').slice(0, CODE_LENGTH)
}

/** { ok: true, code } for a full code, otherwise { ok: false, message }. */
export function checkCode(text) {
  const code = normalizeCode(text)
  return code.length === CODE_LENGTH
    ? { ok: true, code }
    : { ok: false, message: `Type the ${CODE_LENGTH}-digit code from the email.` }
}

/** Whole seconds left before another code may be asked for; 0 when the wait is over or nothing was sent. */
export function resendWait(sentAt, now) {
  if (sentAt == null) return 0
  const left = RESEND_WAIT_SECONDS - Math.floor((now - sentAt) / 1000)
  return Math.min(RESEND_WAIT_SECONDS, Math.max(0, left))
}

/** The count after one more wrong code, and whether the page should ask for a new code. */
export function afterWrongCode(count) {
  const next = count + 1
  return { count: next, askNew: next >= MAX_WRONG_CODES }
}

const text = (e) => String(e?.message ?? '')
const isBanned = (e) => e?.code === 'user_banned' || /user is banned|user_banned/i.test(text(e))
const isRateLimited = (e) =>
  e?.status === 429 || e?.code === 'over_email_send_rate_limit' || e?.code === 'over_request_rate_limit' ||
  /rate limit|you can only request this after/i.test(text(e))
// Supabase's client marks both a lost connection (status 0) and a 502, 503 or 504 answer as AuthRetryableFetchError.
const isDown = (e) => [502, 503, 504].includes(e?.status)
const isNetwork = (e) => (e?.name === 'AuthRetryableFetchError' && !e?.status) || /failed to fetch|network/i.test(text(e))

/**
 * What the page does after asking for a code. Any other failure, including an address that is not on the
 * access list, gets the same neutral answer, so the page cannot be used to find out who is invited.
 * (A real server outage looks the same; it is only logged.)
 */
export function sendCodeOutcome(error) {
  if (!error) return { kind: 'sent', message: SENT_MESSAGE }
  if (isBanned(error)) return { kind: 'suspended', message: SUSPENDED_MESSAGE }
  if (isDown(error)) return { kind: 'error', message: DOWN_MESSAGE }
  if (isNetwork(error)) return { kind: 'error', message: NETWORK_MESSAGE }
  if (isRateLimited(error)) return { kind: 'wait', message: 'Wait a minute before asking for another code.' }
  return { kind: 'sent', message: SENT_MESSAGE }
}

/** What the page does after the code is typed: ok, wrong, wait, suspended or error (with the message to show). */
export function verifyOutcome(error) {
  if (!error) return { kind: 'ok' }
  if (isBanned(error)) return { kind: 'suspended', message: SUSPENDED_MESSAGE }
  if (isDown(error)) return { kind: 'error', message: DOWN_MESSAGE }
  if (isNetwork(error)) return { kind: 'error', message: NETWORK_MESSAGE }
  if (isRateLimited(error)) return { kind: 'wait', message: 'Too many tries. Wait a few minutes and ask for a new code.' }
  if (error.code === 'otp_expired' || /expired or is invalid|invalid.*token|token.*invalid/i.test(text(error))) {
    return { kind: 'wrong', message: 'That code is wrong or has expired. Check it or ask for a new one.' }
  }
  return { kind: 'error', message: 'Something went wrong. Try again.' }
}
