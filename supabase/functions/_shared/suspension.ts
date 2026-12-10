// Suspending an account (docs/adr/0017, step f part 3b). Pure checks for the suspend-user Edge Function;
// tested in src/tests/suspensionRequest.test.js.

import { cleanReviewNote } from './moderation.ts'

export type SuspendAction = 'suspend' | 'lift'
export type SuspendRequest =
  | { ok: true; userId: string; action: SuspendAction; note: string | null }
  | { ok: false; error: 'invalid' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The request body: { userId, action: 'suspend' | 'lift', note? }. The note is cleaned like an admin's review note. */
export function parseSuspendRequest(body: unknown): SuspendRequest {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'invalid' }
  const { userId, action, note } = body as Record<string, unknown>
  if (typeof userId !== 'string' || !UUID.test(userId)) return { ok: false, error: 'invalid' }
  if (action !== 'suspend' && action !== 'lift') return { ok: false, error: 'invalid' }
  return { ok: true, userId, action, note: cleanReviewNote(note) || null }
}

/** Whether this admin may do this to this person: never to themselves, and never suspend another admin. */
export function checkSuspendRequest(
  { actor, target, action, targetIsAdmin }: { actor: string; target: string; action: SuspendAction; targetIsAdmin: boolean },
): { ok: true } | { ok: false; error: 'self' | 'admin' } {
  if (actor === target) return { ok: false, error: 'self' }
  if (action === 'suspend' && targetIsAdmin) return { ok: false, error: 'admin' }
  return { ok: true }
}
