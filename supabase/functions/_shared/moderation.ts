// Checking uploads before they reach anyone else (docs/adr/0017). parse-recipe asks Gemini, in the
// call it already makes, whether the upload is a recipe and whether its content is acceptable, and
// sets Gemini's own safety filters. Pure, no I/O; tested in src/tests/moderation.test.js.
//
// moderationVerdict(reply)  'unsafe_content' (flagged for an admin), 'not_a_recipe' (rejected), or
//                           null when the reply passes or doesn't say (the other checks decide).
// blockedVerdict(why)       'unsafe_content' when Gemini withheld its reply for its content, else null.
// safetySettings(waived)    Gemini's safety settings; waived after an admin approved the upload.
// photoVerdict(reply, why) 'ok', 'flagged' or 'unclear' for a food photo (ADR 0017 step e).
// cleanReviewNote(raw)      an admin's note on a decision: plain text, at most REVIEW_NOTE_MAX.

import { cleanText } from './recipeOutput.ts'

export type Verdict = 'not_a_recipe' | 'unsafe_content'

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
  return null
}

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
  const ok = flag((raw as Record<string, unknown>).content_ok)
  return ok === true ? 'ok' : ok === false ? 'flagged' : 'unclear'
}

export function cleanReviewNote(raw: unknown): string {
  return (cleanText(raw) ?? '').slice(0, REVIEW_NOTE_MAX)
}
