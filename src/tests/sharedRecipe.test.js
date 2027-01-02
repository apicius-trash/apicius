// @vitest-environment node
// Share links (docs/adr/0020, decided 12 Dec 2026): what the public page may show, and when a link works.
import { describe, it, expect } from 'vitest'
import {
  LINK_DAYS, LINK_DAILY_LIMIT, JOIN_REPLY, isLinkToken, linkUrl, linkState, daysLeft, publicRecipeView, publicSwapOptions,
  RATE_LIMITS, viewPurpose, sharerFirstName,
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
      { name: 'onion', quantity: 1, unit: null, preparation: 'diced', weight_g: null, amount_estimated: false },
      { name: 'salt', quantity: 1, unit: 'tsp', preparation: null, weight_g: 6, amount_estimated: false },
    ])
  })
  it('marks an amount that was only guessed from a video (ADR 0036), and nothing else', () => {
    const rows = [
      { name: 'a', quantity: 1, amount_estimated: true, display_order: 1 },
      { name: 'b', quantity: 1, amount_estimated: 'true', display_order: 2 },
      { name: 'c', quantity: 1, display_order: 3 },
    ]
    const v = publicRecipeView(recipe, rows, null)
    expect(v.ingredients.map(i => i.amount_estimated)).toEqual([true, false, false])
  })
  it('names the creator of a video recipe, and has null for any other recipe', () => {
    expect(publicRecipeView({ ...recipe, from_video: true, video_creator: '@nina.cooks' }, ingredients, null).video_creator).toBe('@nina.cooks')
    expect(publicRecipeView(recipe, ingredients, null).video_creator).toBeNull()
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
      'cook_time_minutes', 'cover_url', 'cuisine', 'diet', 'difficulty', 'dish_history', 'ingredients', 'name', 'nutrition',
      'original_name', 'original_name_romanized',
      'prep_time_minutes', 'protein_source', 'servings', 'source_name', 'steps', 'swaps', 'tags', 'video_creator',
    ])
  })
  it('sends the original name when there is one (idea-original-name)', () => {
    expect(publicRecipeView({ ...recipe, original_name: '소고기 비빔밥' }, ingredients, null).original_name).toBe('소고기 비빔밥')
    expect(publicRecipeView(recipe, ingredients, null).original_name).toBeNull()
  })
  it('sends how the original name sounds', () => {
    expect(publicRecipeView({ ...recipe, original_name: 'แกงป่า', original_name_romanized: 'kaeng pa' }, ingredients, null).original_name_romanized).toBe('kaeng pa')
  })
  it('shows the history of the dish, and only its four parts', () => {
    const dish_history = { dish: 'tacos', text: 'Tacos are old.', title: 'Taco', url: 'https://en.wikipedia.org/wiki/Taco' }
    expect(publicRecipeView({ ...recipe, dish_history: { ...dish_history, secret: 'x' } }, ingredients, null).dish_history).toEqual(dish_history)
    expect(publicRecipeView(recipe, ingredients, null).dish_history).toBeNull()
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

const swapRow = (over = {}) => ({
  id: 's1', recipe_id: 'r1', created_by: 'u9', created_at: '2026-12-01T10:00:00Z', direction: 'to_vegetarian', batch: 1, position: 1,
  title: 'Halloumi', summary: 'Fried halloumi instead of chicken.',
  changes: [
    { kind: 'portion', replaces: ['Chicken thighs'], add: { name: 'Halloumi', canonical_name: 'halloumi', quantity: 400, unit: 'g', preparation: 'sliced', weight_g: 400, secret: 'x' }, extra: 'x' },
    { kind: 'shared', replaces: ['Chicken stock'], add: { name: 'Vegetable stock', canonical_name: 'vegetable stock', quantity: 500, unit: 'mL', preparation: null } },
  ],
  steps_all: ['Fry the halloumi.'], steps_half: ['Fry the halloumi in a second pan.'],
  ...over,
})

describe('publicSwapOptions (ADR 0029: saved swap options on a link page)', () => {
  it('keeps the direction, title, summary, changes and steps, and nothing else', () => {
    const [o] = publicSwapOptions([swapRow()])
    expect(Object.keys(o).sort()).toEqual(['changes', 'direction', 'steps_all', 'steps_half', 'summary', 'title'])
    expect(o.direction).toBe('to_vegetarian')
    expect(o.title).toBe('Halloumi')
    expect(o.steps_all).toEqual(['Fry the halloumi.'])
    expect(o.steps_half).toEqual(['Fry the halloumi in a second pan.'])
  })
  it('keeps only the known fields of each change and of the ingredient it adds', () => {
    const [o] = publicSwapOptions([swapRow()])
    expect(o.changes[0]).toEqual({
      kind: 'portion', replaces: ['Chicken thighs'],
      add: { name: 'Halloumi', canonical_name: 'halloumi', quantity: 400, unit: 'g', preparation: 'sliced', weight_g: 400 },
    })
    expect(o.changes[1].add).toEqual({ name: 'Vegetable stock', canonical_name: 'vegetable stock', quantity: 500, unit: 'mL', preparation: null, weight_g: null })
  })
  it('keeps add_strict of a pair change', () => {
    const change = { kind: 'portion', replaces: ['Chicken thighs'], add: { name: 'Halloumi', quantity: 1 }, add_strict: { name: 'Tofu', quantity: 2 } }
    const [o] = publicSwapOptions([swapRow({ direction: 'mixed_vegetarian_vegan', changes: [change] })])
    expect(o.changes[0].add_strict.name).toBe('Tofu')
    expect(o.changes[0].add.name).toBe('Halloumi')
  })
  it('never contains ids, batches, positions or the person who asked', () => {
    const text = JSON.stringify(publicSwapOptions([swapRow()]))
    for (const secret of ['s1', 'r1', 'u9', 'created', 'batch', 'position', '"x"']) expect(text).not.toContain(secret)
  })
  it('lists options in the order they were suggested: batch, then position', () => {
    const rows = [
      swapRow({ title: 'C', batch: 2, position: 1 }), swapRow({ title: 'B', batch: 1, position: 2 }), swapRow({ title: 'A', batch: 1, position: 1 }),
    ]
    expect(publicSwapOptions(rows).map(o => o.title)).toEqual(['A', 'B', 'C'])
  })
  it('drops a row with an unknown direction, no title, or no changes, and does not repair it', () => {
    const rows = [
      swapRow({ direction: 'to_cheese' }), swapRow({ title: '' }), swapRow({ title: 5 }), swapRow({ changes: [] }), swapRow({ changes: 'x' }), swapRow({ title: 'Good' }),
    ]
    expect(publicSwapOptions(rows).map(o => o.title)).toEqual(['Good'])
  })
  it('drops a change that is not portion or shared, or adds nothing usable, but keeps the rest of the option', () => {
    const o = publicSwapOptions([swapRow({ changes: [
      { kind: 'other', replaces: ['x'], add: { name: 'y' } },
      { kind: 'portion', replaces: ['Chicken'], add: { name: '' } },
      { kind: 'portion', replaces: ['Beef', 5], add: { name: 'Tofu' } },
    ] })])
    expect(o).toHaveLength(1)
    expect(o[0].changes).toEqual([
      { kind: 'portion', replaces: ['Chicken'], add: null },
      { kind: 'portion', replaces: ['Beef'], add: { name: 'Tofu', canonical_name: null, quantity: null, unit: null, preparation: null, weight_g: null } },
    ])
  })
  it('keeps only text in steps and replaces a missing summary by null', () => {
    const [o] = publicSwapOptions([swapRow({ summary: undefined, steps_all: ['ok', 3, null], steps_half: null })])
    expect(o.summary).toBeNull()
    expect(o.steps_all).toEqual(['ok'])
    expect(o.steps_half).toEqual([])
  })
  it('shows at most 12 options per family', () => {
    const rows = Array.from({ length: 15 }, (_, i) => swapRow({ title: `V${i}`, batch: 1 + Math.floor(i / 5), position: 1 + (i % 5) }))
      .concat([swapRow({ direction: 'to_vegan', title: 'Vegan one' })])
    const out = publicSwapOptions(rows)
    expect(out.filter(o => o.direction === 'to_vegetarian')).toHaveLength(12)
    expect(out.filter(o => o.direction === 'to_vegan')).toHaveLength(1)
  })
  it('copes with nothing', () => {
    expect(publicSwapOptions(null)).toEqual([])
    expect(publicSwapOptions(undefined)).toEqual([])
    expect(publicSwapOptions([null, 5, 'x'])).toEqual([])
  })
})

describe('publicRecipeView with swap options', () => {
  it('adds the diet, the protein and the cleaned options', () => {
    const v = publicRecipeView({ name: 'Stew', protein_source: 'Beef', diet: 'meat' }, [], null, [swapRow()])
    expect(v.diet).toBe('meat')
    expect(v.protein_source).toBe('Beef')
    expect(v.swaps).toHaveLength(1)
    expect(v.swaps[0].title).toBe('Halloumi')
  })
  it('an unknown diet is null and no rows means no options', () => {
    const v = publicRecipeView({ name: 'X', diet: 'pescatarian' }, [], null)
    expect(v.diet).toBeNull()
    expect(v.protein_source).toBeNull()
    expect(v.swaps).toEqual([])
  })
})

describe('viewPurpose (the Vercel preview function reads links for chat previews, docs/adr/0032)', () => {
  it('is preview only when the caller says so', () => {
    expect(viewPurpose('preview')).toBe('preview')
  })
  it('is an ordinary view for anything else', () => {
    for (const value of [undefined, null, 'view', 'PREVIEW', 5, {}]) expect(viewPurpose(value)).toBe('view')
  })
  it('previews get their own, higher limit per address, because they all come from Vercel', () => {
    expect(RATE_LIMITS.preview.max).toBeGreaterThan(RATE_LIMITS.view.max)
    expect(RATE_LIMITS.preview.seconds).toBe(60)
  })
})

// The join box on a link page names the person who shared (25 Dec 2026): their first name only, never the whole name.
describe('sharerFirstName', () => {
  it('gives the first name of a full name', () => {
    expect(sharerFirstName('Anna van Dijk')).toBe('Anna')
  })

  it('tidies spaces', () => {
    expect(sharerFirstName('  Anna   Smith ')).toBe('Anna')
  })

  it('gives null when there is no name', () => {
    expect(sharerFirstName('')).toBe(null)
    expect(sharerFirstName('   ')).toBe(null)
    expect(sharerFirstName(null)).toBe(null)
    expect(sharerFirstName(undefined)).toBe(null)
    expect(sharerFirstName(42)).toBe(null)
  })

  it('keeps a very long first word short', () => {
    expect(sharerFirstName('A'.repeat(50))).toHaveLength(30)
  })
})
