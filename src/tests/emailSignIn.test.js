import { describe, expect, it } from 'vitest'
import {
  CODE_LENGTH, MAX_WRONG_CODES, RESEND_WAIT_SECONDS, SENT_MESSAGE,
  afterWrongCode, checkCode, checkEmail, normalizeCode, normalizeEmail, resendWait, sendCodeOutcome, verifyOutcome,
} from '@/lib/emailSignIn'

// Sign in with an emailed code (docs/adr/0023).

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ana.B@Example.COM ')).toBe('ana.b@example.com')
  })
  it('is empty for anything that is not text', () => {
    expect(normalizeEmail(null)).toBe('')
    expect(normalizeEmail(undefined)).toBe('')
    expect(normalizeEmail(42)).toBe('')
  })
})

describe('checkEmail', () => {
  it('accepts a normal address and returns it tidied', () => {
    expect(checkEmail(' Ana@Example.com ')).toEqual({ ok: true, email: 'ana@example.com' })
    expect(checkEmail('a.b+c@mail.school.nl')).toEqual({ ok: true, email: 'a.b+c@mail.school.nl' })
  })
  it('asks for an address when empty', () => {
    expect(checkEmail('')).toEqual({ ok: false, message: 'Type your email address.' })
    expect(checkEmail('   ')).toEqual({ ok: false, message: 'Type your email address.' })
  })
  it('refuses text that is not an address', () => {
    for (const bad of ['ana', 'ana@', '@example.com', 'ana@example', 'ana@@example.com', 'a na@example.com', 'ana@exa mple.com', 'ana@example..com']) {
      expect(checkEmail(bad)).toEqual({ ok: false, message: 'That does not look like an email address.' })
    }
  })
  it('refuses more than one address and very long text', () => {
    expect(checkEmail('a@example.com, b@example.com').ok).toBe(false)
    expect(checkEmail(`${'a'.repeat(250)}@example.com`).ok).toBe(false)
  })
})

describe('normalizeCode and checkCode', () => {
  it('keeps only the digits, so pasted spaces and dashes work', () => {
    expect(normalizeCode(' 123 456 ')).toBe('123456')
    expect(normalizeCode('123-456')).toBe('123456')
    expect(normalizeCode('12a3b')).toBe('123')
  })
  it('stops at the code length', () => {
    expect(CODE_LENGTH).toBe(6)
    expect(normalizeCode('12345678')).toBe('123456')
  })
  it('accepts exactly 6 digits', () => {
    expect(checkCode('123 456')).toEqual({ ok: true, code: '123456' })
  })
  it('asks for the full code otherwise', () => {
    expect(checkCode('12345')).toEqual({ ok: false, message: 'Type the 6-digit code from the email.' })
    expect(checkCode('')).toEqual({ ok: false, message: 'Type the 6-digit code from the email.' })
  })
})

describe('resendWait', () => {
  it('counts the seconds left before a new code may be asked for', () => {
    expect(RESEND_WAIT_SECONDS).toBe(60)
    expect(resendWait(1_000_000, 1_000_000)).toBe(60)
    expect(resendWait(1_000_000, 1_000_000 + 25_000)).toBe(35)
    expect(resendWait(1_000_000, 1_000_000 + 25_100)).toBe(35)
  })
  it('is 0 once the wait is over, or when nothing was sent', () => {
    expect(resendWait(1_000_000, 1_000_000 + 60_000)).toBe(0)
    expect(resendWait(1_000_000, 1_000_000 + 600_000)).toBe(0)
    expect(resendWait(null, 1_000_000)).toBe(0)
  })
})

describe('afterWrongCode', () => {
  it('counts wrong codes and asks for a new one after 5 in a row', () => {
    expect(MAX_WRONG_CODES).toBe(5)
    expect(afterWrongCode(0)).toEqual({ count: 1, askNew: false })
    expect(afterWrongCode(3)).toEqual({ count: 4, askNew: false })
    expect(afterWrongCode(4)).toEqual({ count: 5, askNew: true })
  })
})

