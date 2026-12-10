// The email to admins when someone reports a recipe, photo or comment (docs/adr/0017, step f part 3).
// It says only that something was reported and links to Review uploads: no names, reasons or
// content, so none of that passes through the mail provider. Pure; tested in src/tests/reportEmail.test.js.

export type ReportEmail = { subject: string; text: string }
export type ResendMessage = { from: string; to: string[]; subject: string; text: string }

export function buildReportEmail(appUrl: string): ReportEmail {
  const base = String(appUrl ?? '').replace(/\/+$/, '')
  return {
    subject: 'Something was reported in Apicius',
    text: [
      'Someone reported a recipe, a food photo or a comment. It is hidden until an admin decides.',
      '',
      `Review it here: ${base}/admin/review`,
      '',
      'You get this email because you are an admin of Apicius.',
    ].join('\n'),
  }
}

// One plain address each: a header-injection attempt (a newline), a list in one string or a
// name with spaces is dropped, never repaired.
const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/

export function cleanRecipients(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  for (const item of list) {
    if (typeof item !== 'string') continue
    const address = item.trim().toLowerCase()
    if (ADDRESS.test(address)) seen.add(address)
  }
  return [...seen]
}

/** One message per admin, so admins do not see each other's addresses (the body of Resend's batch call). */
export function resendPayload(from: string, recipients: string[], mail: ReportEmail): ResendMessage[] {
  return recipients.map(to => ({ from, to: [to], subject: mail.subject, text: mail.text }))
}
