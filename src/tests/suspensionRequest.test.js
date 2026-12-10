import { describe, expect, it } from 'vitest'
import { checkSuspendRequest, parseSuspendRequest } from '../../supabase/functions/_shared/suspension.ts'

// Suspending an account (docs/adr/0017, step f part 3b). The Edge Function suspend-user checks the
// request body with parseSuspendRequest and the people involved with checkSuspendRequest.

const ID = '123e4567-e89b-42d3-a456-426614174000'
const OTHER = '223e4567-e89b-42d3-a456-426614174001'

describe('parseSuspendRequest', () => {
  it('accepts a suspend or lift request with a person id', () => {
    expect(parseSuspendRequest({ userId: ID, action: 'suspend' })).toEqual({ ok: true, userId: ID, action: 'suspend', note: null })
    expect(parseSuspendRequest({ userId: ID, action: 'lift' })).toEqual({ ok: true, userId: ID, action: 'lift', note: null })
  })

  it('refuses a missing body, a bad id or an unknown action', () => {
    expect(parseSuspendRequest(null)).toEqual({ ok: false, error: 'invalid' })
    expect(parseSuspendRequest('x')).toEqual({ ok: false, error: 'invalid' })
    expect(parseSuspendRequest({ userId: 'nope', action: 'suspend' })).toEqual({ ok: false, error: 'invalid' })
    expect(parseSuspendRequest({ userId: ID, action: 'ban' })).toEqual({ ok: false, error: 'invalid' })
    expect(parseSuspendRequest({ action: 'suspend' })).toEqual({ ok: false, error: 'invalid' })
  })

  it('keeps a short plain note and drops an empty one', () => {
    expect(parseSuspendRequest({ userId: ID, action: 'suspend', note: ' reported to Offlimits ' })).toMatchObject({ ok: true, note: 'reported to Offlimits' })
    expect(parseSuspendRequest({ userId: ID, action: 'suspend', note: '   ' })).toMatchObject({ ok: true, note: null })
  })

  it('cuts a very long note to 300 characters', () => {
    const parsed = parseSuspendRequest({ userId: ID, action: 'suspend', note: 'x'.repeat(500) })
    expect(parsed.note).toHaveLength(300)
  })
})

describe('checkSuspendRequest', () => {
  it('lets an admin suspend an ordinary member', () => {
    expect(checkSuspendRequest({ actor: ID, target: OTHER, action: 'suspend', targetIsAdmin: false })).toEqual({ ok: true })
  })

  it('refuses to suspend yourself', () => {
    expect(checkSuspendRequest({ actor: ID, target: ID, action: 'suspend', targetIsAdmin: true })).toEqual({ ok: false, error: 'self' })
  })

  it('refuses to suspend an admin', () => {
    expect(checkSuspendRequest({ actor: ID, target: OTHER, action: 'suspend', targetIsAdmin: true })).toEqual({ ok: false, error: 'admin' })
  })

  it('lets an admin lift a suspension', () => {
    expect(checkSuspendRequest({ actor: ID, target: OTHER, action: 'lift', targetIsAdmin: false })).toEqual({ ok: true })
  })
})