describe('sendCodeOutcome (what the page does after asking for a code)', () => {
  it('says the same neutral thing when the code was sent', () => {
    expect(sendCodeOutcome(null)).toEqual({ kind: 'sent', message: SENT_MESSAGE })
  })
  it('says the same neutral thing when the address is not on the list, so the page does not reveal who is invited', () => {
    const notInvited = { message: 'Database error saving new user', status: 500 }
    expect(sendCodeOutcome(notInvited)).toEqual({ kind: 'sent', message: SENT_MESSAGE })
    expect(sendCodeOutcome({ message: 'Signups not allowed for otp', status: 422 })).toEqual({ kind: 'sent', message: SENT_MESSAGE })
  })
  it('the neutral message does not say whether the address is invited', () => {
    expect(SENT_MESSAGE).toBe('If that address is invited, we sent a code. It is valid for 10 minutes.')
  })
  it('asks to wait when too many codes were asked for', () => {
    const wait = { kind: 'wait', message: 'Wait a minute before asking for another code.' }
    expect(sendCodeOutcome({ status: 429, message: 'x' })).toEqual(wait)
    expect(sendCodeOutcome({ code: 'over_email_send_rate_limit', message: 'x' })).toEqual(wait)
    expect(sendCodeOutcome({ message: 'For security purposes, you can only request this after 42 seconds.' })).toEqual(wait)
  })
  it('tells a suspended person, as the Google sign-in does', () => {
    const suspended = { kind: 'suspended', message: 'This account is suspended. Contact an admin.' }
    expect(sendCodeOutcome({ code: 'user_banned', message: 'x' })).toEqual(suspended)
    expect(sendCodeOutcome({ message: 'User is banned' })).toEqual(suspended)
  })
  it('reports a network problem, which is not about the address', () => {
    const net = { kind: 'error', message: 'Could not reach the server. Check your connection and try again.' }
    expect(sendCodeOutcome({ name: 'AuthRetryableFetchError', status: 0, message: 'x' })).toEqual(net)
    expect(sendCodeOutcome({ message: 'Failed to fetch' })).toEqual(net)
  })
  it('says the service is not answering when Supabase itself returns 502, 503 or 504, which is not a connection problem', () => {
    const down = { kind: 'error', message: 'The sign-in service is not answering. Try again in a minute.' }
    for (const status of [502, 503, 504]) {
      expect(sendCodeOutcome({ name: 'AuthRetryableFetchError', status, message: 'x' })).toEqual(down)
    }
  })
})

describe('verifyOutcome (what the page does after the code is typed)', () => {
  it('is ok when there is no error', () => {
    expect(verifyOutcome(null)).toEqual({ kind: 'ok' })
  })
  it('says the code is wrong or expired without telling which', () => {
    const wrong = { kind: 'wrong', message: 'That code is wrong or has expired. Check it or ask for a new one.' }
    expect(verifyOutcome({ code: 'otp_expired', message: 'x' })).toEqual(wrong)
    expect(verifyOutcome({ message: 'Token has expired or is invalid' })).toEqual(wrong)
  })
  it('tells a suspended person', () => {
    expect(verifyOutcome({ code: 'user_banned', message: 'x' })).toEqual({ kind: 'suspended', message: 'This account is suspended. Contact an admin.' })
  })
  it('asks to wait after too many tries', () => {
    expect(verifyOutcome({ status: 429, message: 'x' })).toEqual({ kind: 'wait', message: 'Too many tries. Wait a few minutes and ask for a new code.' })
  })
  it('reports a network problem', () => {
    expect(verifyOutcome({ message: 'Failed to fetch' })).toEqual({ kind: 'error', message: 'Could not reach the server. Check your connection and try again.' })
  })
  it('says the service is not answering for 502, 503 and 504', () => {
    expect(verifyOutcome({ name: 'AuthRetryableFetchError', status: 503, message: 'x' }))
      .toEqual({ kind: 'error', message: 'The sign-in service is not answering. Try again in a minute.' })
  })
  it('gives a plain message for anything else', () => {
    expect(verifyOutcome({ message: 'something odd' })).toEqual({ kind: 'error', message: 'Something went wrong. Try again.' })
  })
})
