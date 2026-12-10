// The comment check (docs/adr/0017 step d, decided 10 Dec 2026): a comment with an email address or a
// phone number is refused before it is sent. A rule, not Gemini. It is a courtesy in the app, not a
// guarantee: the Report button covers whatever gets through. Pure; tested in src/tests/personalData.test.js.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/

// Digits with the usual separators (space, dot, dash, brackets), 9 to 15 digits in all.
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]{6,}\d/g

/** 'email', 'phone' or null: the first kind of contact detail found in the text. */
export function findPersonalData(text) {
  if (typeof text !== 'string' || text === '') return null
  if (EMAIL.test(text)) return 'email'
  for (const match of text.match(PHONE_CANDIDATE) ?? []) {
    const digits = match.replace(/\D/g, '').length
    if (digits >= 9 && digits <= 15) return 'phone'
  }
  return null
}

/** What to tell the person whose comment was refused. */
export function personalDataMessage(kind) {
  const what = kind === 'email' ? 'an email address' : 'a phone number'
  return `Your comment has ${what} in it. Please remove it: comments are not the place for personal details.`
}
