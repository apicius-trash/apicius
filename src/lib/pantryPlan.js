// The planning sheet after a pantry photo (docs/adr/0037, idea-pantry-planner): the detected food by category,
// the protein and use-up choices, and the one-line summary. Pure: no I/O; tested in src/tests/pantryPlan.test.js.
// Details are { name, category, perishable } as the pantry-photo function returns them.

export const CATEGORY_ORDER = ['protein', 'produce', 'dairy', 'pantry', 'other']
const LABELS = { protein: 'Protein', produce: 'Produce', dairy: 'Dairy', pantry: 'Pantry staples', other: 'Other' }

const low = (text) => (typeof text === 'string' ? text.trim().toLowerCase() : '')
const valid = (item) => Boolean(item) && typeof item === 'object' && low(item.name) !== ''
const categoryOf = (item) => (CATEGORY_ORDER.includes(item.category) ? item.category : 'other')

/** Items grouped in the fixed category order (empty groups left out), each in the order given. */
export function groupByCategory(details) {
  const items = (Array.isArray(details) ? details : []).filter(valid)
  return CATEGORY_ORDER
    .map(category => ({ category, label: LABELS[category], items: items.filter(i => categoryOf(i) === category) }))
    .filter(g => g.items.length > 0)
}

/** Names of the proteins. */
export function proteinNames(details) {
  return (Array.isArray(details) ? details : []).filter(valid).filter(i => categoryOf(i) === 'protein').map(i => i.name)
}

/** Names Gemini guessed go off soon: the sheet starts with these marked "use up". */
export function defaultUseUp(details) {
  return (Array.isArray(details) ? details : []).filter(valid).filter(i => i.perishable === true).map(i => i.name)
}

/** Existing items first, then the new ones; a name already there (any case) is not added again. */
export function mergeDetails(existing, incoming) {
  const out = []
  const seen = new Set()
  for (const item of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    if (!valid(item) || seen.has(low(item.name))) continue
    seen.add(low(item.name))
    out.push(item)
  }
  return out
}

/** The choices that are still chips (any case), written as the chip is. */
export function pruneChoices(choices, chips) {
  const byLow = new Map((Array.isArray(chips) ? chips : []).filter(c => typeof c === 'string').map(c => [low(c), c]))
  const keep = (list) => (Array.isArray(list) ? list : []).map(x => byLow.get(low(x))).filter(Boolean)
  return { proteins: keep(choices?.proteins), useUp: keep(choices?.useUp) }
}

/** "Cooking with chicken. Using up spinach, milk." or null when nothing is chosen. */
export function planSummary(choices) {
  const proteins = Array.isArray(choices?.proteins) ? choices.proteins : []
  const useUp = Array.isArray(choices?.useUp) ? choices.useUp : []
  const parts = []
  if (proteins.length) parts.push(`Cooking with ${proteins.join(', ')}.`)
  if (useUp.length) parts.push(`Using up ${useUp.join(', ')}.`)
  return parts.length ? parts.join(' ') : null
}
