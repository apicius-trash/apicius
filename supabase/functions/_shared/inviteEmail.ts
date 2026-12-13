// The email sent to an address when a member invites it. Plain text: who invited, a login link, the
// terms and privacy links, and a short list of what Apicius does. Pure; tested in src/tests/inviteEmail.test.js.
// The inviter's name is the only personal data in it, and it is cleaned first: no line breaks, control
// characters or angle brackets, at most 40 characters.

export type InviteEmail = { subject: string; text: string }

export const INVITE_FEATURES = [
  'Turn recipe PDFs, web links and cookbook photos into a searchable recipe collection',
  'Search by ingredient, scale servings and see estimated nutrition',
  'Swap meat for vegetarian options and filter recipes by equipment, like an air fryer',
  'Plan the week, build a shopping list and send it to your Albert Heijn list',
  'Share recipes with friends and groups, and comment on them',
  "See friends' food photos on a map, with dishes recognised and matching recipes found",
]

const MAX_NAME = 40

export function cleanInviterName(name: unknown): string {
  const cleaned = String(name ?? '')
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, (m) => (/[\n\r\t]/.test(m) ? ' ' : ''))
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim()
  return cleaned || 'Someone'
}

export function buildInviteEmail(appUrl: string, inviterName: unknown): InviteEmail {
  const base = String(appUrl ?? '').replace(/\/+$/, '')
  const who = cleanInviterName(inviterName)
  return {
    subject: `${who} invited you to Apicius`,
    text: [
      `${who} invited you to Apicius, a recipe app where you and your friends keep recipes, plan meals and share food photos.`,
      '',
      `Log in: ${base}/`,
      'Use "Continue with Google" with this email address, or type this email address on the login page and tap "Email me a code". The invitation lasts 30 days.',
      '',
      `Before you start: terms of use ${base}/terms and privacy policy ${base}/privacy.`,
      "If you weren't expecting this, you can ignore this email.",
      '',
      'What you can do in Apicius:',
      ...INVITE_FEATURES.map(f => `- ${f}`),
    ].join('\n'),
  }
}
