// Terms of use (3 Dec 2026): everyone accepts them once; when they change, TERMS_VERSION
// moves to the date of the change and everyone is asked again. The accepted version is
// stored on the profile through accept_terms() and read through my_terms(). Pure.

/** The date the terms last changed. Change it (and the /terms page) to ask everyone again. */
export const TERMS_VERSION = '2026-12-03'

/** Whether to ask: never accepted, or accepted older terms. 'loading' while unknown. */
export function needsTerms(acceptedVersion, current = TERMS_VERSION) {
  if (acceptedVersion === 'loading') return false
  return acceptedVersion !== current
}
