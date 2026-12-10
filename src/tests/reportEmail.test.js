import { describe, expect, it } from 'vitest'
import { buildReportEmail, cleanRecipients, resendPayload } from '../../supabase/functions/_shared/reportEmail.ts'

// The email to admins when someone reports a recipe, photo or comment (docs/adr/0017, step f part 3).
// It says only that something was reported, and links to Review uploads: no names, reasons or content.

describe('buildReportEmail', () => {
  it('links to the Review uploads page of the app (/admin/review)', () => {
    const mail = buildReportEmail('https://apicius.example')
    expect(mail.subject).toBe('Something was reported in Apicius')
    expect(mail.text).toContain('https://apicius.example/admin/review')
  })

  it('does not double a trailing slash on the app address', () => {
    expect(buildReportEmail('https://apicius.example/').text).toContain('https://apicius.example/admin/review')
    expect(buildReportEmail('https://apicius.example/').text).not.toContain('//admin/review')
  })

  it('carries no names, reasons or content', () => {
    const mail = buildReportEmail('https://apicius.example')
    expect(mail.text).not.toMatch(/explicit|illegal|copyright|reported by/i)
  })
})

describe('cleanRecipients', () => {
  it('keeps valid addresses, lowercased, once each', () => {
    expect(cleanRecipients(['A@x.org', 'a@x.org', ' b@y.org '])).toEqual(['a@x.org', 'b@y.org'])
  })

  it('drops empty, missing and malformed addresses', () => {
    expect(cleanRecipients([null, undefined, '', 'nope', 'a@b', 'c@d.org'])).toEqual(['c@d.org'])
  })

  it('refuses addresses that could add headers or other recipients', () => {
    expect(cleanRecipients(['a@x.org\nBcc: z@z.org', 'a@x.org,b@y.org', 'a b@x.org'])).toEqual([])
  })

  it('copes with a missing list', () => {
    expect(cleanRecipients(undefined)).toEqual([])
  })
})

describe('resendPayload', () => {
  it('sends to one address per message, so admins do not see each other', () => {
    const mail = buildReportEmail('https://apicius.example')
    const payload = resendPayload('Apicius <reports@apicius.example>', ['a@x.org', 'b@y.org'], mail)
    expect(payload).toHaveLength(2)
    expect(payload[0]).toEqual({ from: 'Apicius <reports@apicius.example>', to: ['a@x.org'], subject: mail.subject, text: mail.text })
    expect(payload[1].to).toEqual(['b@y.org'])
  })

  it('makes no messages when there is nobody to send to', () => {
    expect(resendPayload('x <x@y.org>', [], buildReportEmail('https://a.example'))).toEqual([])
  })
})
