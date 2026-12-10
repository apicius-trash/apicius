import { describe, expect, it } from 'vitest'
import { canOfferSuspend, signInErrorMessage, suspendErrorMessage, suspensionTarget } from '@/lib/suspensions'

// Remove and suspend on the Review uploads page (docs/adr/0017, step f part 3b).

describe('suspensionTarget', () => {
  it('is the person who added the reported item', () => {
    expect(suspensionTarget('recipe', { uploaded_by: 'u1' })).toBe('u1')
    expect(suspensionTarget('photo', { owner_id: 'u2' })).toBe('u2')
    expect(suspensionTarget('comment', { author: 'u3' })).toBe('u3')
  })

  it('is null for an unknown kind or a missing item', () => {
    expect(suspensionTarget('cat', { author: 'u3' })).toBeNull()
    expect(suspensionTarget('recipe', null)).toBeNull()
    expect(suspensionTarget('recipe', {})).toBeNull()
  })
})

describe('canOfferSuspend', () => {
  it('offers it for someone else', () => {
    expect(canOfferSuspend('comment', { author: 'u3' }, 'me')).toBe(true)
  })

  it('does not offer it for yourself or when the person is unknown', () => {
    expect(canOfferSuspend('comment', { author: 'me' }, 'me')).toBe(false)
    expect(canOfferSuspend('comment', {}, 'me')).toBe(false)
  })
})

describe('suspendErrorMessage', () => {
  it('explains the refusals the function can give', () => {
    expect(suspendErrorMessage('self')).toBe('You cannot suspend yourself.')
    expect(suspendErrorMessage('admin')).toBe('An admin cannot be suspended.')
    expect(suspendErrorMessage('ban_failed')).toBe('Could not block their sign-in, so nothing was changed. Try again.')
  })

  it('falls back to a plain message', () => {
    expect(suspendErrorMessage('whatever')).toBe('Something went wrong. Try again.')
    expect(suspendErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

describe('signInErrorMessage', () => {
  it('says the account is suspended when the sign-in came back with a ban error', () => {
    const msg = 'This account is suspended. Contact an admin.'
    expect(signInErrorMessage('#error=access_denied&error_code=user_banned&error_description=User+is+banned')).toBe(msg)
    expect(signInErrorMessage('?error=server_error&error_description=User%20is%20banned')).toBe(msg)
  })

  it('is null for any other address', () => {
    expect(signInErrorMessage('')).toBeNull()
    expect(signInErrorMessage('#access_token=abc')).toBeNull()
    expect(signInErrorMessage('?error=access_denied&error_description=Something+else')).toBeNull()
    expect(signInErrorMessage(undefined)).toBeNull()
  })
})
