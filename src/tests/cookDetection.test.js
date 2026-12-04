import { describe, it, expect } from 'vitest'
import { COOK_RULES, cookMethod, interactionWindows, cookFeatures } from '@/lib/cookDetection'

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
