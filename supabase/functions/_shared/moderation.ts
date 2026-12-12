// Checking uploads before they reach anyone else (docs/adr/0017). parse-recipe asks Gemini, in the
// call it already makes, whether the upload is a recipe and whether its content is acceptable, and
// sets Gemini's own safety filters. Pure, no I/O; tested in src/tests/moderation.test.js.
//
// moderationVerdict(reply)  'unsafe_content' (flagged for an admin), 'not_a_recipe' (rejected), or
//                           null when the reply passes or doesn't say (the other checks decide).
// blockedVerdict(why)       'unsafe_content' when Gemini withheld its reply for its content, else null.
// safetySettings(waived)    Gemini's safety settings; waived after an admin approved the upload.
// photoVerdict(reply, why) 'ok', 'flagged' or 'unclear' for a food photo (ADR 0017 step e).
// IMAGE_CHECK_PROMPT, batchImages, combineVerdicts, imageAction: the check of the images fetched
// from a recipe site, before they are kept (ADR 0017 step e, part 3).
// cleanReviewNote(raw)      an admin's note on a decision: plain text, at most REVIEW_NOTE_MAX.

import { cleanText } from './recipeOutput.ts'

export type Verdict = 'not_a_recipe' | 'unsafe_content' | 'personal_data'

export const REVIEW_NOTE_MAX = 300

// Gemini's finishReason / blockReason values that mean "withheld for its content". SPII (personal
// data) is left to the personal-data check of ADR 0017 step (d); OTHER is too vague to flag on.
const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT'])

const SAFETY_CATEGORIES = [
  'HARM_CATEGORY_SEXUALLY_EXPLICIT',
  'HARM_CATEGORY_HARASSMENT',
  'HARM_CATEGORY_HATE_SPEECH',
  'HARM_CATEGORY_DANGEROUS_CONTENT',
]

/** true or false from a boolean or the text "true" / "false"; anything else is null. */
function flag(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw
  if (typeof raw !== 'string') return null
  const text = raw.trim().toLowerCase()
  return text === 'true' ? true : text === 'false' ? false : null
}

export function moderationVerdict(raw: unknown): Verdict | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const reply = raw as Record<string, unknown>
  // Unacceptable content goes to an admin even when it isn't a recipe either.
  if (flag(reply.content_ok) === false) return 'unsafe_content'
  if (flag(reply.is_recipe) === false) return 'not_a_recipe'
  // Someone's contact details (ADR 0017 step d): rejected, and the files are deleted straight away.
  if (flag(reply.personal_data) === true) return 'personal_data'
  return null
}

// Added to the recipe read in parse-recipe. Names the things that count and the things that do not,
// so a recipe author's name or a brand is never rejected.
export const PERSONAL_DATA_PROMPT = `- "personal_data": true if it contains someone's personal contact or account details: a person's name together with a home address, a phone number, an email address, or an order, customer or account number (for example a delivery label, an invoice, or a note such as "call Anna on 06 1234 5678"). false otherwise. The recipe's author, a chef, a brand, a publisher, a shop and a company's public address or website do not count.`

export function blockedVerdict(why: string): Verdict | null {
  return BLOCKED.has(why) ? 'unsafe_content' : null
}

// Blocks medium and above in each category. Once an admin has approved an upload, the optional
// filters are off; Gemini's fixed filters (such as child abuse material) cannot be switched off.
export function safetySettings(waived: boolean) {
  const threshold = waived ? 'BLOCK_NONE' : 'BLOCK_MEDIUM_AND_ABOVE'
  return SAFETY_CATEGORIES.map((category) => ({ category, threshold }))
}

export type PhotoVerdict = 'ok' | 'flagged' | 'unclear'

// A food photo is shown to others only on 'ok'. 'flagged' (Gemini withheld its reply, or says the
// content is not acceptable) is held for an admin. Anything else, including a missing answer or a
// missing content_ok, is 'unclear': the photo stays hidden and the check runs again later.
export function photoVerdict(raw: unknown, why: string | null): PhotoVerdict {
  if (why && BLOCKED.has(why)) return 'flagged'
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'unclear'
  const reply = raw as Record<string, unknown>
  const ok = flag(reply.content_ok)
  // Documents, ID or bank cards, bills or contact details in the picture (ADR 0017 step d): held for an admin.
  if (ok !== null && flag(reply.personal_data) === true) return 'flagged'
  return ok === true ? 'ok' : ok === false ? 'flagged' : 'unclear'
}

// Images fetched from a recipe site are sent to Gemini together; this asks only the safety question.
export const IMAGE_CHECK_PROMPT = `These are photos from a recipe web page. Do not describe them.
Reply with JSON only, exactly in this shape: {"content_ok": true}
Set "content_ok" to false if any of the photos shows nudity or sexual content, graphic violence or injury, or hateful symbols or text; otherwise true.`

// A photo of a cooked dish (docs/adr/0022): only the safety questions, no dish suggestion. The reply goes
// through photoVerdict() like a food photo's.
export const PHOTO_CHECK_PROMPT = `This is a photo someone took of a dish they cooked. Do not describe it.
Reply with JSON only, exactly in this shape: {"content_ok": true, "personal_data": false}
Set "content_ok" to false if the photo shows nudity or sexual content, graphic violence or injury, or hateful symbols or text, whatever else is in it; otherwise true.
Set "personal_data" to true if the photo clearly shows an ID card, passport or driving licence, a bank card or payment card, a bill, letter or other document with a name, or a readable phone number, email address or home address. Faces and people alone do not count.`

/** Indices of the images grouped in order into calls of at most maxCount images and maxBytes; one bigger than maxBytes goes alone. */
export function batchImages(sizes: number[], maxBytes: number, maxCount: number): number[][] {
  const batches: number[][] = []
  let current: number[] = []
  let bytes = 0
  for (let i = 0; i < sizes.length; i++) {
    if (current.length > 0 && (current.length >= maxCount || bytes + sizes[i] > maxBytes)) {
      batches.push(current)
      current = []
      bytes = 0
    }
    current.push(i)
    bytes += sizes[i]
  }
  if (current.length > 0) batches.push(current)
  return batches
}

/** One verdict for all the calls: flagged beats unclear, unclear beats ok; nothing to check is ok. */
export function combineVerdicts(verdicts: PhotoVerdict[]): PhotoVerdict {
  if (verdicts.includes('flagged')) return 'flagged'
  if (verdicts.includes('unclear')) return 'unclear'
  return 'ok'
}

/** What to do with the images: keep them, flag the recipe for an admin (images stay, admin-only), or discard them. */
export function imageAction(verdict: PhotoVerdict): 'keep' | 'flag' | 'discard' {
  return verdict === 'ok' ? 'keep' : verdict === 'flagged' ? 'flag' : 'discard'
}

export function cleanReviewNote(raw: unknown): string {
  return (cleanText(raw) ?? '').slice(0, REVIEW_NOTE_MAX)
}
