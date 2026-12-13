import { describe, expect, it } from 'vitest'
import { buildInviteEmail, cleanInviterName, INVITE_FEATURES } from '../../supabase/functions/_shared/inviteEmail.ts'

// The email sent to an address when a member invites it (docs/architecture.md, "Edge Function secrets for emails"). Plain text: who invited, a login link, the terms and
// privacy links, and a short list of what Apicius does.

const APP = 'https://apicius.example'

describe('cleanInviterName', () => {
  it('keeps an ordinary name', () => {
    expect(cleanInviterName('Chris S.')).toBe('Chris S.')
  })

  it('falls back to "Someone" when there is no usable name', () => {
    expect(cleanInviterName('')).toBe('Someone')
    expect(cleanInviterName(null)).toBe('Someone')
    expect(cleanInviterName('   \n ')).toBe('Someone')
    expect(cleanInviterName('<>')).toBe('Someone')
  })

  it('removes line breaks, control characters and angle brackets, and squeezes spaces', () => {
    expect(cleanInviterName('Chris\nBcc: x@y.org')).toBe('Chris Bcc: x@y.org')
    expect(cleanInviterName('A\u0000B <b>C</b>')).toBe('AB bC/b')
    expect(cleanInviterName('  a    b  ')).toBe('a b')
  })

  it('cuts a very long name to 40 characters', () => {
    expect(cleanInviterName('x'.repeat(100))).toHaveLength(40)
  })
})

describe('buildInviteEmail', () => {
  it('names the person who invited in the subject', () => {
    expect(buildInviteEmail(APP, 'Chris').subject).toBe('Chris invited you to Apicius')
    expect(buildInviteEmail(APP, '').subject).toBe('Someone invited you to Apicius')
  })

  it('has the login link, the terms and the privacy page', () => {
    const { text } = buildInviteEmail(APP, 'Chris')
    expect(text).toContain(`Log in: ${APP}/`)
    expect(text).toContain(`${APP}/terms`)
    expect(text).toContain(`${APP}/privacy`)
  })

  it('says to sign in with Google or with a code sent to the invited address', () => {
    const { text } = buildInviteEmail(APP, 'Chris')
    expect(text).toContain('Continue with Google')
    expect(text).toContain('Email me a code')
    expect(text).toContain('with this email address')
  })

  it('does not double the slash when the app address ends in one', () => {
    const { text } = buildInviteEmail(`${APP}/`, 'Chris')
    expect(text).toContain(`${APP}/terms`)
    expect(text).not.toMatch(/[a-z]\/\/(terms|privacy)/)
  })

  it('lists every feature as a bullet at the end of the message', () => {
    const { text } = buildInviteEmail(APP, 'Chris')
    expect(INVITE_FEATURES.length).toBeGreaterThanOrEqual(5)
    for (const feature of INVITE_FEATURES) expect(text).toContain(`- ${feature}`)
    const bullets = text.split('\n').filter(l => l.startsWith('- '))
    expect(bullets).toHaveLength(INVITE_FEATURES.length)
    expect(text.trimEnd().endsWith(`- ${INVITE_FEATURES[INVITE_FEATURES.length - 1]}`)).toBe(true)
  })

  it('says the invitation can be ignored and how long it lasts', () => {
    const { text } = buildInviteEmail(APP, 'Chris')
    expect(text).toMatch(/ignore/i)
    expect(text).toContain('30 days')
  })

  it('cannot be given extra headers or lines through the inviter name', () => {
    const mail = buildInviteEmail(APP, 'Chris\nBcc: x@y.org')
    expect(mail.subject).not.toContain('\n')
  })
})
