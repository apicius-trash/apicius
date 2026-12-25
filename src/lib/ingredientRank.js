// "What I have" ranking for the Recipes tab (idea-week-from-ingredients, 25 Dec 2026): the ingredient chips
// are what is in the kitchen; every recipe that uses at least one is ranked by how few of its other
// ingredients are missing. Pure: no I/O; tested in src/tests/ingredientRank.test.js.
//
// Basics never count as missing: the household's "Always at home" ingredients plus BUILT_IN_BASICS.
// Basics are matched on the whole ingredient name ("black pepper"), never on a word in it, so "bell
// pepper" is still missing.

export const BUILT_IN_BASICS = [
  'salt', 'sea salt', 'kosher salt', 'pepper', 'black pepper', 'white pepper', 'ground black pepper',
  'water', 'oil', 'olive oil', 'extra virgin olive oil', 'vegetable oil', 'cooking oil', 'neutral oil',
  'sunflower oil', 'canola oil',
]

const norm = (text) => (typeof text === 'string' ? text.toLowerCase().replace(/\s+/g, ' ').trim() : '')

/**
 * rows: every ingredient row of the candidate recipes ({ recipe_id, canonical_name, name });
 * chips: what I have (typed terms); pantryKeys: the household's "always at home" ingredient keys.
 * Returns [{ recipe_id, have, missing, missingCount }], best first: fewest missing, then more of my
 * chips used, then recipe id. Recipes using none of the chips are left out.
 */
export function rankByMissing(rows, chips, pantryKeys = []) {
  const terms = (chips ?? []).map(c => ({ chip: typeof c === 'string' ? c.trim() : '', low: norm(c) })).filter(t => t.low)
  if (terms.length === 0) return []
  const basics = new Set([...BUILT_IN_BASICS, ...(pantryKeys ?? [])].map(norm))

  const byRecipe = new Map()
  for (const r of rows ?? []) {
    const list = byRecipe.get(r.recipe_id) ?? []
    list.push(r)
    byRecipe.set(r.recipe_id, list)
  }

  const ranked = []
  for (const [recipe_id, list] of byRecipe) {
    const have = new Set()
    const seen = new Set()
    const covered = new Set()
    const candidates = []
    for (const r of list) {
      const label = (typeof r.canonical_name === 'string' && r.canonical_name.trim()) || (typeof r.name === 'string' && r.name.trim()) || ''
      const key = norm(label)
      if (!key) continue
      const fields = [norm(r.canonical_name), norm(r.name)]
      const hit = terms.filter(t => fields.some(f => f.includes(t.low)))
      hit.forEach(t => have.add(t.chip))
      if (hit.length > 0 || basics.has(key)) covered.add(key)
      if (seen.has(key)) continue
      seen.add(key)
      candidates.push({ key, label })
    }
    // A later row of the same ingredient may be the one that matches a chip.
    const missing = candidates.filter(c => !covered.has(c.key)).map(c => c.label)
    const chipsUsed = terms.filter(t => have.has(t.chip)).map(t => t.chip)
    if (chipsUsed.length === 0) continue
    ranked.push({ recipe_id, have: chipsUsed, missing, missingCount: missing.length })
  }
  return ranked.sort((a, b) =>
    a.missingCount - b.missingCount || b.have.length - a.have.length || String(a.recipe_id).localeCompare(String(b.recipe_id)))
}

/** "Missing 2: lemon, cream"; up to three names, then "+N more"; "You have everything" when none. */
export function missingLabel(missing) {
  const list = Array.isArray(missing) ? missing : []
  if (list.length === 0) return 'You have everything'
  const shown = list.slice(0, 3).join(', ')
  return `Missing ${list.length}: ${shown}${list.length > 3 ? ` +${list.length - 3} more` : ''}`
}
