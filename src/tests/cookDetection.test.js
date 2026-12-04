import { describe, it, expect } from 'vitest'
import { COOK_RULES, cookMethod, interactionWindows, cookFeatures, cooksToAsk, checkInTitle } from '@/lib/cookDetection'

const min = 60_000

describe('COOK_RULES (ADR 0014 point 1)', () => {
  it('holds the thresholds in one place', () => {
    expect(COOK_RULES).toEqual({
      wakeLockMinutes: 5, visibleMinutes: 15, windowMinutes: 5, minWindows: 3, spanHours: 3, cooldownHours: 12,
    })
  })
})

describe('interactionWindows', () => {
  it('counts the separate 5-minute windows that had a tap or scroll', () => {
    const start = 1_000_000
    expect(interactionWindows([start, start + 1 * min, start + 6 * min, start + 11 * min, start + 11.5 * min], start)).toBe(3)
  })
  it('is 0 without interaction', () => {
    expect(interactionWindows([], 0)).toBe(0)
    expect(interactionWindows(undefined, 0)).toBe(0)
  })
})

describe('cookMethod', () => {
  it('is wake_lock with the screen kept on for 5 minutes while visible', () => {
    expect(cookMethod({ visibleMs: 5 * min, wakeLockMs: 5 * min, windows: 0 })).toBe('wake_lock')
  })
  it('is long_view after 15 visible minutes with interaction in 3 windows', () => {
    expect(cookMethod({ visibleMs: 15 * min, wakeLockMs: 0, windows: 3 })).toBe('long_view')
  })
  it('is nothing for a long view with too little interaction (a tab left open)', () => {
    expect(cookMethod({ visibleMs: 40 * min, wakeLockMs: 0, windows: 2 })).toBeNull()
  })
  it('is nothing for a short look, or a short wake lock', () => {
    expect(cookMethod({ visibleMs: 14 * min, wakeLockMs: 0, windows: 5 })).toBeNull()
    expect(cookMethod({ visibleMs: 10 * min, wakeLockMs: 4 * min, windows: 1 })).toBeNull()
  })
  it('prefers wake_lock when both apply', () => {
    expect(cookMethod({ visibleMs: 20 * min, wakeLockMs: 6 * min, windows: 4 })).toBe('wake_lock')
  })
  it('is nothing without data', () => {
    expect(cookMethod(undefined)).toBeNull()
  })
})

describe('cookFeatures', () => {
  it('rounds the numbers kept for tuning (ADR 0014 point 2)', () => {
    expect(cookFeatures({ visibleMs: 15.26 * min, wakeLockMs: 0.04 * min, windows: 3 }, { inThisWeek: true, phone: true })).toEqual({
      visible_minutes: 15.3, wake_lock_minutes: 0, interaction_windows: 3, in_this_week: true, device: 'phone',
    })
  })
  it('says computer when not a phone', () => {
    expect(cookFeatures({ visibleMs: 0, wakeLockMs: 0, windows: 0 }, {}).device).toBe('computer')
  })
})

describe('cooksToAsk (check-in, ADR 0014 point 3)', () => {
  const now = Date.parse('2026-12-04T20:00:00Z')
  const cook = (id, recipe, hoursAgo, shown = 0) => ({ id, recipe_id: recipe, recipe_name: recipe.toUpperCase(), detected_at: new Date(now - hoursAgo * 3_600_000).toISOString(), shown_count: shown })
  const list = [cook('c1', 'stew', 3), cook('c2', 'tacos', 0.5), cook('c3', 'soup', 30, 1), cook('c4', 'pie', 24 * 8), cook('c5', 'rice', 5, 2)]

  it('asks about cooks at least an hour old, from the last 7 days, shown fewer than 2 times, oldest first', () => {
    expect(cooksToAsk(list, { now }).map(c => c.id)).toEqual(['c3', 'c1'])
  })
  it('waits while the person is still on that recipe', () => {
    expect(cooksToAsk(list, { now, currentRecipeId: 'stew' }).map(c => c.id)).toEqual(['c3'])
  })
  it('is empty without cooks', () => {
    expect(cooksToAsk(undefined, { now })).toEqual([])
  })
})

describe('checkInTitle', () => {
  it('names the recipe for one', () => {
    expect(checkInTitle([{ recipe_name: 'Lentil stew' }])).toBe('It looks like you cooked Lentil stew. How was it?')
  })
  it('counts them for several', () => {
    expect(checkInTitle([{ recipe_name: 'A' }, { recipe_name: 'B' }])).toBe('You may have cooked 2 recipes. How were they?')
  })
  it('falls back without a name', () => {
    expect(checkInTitle([{ recipe_name: null }])).toBe('It looks like you cooked a recipe. How was it?')
  })
})
