// @vitest-environment node
// Share links (docs/adr/0020, decided 12 Dec 2026): what the public page may show, and when a link works.
import { describe, it, expect } from 'vitest'
import {
  LINK_DAYS, LINK_DAILY_LIMIT, JOIN_REPLY, isLinkToken, linkUrl, linkState, daysLeft, publicRecipeView,
} from '../../supabase/functions/_shared/sharedRecipe.ts'

const token = 'a'.repeat(64)
const DAY = 86_400_000
const now = Date.parse('2026-12-12T10:00:00Z')
const iso = (ms) => new Date(ms).toISOString()

describe('settings', () => {
  it('links last 30 days and at most 20 can be made a day', () => {
    expect(LINK_DAYS).toBe(30)
    expect(LINK_DAILY_LIMIT).toBe(20)
  })
  it('the join reply is the same for every address (it cannot reveal who has an account)', () => {
    expect(JOIN_REPLY).toBeTypeOf('string')
    expect(JOIN_REPLY).not.toMatch(/already|account|member|exists/i)
  })
})

describe('isLinkToken', () => {
  it('accepts 64 lowercase hex characters only', () => {
    expect(isLinkToken(token)).toBe(true)
    expect(isLinkToken('0123456789abcdef'.repeat(4))).toBe(true)
  })
  it('rejects anything else', () => {
    for (const bad of ['', 'abc', 'A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), `${'a'.repeat(63)}/`, 'g'.repeat(64), null, undefined, 5, {}]) {
      expect(isLinkToken(bad)).toBe(false)
    }
  })
})

describe('linkUrl', () => {
  it('puts the token under /r/ on the app address', () => {
    expect(linkUrl('https://apicius.example', token)).toBe(`https://apicius.example/r/${token}`)
    expect(linkUrl('https://apicius.example///', token)).toBe(`https://apicius.example/r/${token}`)
  })
})

describe('linkState', () => {
  const link = { expires_at: iso(now + 5 * DAY), revoked_at: null }
  const recipe = { status: 'ready', owner_suspended: false }

  it('works for an active link to a ready recipe', () => {
    expect(linkState(link, recipe, now)).toBe('ok')
  })
  it('stops when revoked', () => {
    expect(linkState({ ...link, revoked_at: iso(now - DAY) }, recipe, now)).toBe('revoked')
  })
  it('stops at the expiry time', () => {
    expect(linkState({ ...link, expires_at: iso(now) }, recipe, now)).toBe('expired')
    expect(linkState({ ...link, expires_at: iso(now - 1) }, recipe, now)).toBe('expired')
    expect(linkState({ ...link, expires_at: iso(now + 1) }, recipe, now)).toBe('ok')
  })
  it('stops when the recipe is not shown to people: missing, held, flagged, rejected, still being read, failed', () => {
    expect(linkState(link, null, now)).toBe('unavailable')
    for (const status of ['held', 'flagged', 'rejected', 'pending', 'processing', 'failed']) {
      expect(linkState(link, { ...recipe, status }, now)).toBe('unavailable')
    }
  })
  it('stops when the recipe owner is suspended', () => {
    expect(linkState(link, { ...recipe, owner_suspended: true }, now)).toBe('unavailable')
  })
  it('revoked or expired is reported before the recipe problems', () => {
    expect(linkState({ ...link, revoked_at: iso(now - DAY) }, null, now)).toBe('revoked')
    expect(linkState({ ...link, expires_at: iso(now - DAY) }, { ...recipe, status: 'held' }, now)).toBe('expired')
  })
  it('treats a missing or unreadable link as unavailable', () => {
    expect(linkState(null, recipe, now)).toBe('unavailable')
    expect(linkState({ expires_at: 'not a date', revoked_at: null }, recipe, now)).toBe('expired')
  })
})

describe('daysLeft', () => {
  it('rounds up to whole days and never goes below 0', () => {
    expect(daysLeft(iso(now + 30 * DAY), now)).toBe(30)
    expect(daysLeft(iso(now + 29 * DAY + 1000), now)).toBe(30)
    expect(daysLeft(iso(now + 1), now)).toBe(1)
    expect(daysLeft(iso(now - DAY), now)).toBe(0)
    expect(daysLeft('nonsense', now)).toBe(0)
  })
})

describe('publicRecipeView', () => {
  const recipe = {
    id: 'r1', uploaded_by: 'u1', filename: 'secret.pdf', storage_path: 'recipes/u1/x.pdf', cover_path: 'covers/u1/x.jpg',
    page_photos: ['pages/u1/1.jpg'], page_images: ['p.jpg'], ingredient_fingerprint: 'abc', rejection_reason: null,
    cookbook_title: 'My Book', cookbook_page: '12', copied_from: 'r0', edited_by: 'u2', household_id: 'h1',
    name: 'Soup', source_name: 'HelloFresh', prep_time_minutes: 10, cook_time_minutes: 20, servings: 2,
    difficulty: 'Easy', cuisine: 'French', course: 'Soups', protein_source: null, tags: ['quick'],
    steps: ['Chop.', 'Boil.'],
    calories_kcal: 300, fat_g: 10, saturated_fat_g: 2, carbs_g: 30, sugar_g: 5, fibre_g: 4, protein_g: 12, salt_g: 1.1,
    nutrition_estimated: ['calories_kcal'],
  }
  const ingredients = [
    { id: 'i2', recipe_id: 'r1', name: 'salt', canonical_name: 'salt', quantity: 1, unit: 'tsp', preparation: null, display_order: 2, weight_g: 6 },
    { id: 'i1', recipe_id: 'r1', name: 'onion', canonical_name: 'onion', quantity: 1, unit: null, preparation: 'diced', display_order: 1 },
  ]

  it('shows the recipe, the cover link and the source name', () => {
    const v = publicRecipeView(recipe, ingredients, 'https://signed.example/cover.jpg')
    expect(v.name).toBe('Soup')
    expect(v.source_name).toBe('HelloFresh')
    expect(v.cover_url).toBe('https://signed.example/cover.jpg')
    expect(v.prep_time_minutes).toBe(10)
    expect(v.cook_time_minutes).toBe(20)
    expect(v.servings).toBe(2)
    expect(v.steps).toEqual(['Chop.', 'Boil.'])
    expect(v.tags).toEqual(['quick'])
  })
  it('lists ingredients in display order with only name, quantity, unit, preparation and weight', () => {
    const v = publicRecipeView(recipe, ingredients, null)
    expect(v.ingredients).toEqual([
      { name: 'onion', quantity: 1, unit: null, preparation: 'diced', weight_g: null },
      { name: 'salt', quantity: 1, unit: 'tsp', preparation: null, weight_g: 6 },
    ])
  })
  it('gives the nutrition values and which are estimates', () => {
    const v = publicRecipeView(recipe, ingredients, null)
    expect(v.nutrition).toEqual({
      calories_kcal: 300, fat_g: 10, saturated_fat_g: 2, carbs_g: 30, sugar_g: 5, fibre_g: 4, protein_g: 12, salt_g: 1.1,
      estimated: ['calories_kcal'],
    })
  })
  it('never contains files, ids, people or other internal fields', () => {
    const v = publicRecipeView(recipe, ingredients, null)
    const text = JSON.stringify(v)
    for (const secret of ['r1', 'u1', 'u2', 'h1', 'secret.pdf', 'recipes/u1', 'covers/u1', 'pages/u1', 'abc', 'My Book', 'canonical', 'i1', 'i2']) {
      expect(text).not.toContain(secret)
    }
    expect(Object.keys(v).sort()).toEqual([
      'cook_time_minutes', 'cover_url', 'cuisine', 'difficulty', 'ingredients', 'name', 'nutrition',
      'prep_time_minutes', 'servings', 'source_name', 'steps', 'tags',
    ])
  })
  it('copes with a bare recipe', () => {
    const v = publicRecipeView({ name: 'X' }, undefined, undefined)
    expect(v.name).toBe('X')
    expect(v.cover_url).toBeNull()
    expect(v.ingredients).toEqual([])
    expect(v.steps).toEqual([])
    expect(v.tags).toEqual([])
    expect(v.nutrition.calories_kcal).toBeNull()
    expect(v.nutrition.estimated).toEqual([])
  })
  it('keeps only text in steps and tags', () => {
    const v = publicRecipeView({ name: 'X', steps: ['ok', 5, null, { a: 1 }], tags: ['a', 7] }, [], null)
    expect(v.steps).toEqual(['ok'])
    expect(v.tags).toEqual(['a'])
  })
})
