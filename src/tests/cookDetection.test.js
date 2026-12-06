import { describe, it, expect } from 'vitest'
import { COOK_RULES, cookMethod, interactionWindows, cookFeatures, cooksToAsk, checkInTitle, cookedLabel, householdCookedLabel, tuningTables, yesShareLabel, cookedCardLabel, chunkIds } from '@/lib/cookDetection'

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

describe('cookedLabel', () => {
  it('shows times, people and the average rating', () => {
    expect(cookedLabel({ cooks: 14, people: 6, rating_avg: 4.27, rating_count: 9 }))
      .toBe('Cooked 14 times · by 6 people · ★ 4.3 (9 ratings)')
  })
  it('uses the singular for one', () => {
    expect(cookedLabel({ cooks: 1, people: 1, rating_avg: 5, rating_count: 1 }))
      .toBe('Cooked 1 time · by 1 person · ★ 5.0 (1 rating)')
  })
  it('leaves out the rating when there is none', () => {
    expect(cookedLabel({ cooks: 3, people: 2, rating_avg: null, rating_count: 0 })).toBe('Cooked 3 times · by 2 people')
  })
  it('returns null when nobody has cooked it', () => {
    expect(cookedLabel({ cooks: 0, people: 0, rating_avg: null, rating_count: 0 })).toBeNull()
    expect(cookedLabel(null)).toBeNull()
  })
  it('accepts numbers sent as strings', () => {
    expect(cookedLabel({ cooks: '2', people: '1', rating_avg: '3.5', rating_count: '2' }))
      .toBe('Cooked 2 times · by 1 person · ★ 3.5 (2 ratings)')
  })
})

describe('householdCookedLabel', () => {
  it('says once, or n times', () => {
    expect(householdCookedLabel(1)).toBe("You've cooked this once")
    expect(householdCookedLabel(3)).toBe("You've cooked this 3 times")
  })
  it('returns null for none', () => {
    expect(householdCookedLabel(0)).toBeNull()
    expect(householdCookedLabel(undefined)).toBeNull()
  })
})

describe('tuningTables (admin report, ADR 0014 point 8)', () => {
  const rows = [
    { signal: 'device', bucket: 'phone', sort: 1, cooks: 30, yes: 18, no: 6, unanswered: 6 },
    { signal: 'device', bucket: 'computer', sort: 2, cooks: 9, yes: 2, no: 3, unanswered: 4 },
    { signal: 'method', bucket: 'long_view', sort: 2, cooks: 4, yes: 0, no: 0, unanswered: 4 },
    { signal: 'method', bucket: 'wake_lock', sort: 1, cooks: 35, yes: 20, no: 9, unanswered: 6 },
    { signal: 'visible', bucket: '15–30', sort: 2, cooks: '12', yes: '7', no: '3', unanswered: '2' },
    { signal: 'something_new', bucket: 'x', sort: 1, cooks: 1, yes: 1, no: 0, unanswered: 0 },
  ]
  const tables = tuningTables(rows)

  it('keeps the signals in a fixed order, with titles, and leaves out unknown ones', () => {
    expect(tables.map(t => t.signal)).toEqual(['method', 'device', 'visible'])
    expect(tables[0].title).toBe('How it was noticed')
  })
  it('sorts buckets and gives them readable labels', () => {
    expect(tables[0].rows.map(r => r.label)).toEqual(['Screen kept on', 'Long view'])
    expect(tables[1].rows.map(r => r.label)).toEqual(['Phone', 'Computer'])
    expect(tables[2].rows[0].label).toBe('15–30')
  })
  it('works out the share of Yes among answered cooks', () => {
    const phone = tables[1].rows[0]
    expect(phone.answered).toBe(24)
    expect(phone.yesShare).toBeCloseTo(0.75)
    expect(tables[2].rows[0].yesShare).toBeCloseTo(0.7)
  })
  it('flags rows with fewer than 10 answers, and has no share without answers', () => {
    expect(tables[1].rows[0].tooFew).toBe(false)
    expect(tables[1].rows[1].tooFew).toBe(true)
    expect(tables[0].rows[1].yesShare).toBeNull()
  })
  it('handles no data', () => {
    expect(tuningTables(null)).toEqual([])
  })
})

describe('yesShareLabel', () => {
  it('shows a whole percentage, or a dash without answers', () => {
    expect(yesShareLabel(0.75)).toBe('75%')
    expect(yesShareLabel(2 / 3)).toBe('67%')
    expect(yesShareLabel(null)).toBe('–')
  })
})

describe('cookedCardLabel (recipe cards)', () => {
  it('is short: times and the average rating', () => {
    expect(cookedCardLabel({ cooks: 14, people: 6, rating_avg: 4.27, rating_count: 9 })).toBe('Cooked 14× · ★ 4.3')
  })
  it('leaves out the rating when there is none', () => {
    expect(cookedCardLabel({ cooks: 1, people: 1, rating_avg: null, rating_count: 0 })).toBe('Cooked 1×')
  })
  it('returns null when never cooked or no stats', () => {
    expect(cookedCardLabel({ cooks: 0 })).toBeNull()
    expect(cookedCardLabel(undefined)).toBeNull()
  })
})

describe('chunkIds', () => {
  it('splits unique ids into batches', () => {
    expect(chunkIds(['a', 'b', 'a', 'c', null], 2)).toEqual([['a', 'b'], ['c']])
    expect(chunkIds([], 200)).toEqual([])
  })
})
