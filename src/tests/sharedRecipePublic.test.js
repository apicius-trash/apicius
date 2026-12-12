// @vitest-environment node
// Share links (docs/adr/0020): rules for the two public functions that need no login.
import { describe, it, expect } from 'vitest'
import {
  RATE_LIMITS, PUBLIC_HEADERS, clientAddress, rateKey, parseJoinBody,
} from '../../supabase/functions/_shared/sharedRecipe.ts'

const headers = (obj) => ({ get: (name) => obj[name.toLowerCase()] ?? null })

describe('RATE_LIMITS', () => {
  it('lets one address open 60 links a minute and send 5 joins an hour', () => {
    expect(RATE_LIMITS.view).toEqual({ max: 60, seconds: 60 })
    expect(RATE_LIMITS.join).toEqual({ max: 5, seconds: 3600 })
  })
})

describe('PUBLIC_HEADERS', () => {
  it('keeps the pages out of search engines and hides where visitors came from', () => {
    expect(PUBLIC_HEADERS['X-Robots-Tag']).toMatch(/noindex/)
    expect(PUBLIC_HEADERS['Referrer-Policy']).toBe('no-referrer')
    expect(PUBLIC_HEADERS['Cache-Control']).toBe('no-store')
  })
})

describe('clientAddress', () => {
  it('prefers the Cloudflare header', () => {
    expect(clientAddress(headers({ 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4')
  })
  it('otherwise takes the first address in x-forwarded-for', () => {
    expect(clientAddress(headers({ 'x-forwarded-for': ' 5.6.7.8 , 10.0.0.1' }))).toBe('5.6.7.8')
  })
  it('falls back to "unknown" so one bucket still limits everyone without an address', () => {
    expect(clientAddress(headers({}))).toBe('unknown')
    expect(clientAddress(headers({ 'x-forwarded-for': '   ' }))).toBe('unknown')
  })
  it('cuts absurdly long values', () => {
    expect(clientAddress(headers({ 'cf-connecting-ip': 'a'.repeat(200) })).length).toBe(64)
  })
})

describe('rateKey', () => {
  it('is one bucket per purpose and address', () => {
    expect(rateKey('view', '1.2.3.4')).toBe('view:1.2.3.4')
    expect(rateKey('join', '1.2.3.4')).not.toBe(rateKey('view', '1.2.3.4'))
  })
})

describe('parseJoinBody', () => {
  const token = 'b'.repeat(64)
  it('accepts a token and an email address', () => {
    expect(parseJoinBody({ token, email: ' Friend@Example.com ' })).toEqual({ token, email: 'friend@example.com' })
  })
  it('rejects a bad token, a missing or odd email, or a body that is not an object', () => {
    expect(parseJoinBody({ token: 'nope', email: 'a@b.co' })).toBeNull()
    expect(parseJoinBody({ token, email: 'not an email' })).toBeNull()
    expect(parseJoinBody({ token, email: 'a@b' })).toBeNull()
    expect(parseJoinBody({ token, email: `${'a'.repeat(250)}@b.co` })).toBeNull()
    expect(parseJoinBody({ token })).toBeNull()
    expect(parseJoinBody({ token, email: 5 })).toBeNull()
    expect(parseJoinBody(null)).toBeNull()
    expect(parseJoinBody('text')).toBeNull()
  })
})
