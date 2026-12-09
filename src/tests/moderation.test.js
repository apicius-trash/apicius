// @vitest-environment node
// Checking uploads before they reach anyone else (docs/adr/0017): parse-recipe asks Gemini whether
// an upload is a recipe and whether its content is acceptable, in the call it already makes.
import { describe, it, expect } from 'vitest'
import {
  moderationVerdict, blockedVerdict, safetySettings, cleanReviewNote, REVIEW_NOTE_MAX, photoVerdict,
} from '../../supabase/functions/_shared/moderation.ts'

describe('moderationVerdict', () => {
  it('passes a recipe with acceptable content', () => {
    expect(moderationVerdict({ is_recipe: true, content_ok: true, name: 'Soup' })).toBeNull()
  })

  it('rejects something that is not a recipe', () => {
    expect(moderationVerdict({ is_recipe: false, content_ok: true })).toBe('not_a_recipe')
  })

  it('flags unacceptable content, even when it is also not a recipe', () => {
    expect(moderationVerdict({ is_recipe: true, content_ok: false })).toBe('unsafe_content')
    expect(moderationVerdict({ is_recipe: false, content_ok: false })).toBe('unsafe_content')
  })

  it('reads "false" written as text', () => {
    expect(moderationVerdict({ is_recipe: 'false', content_ok: 'true' })).toBe('not_a_recipe')
    expect(moderationVerdict({ is_recipe: true, content_ok: ' False ' })).toBe('unsafe_content')
  })

  it('leaves the decision to the other checks when the fields are missing or unclear', () => {
    expect(moderationVerdict({})).toBeNull()
    expect(moderationVerdict({ is_recipe: null, content_ok: 'maybe' })).toBeNull()
    expect(moderationVerdict({ is_recipe: 0, content_ok: 0 })).toBeNull()
  })

  it('ignores a reply that is not an object', () => {
    for (const raw of [null, undefined, 'false', 42, [false]]) expect(moderationVerdict(raw)).toBeNull()
  })
})

describe('blockedVerdict', () => {
  it('flags a reply Gemini withheld for its content', () => {
    for (const why of ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT']) {
      expect(blockedVerdict(why)).toBe('unsafe_content')
    }
  })

  it('leaves other empty replies as failures that can be retried', () => {
    for (const why of ['RECITATION', 'MAX_TOKENS', 'OTHER', 'SPII', 'STOP', 'unknown', '']) {
      expect(blockedVerdict(why)).toBeNull()
    }
  })
})

describe('safetySettings', () => {
  const categories = [
    'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_DANGEROUS_CONTENT',
  ]

  it('blocks medium and above in the four categories', () => {
    expect(safetySettings(false)).toEqual(categories.map((category) => ({ category, threshold: 'BLOCK_MEDIUM_AND_ABOVE' })))
  })

  it('blocks nothing optional once an admin has approved the upload', () => {
    expect(safetySettings(true)).toEqual(categories.map((category) => ({ category, threshold: 'BLOCK_NONE' })))
  })
})

describe('cleanReviewNote', () => {
  it('keeps a short plain note, trimmed', () => {
    expect(cleanReviewNote('  Reported to Offlimits on 7 Dec  ')).toBe('Reported to Offlimits on 7 Dec')
  })

  it('is empty when there is no note', () => {
    for (const raw of [undefined, null, '', '   ', 42, {}]) expect(cleanReviewNote(raw)).toBe('')
  })

  it('removes links, markup and hidden characters', () => {
    expect(cleanReviewNote('See <b>this</b> https://x.example/a​ now')).toBe('See this now')
  })

  it('cuts a long note to REVIEW_NOTE_MAX characters', () => {
    expect(cleanReviewNote('a'.repeat(REVIEW_NOTE_MAX + 50))).toHaveLength(REVIEW_NOTE_MAX)
  })
})

// Food photos (ADR 0017 step e): suggest-dish asks Gemini about the photo too. A photo is shown to
// others only on 'ok'; 'flagged' is held for an admin; 'unclear' stays hidden and is retried.
describe('photoVerdict', () => {
  it('passes a photo Gemini calls acceptable', () => {
    expect(photoVerdict({ content_ok: true, dishes: [] }, null)).toBe('ok')
    expect(photoVerdict({ content_ok: 'true' }, null)).toBe('ok')
  })

  it('flags a photo Gemini calls unacceptable', () => {
    expect(photoVerdict({ content_ok: false }, null)).toBe('flagged')
    expect(photoVerdict({ content_ok: ' False ' }, null)).toBe('flagged')
  })

  it('flags a photo whose reply Gemini withheld for its content', () => {
    expect(photoVerdict(null, 'SAFETY')).toBe('flagged')
    expect(photoVerdict(null, 'IMAGE_SAFETY')).toBe('flagged')
    expect(photoVerdict({ content_ok: true }, 'PROHIBITED_CONTENT')).toBe('flagged')
  })

  it('is unclear when there is no answer or it does not say', () => {
    expect(photoVerdict(null, null)).toBe('unclear')
    expect(photoVerdict(null, 'MAX_TOKENS')).toBe('unclear')
    expect(photoVerdict({}, null)).toBe('unclear')
    expect(photoVerdict({ content_ok: 'maybe' }, null)).toBe('unclear')
    expect(photoVerdict('true', null)).toBe('unclear')
  })

  it('never passes a photo just because the reply is missing the field', () => {
    expect(photoVerdict({ dishes: [{ name: 'Soup' }] }, null)).toBe('unclear')
  })
})
