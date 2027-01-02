// Finding cooking techniques in a recipe step, to link them to their explanation (docs/adr/0040). Cautious on purpose: a
// missed word is better than a wrong link. Pure: no I/O; tested in src/tests/techniques.test.js.

// Lowercase ASCII without accents, the same length as the text, so places still fit the original.
function plain(text) {
  return text
    .replace(/[^\u0000-\u007f]/g, (ch) => (/[\u0300-\u036f]/.test(ch) ? ch : ch.normalize('NFD')[0]))
    .replace(/[A-Z]/g, (ch) => ch.toLowerCase())
}

const MEAT = 'beef|pork|lamb|veal|turkey|chicken|meat'
const IN_A_CAN = /\b(?:cans?|canned|tins?|tinned|jars?|jarred|cartons?)\b[^.;,]{0,20}$/
const WRAPPED = /\b(?:sides?|edges?|ends?|corners?|tortillas?|wraps?|wrappers?|dough|pastry|parchment|foil|paper|packets?|towel|napkins?|half|thirds|over|omelett?e?)\b/

// Each technique's words, and when a word is something else: not(word, text before it, text after it).
const WORDS = [
  {
    id: 'chop', forms: 'chop|chopped|chopping',
    not: (word, before, after) => (word === 'chop' && /\b(?:pork|lamb|veal|the|a|each|per)\s+$/.test(before))
      || (word === 'chopped' && IN_A_CAN.test(before)) || (word === 'chopping' && /^\s+board/.test(after)),
  },
  { id: 'dice', forms: 'dice|diced|dicing', not: (word, before) => word === 'diced' && IN_A_CAN.test(before) },
  {
    id: 'mince', forms: 'mince|minced|mincing',
    not: (word, before, after) => (word === 'minced' && new RegExp(`^\\s+(?:${MEAT})\\b`).test(after))
      || (word === 'mince' && (new RegExp(`\\b(?:the|add|of|with|${MEAT})\\s+$`).test(before) || /^\s+pies?\b/.test(after))),
  },
  {
    id: 'slice', forms: 'slice|sliced|slicing',
    not: (word, before, after) => (word === 'slice'
        && (/\b(?:a|an|the|one|two|three|four|each|every|per|thin|thick|\d+|lemon|lime|orange)\s+$/.test(before) || /^\s+of\b/.test(after)))
      || (word === 'sliced' && (IN_A_CAN.test(before) || /^\s+(?:white\s+|whole\s?wheat\s+)?(?:bread|loaf|cheese|ham|turkey|salami|almonds)\b/.test(after))),
  },
  { id: 'boil', forms: 'boil|boiled|boiling', not: (word, before) => /\b(?:hard|soft)[\s-]+$/.test(before) },
  { id: 'simmer', forms: 'simmer|simmered|simmering' },
  { id: 'poach', forms: 'poach|poached|poaching' },
  {
    id: 'steam', forms: 'steam|steamed|steaming',
    not: (word, before, after) => (word === 'steam'
        && (/\b(?:the|let|hot|any|no|of|some|more|all|with|by|as|excess)\s+$/.test(before)
          || /^\s+(?:escapes?|rises?|out|vents?|releases?|is|will|can|builds?|oven|cooker|basket)\b/.test(after)))
      || (word === 'steaming' && (/^\s+hot\b/.test(after) || /\b(?:until|is|still)\s+$/.test(before))),
  },
  { id: 'saute', forms: 'saute\\u0301?(?:e?d|ing)?' },
  { id: 'sear', forms: 'sear|seared|searing' },
  { id: 'deglaze', forms: 'deglaze|deglazed|deglazing' },
  {
    // Only for mixing ("fold in the berries"), not for folding something over ("fold the tortilla").
    id: 'fold', forms: 'fold|folded|folding',
    not: (word, before, after) => {
      const part = after.split(/[.,;:!?\n]/)[0]
      return !/\b(?:in|into|through|together)\b/.test(part) || WRAPPED.test(part)
    },
  },
].map((w) => ({ ...w, pattern: new RegExp(`(?<![a-z0-9])(?:${w.forms})(?![a-z0-9\\u0300-\\u036f])`, 'g') }))

/**
 * The techniques named in a step, each once, at its first place: [{ id, start, end }] from first to last.
 * `taken`: places ({ start, end }) that are something else, like the recipe's own ingredient names.
 */
export function findTechniques(text, taken = []) {
  if (typeof text !== 'string' || text === '') return []
  const flat = plain(text)
  const found = []
  for (const { id, pattern, not } of WORDS) {
    for (const match of flat.matchAll(pattern)) {
      const start = match.index
      const end = start + match[0].length
      if (taken.some((t) => start < t.end && t.start < end)) continue
      if (not?.(match[0], flat.slice(0, start), flat.slice(end))) continue
      found.push({ id, start, end })
      break
    }
  }
  return found.sort((a, b) => a.start - b.start)
}
