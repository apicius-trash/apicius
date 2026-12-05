import { describe, it, expect } from 'vitest'
import { wakeLockSupported, shouldReacquire } from '../lib/wakeLock'

describe('wakeLockSupported', () => {
  it('is true when the browser has the Screen Wake Lock API', () => {
    expect(wakeLockSupported({ wakeLock: { request: () => {} } })).toBe(true)
  })
  it('is false without it, or without a navigator', () => {
    expect(wakeLockSupported({})).toBe(false)
    expect(wakeLockSupported({ wakeLock: {} })).toBe(false)
    expect(wakeLockSupported(undefined)).toBe(false)
  })
})

describe('shouldReacquire', () => {
  it('takes the lock again when the page is visible again and the switch is on', () => {
    expect(shouldReacquire({ on: true, visible: true, held: false })).toBe(true)
  })
  it('does nothing when switched off, hidden, or already held', () => {
    expect(shouldReacquire({ on: false, visible: true, held: false })).toBe(false)
    expect(shouldReacquire({ on: true, visible: false, held: false })).toBe(false)
    expect(shouldReacquire({ on: true, visible: true, held: true })).toBe(false)
  })
})
