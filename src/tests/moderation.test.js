// @vitest-environment node
// Checking uploads before they reach anyone else (docs/adr/0017): parse-recipe asks Gemini whether
// an upload is a recipe and whether its content is acceptable, in the call it already makes.
import { describe, it, expect } from 'vitest'
import {
  moderationVerdict, blockedVerdict, safetySettings, cleanReviewNote, REVIEW_NOTE_MAX, photoVerdict,
  IMAGE_CHECK_PROMPT, batchImages, combineVerdicts, imageAction, PHOTO_CHECK_PROMPT,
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

// Images fetched from a recipe site (ADR 0017 step e, part 3): the cover and step photos of one
// import go to Gemini together before they are kept.
describe('IMAGE_CHECK_PROMPT', () => {
  it('asks only whether the images are acceptable, as JSON', () => {
    expect(IMAGE_CHECK_PROMPT).toMatch(/"content_ok"/)
    expect(IMAGE_CHECK_PROMPT).toMatch(/nudity|sexual/i)
    expect(IMAGE_CHECK_PROMPT).toMatch(/JSON/)
  })
})

describe('batchImages', () => {
  it('groups images in order so no call is over the size or count limit', () => {
    expect(batchImages([5, 5, 5], 10, 10)).toEqual([[0, 1], [2]])
    expect(batchImages([1, 1, 1, 1, 1], 100, 2)).toEqual([[0, 1], [2, 3], [4]])
  })

  it('sends an image bigger than the limit on its own', () => {
    expect(batchImages([3, 50, 3], 10, 10)).toEqual([[0], [1], [2]])
  })

  it('returns nothing for no images', () => {
    expect(batchImages([], 10, 10)).toEqual([])
  })
})

describe('combineVerdicts', () => {
  it('is flagged if any batch was flagged, even when another was unclear', () => {
    expect(combineVerdicts(['ok', 'flagged', 'unclear'])).toBe('flagged')
  })

  it('is unclear if any batch was unclear and none was flagged', () => {
    expect(combineVerdicts(['ok', 'unclear'])).toBe('unclear')
  })

  it('is ok only when every batch was ok, or there was nothing to check', () => {
    expect(combineVerdicts(['ok', 'ok'])).toBe('ok')
    expect(combineVerdicts([])).toBe('ok')
  })
})

describe('imageAction', () => {
  it('keeps checked images, flags the recipe for flagged ones, and discards unchecked ones', () => {
    expect(imageAction('ok')).toBe('keep')
    expect(imageAction('flagged')).toBe('flag')
    expect(imageAction('unclear')).toBe('discard')
  })
})

// The check of a photo of a cooked dish (docs/adr/0022): only the safety questions, no dish suggestion.
describe('PHOTO_CHECK_PROMPT', () => {
  it('asks for JSON with content_ok and personal_data only', () => {
    expect(PHOTO_CHECK_PROMPT).toMatch(/JSON only/)
    expect(PHOTO_CHECK_PROMPT).toContain('"content_ok"')
    expect(PHOTO_CHECK_PROMPT).toContain('"personal_data"')
    expect(PHOTO_CHECK_PROMPT).not.toContain('"dishes"')
  })
  it('names what is not acceptable and what is fine', () => {
    expect(PHOTO_CHECK_PROMPT).toMatch(/nudity|sexual/)
    expect(PHOTO_CHECK_PROMPT).toMatch(/violence/)
    expect(PHOTO_CHECK_PROMPT).toMatch(/ID card|passport/)
    expect(PHOTO_CHECK_PROMPT).toMatch(/Faces and people alone/)
  })
  it('gives a verdict with photoVerdict, as for food photos', () => {
    expect(photoVerdict({ content_ok: true, personal_data: false }, null)).toBe('ok')
    expect(photoVerdict({ content_ok: true, personal_data: true }, null)).toBe('flagged')
    expect(photoVerdict({ content_ok: false, personal_data: false }, null)).toBe('flagged')
  })
})
