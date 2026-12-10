// @vitest-environment node
// The personal-data check (docs/adr/0017 step d, decided 10 Dec 2026): recipes with someone's contact
// details are rejected; food photos showing documents, cards or contact details are held for an admin.
// Faces are not checked.
import { describe, it, expect } from 'vitest'
import {
  moderationVerdict, photoVerdict, PERSONAL_DATA_PROMPT,
} from '../../supabase/functions/_shared/moderation.ts'
import { DISH_PROMPT } from '../../supabase/functions/_shared/dishes.ts'

describe('moderationVerdict and personal data', () => {
  it('rejects a recipe Gemini says holds personal data', () => {
    expect(moderationVerdict({ is_recipe: true, content_ok: true, personal_data: true })).toBe('personal_data')
    expect(moderationVerdict({ is_recipe: true, content_ok: true, personal_data: ' True ' })).toBe('personal_data')
  })

  it('passes a recipe without personal data, or when Gemini does not say', () => {
    expect(moderationVerdict({ is_recipe: true, content_ok: true, personal_data: false })).toBeNull()
    expect(moderationVerdict({ is_recipe: true, content_ok: true })).toBeNull()
    expect(moderationVerdict({ is_recipe: true, content_ok: true, personal_data: 'maybe' })).toBeNull()
  })

  it('lets unsafe content and not-a-recipe win over personal data', () => {
    expect(moderationVerdict({ is_recipe: true, content_ok: false, personal_data: true })).toBe('unsafe_content')
    expect(moderationVerdict({ is_recipe: false, content_ok: true, personal_data: true })).toBe('not_a_recipe')
  })
})

describe('PERSONAL_DATA_PROMPT', () => {
  it('asks for a personal_data field and names what counts and what does not', () => {
    expect(PERSONAL_DATA_PROMPT).toMatch(/"personal_data"/)
    expect(PERSONAL_DATA_PROMPT).toMatch(/phone/i)
    expect(PERSONAL_DATA_PROMPT).toMatch(/email/i)
    expect(PERSONAL_DATA_PROMPT).toMatch(/address/i)
    expect(PERSONAL_DATA_PROMPT).toMatch(/author/i)
  })
})

describe('photoVerdict and personal data', () => {
  it('holds a food photo Gemini says shows documents, cards or contact details', () => {
    expect(photoVerdict({ content_ok: true, personal_data: true }, null)).toBe('flagged')
    expect(photoVerdict({ content_ok: true, personal_data: 'true' }, null)).toBe('flagged')
  })

  it('does not change the other outcomes', () => {
    expect(photoVerdict({ content_ok: true, personal_data: false }, null)).toBe('ok')
    expect(photoVerdict({ content_ok: true }, null)).toBe('ok')
    expect(photoVerdict({ personal_data: false }, null)).toBe('unclear')
    expect(photoVerdict({ content_ok: false, personal_data: false }, null)).toBe('flagged')
  })
})

describe('DISH_PROMPT and personal data', () => {
  it('asks about documents, cards and contact details, and leaves faces out', () => {
    expect(DISH_PROMPT).toMatch(/"personal_data"/)
    expect(DISH_PROMPT).toMatch(/ID card|bank card/i)
    expect(DISH_PROMPT).toMatch(/not.*(faces|people)|faces.*not/i)
  })
})
