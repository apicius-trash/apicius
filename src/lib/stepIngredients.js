// Finding the recipe's ingredients inside step text, to color them (docs/adr/0025).
// Cautious on purpose: a missed name is better than a wrong highlight. Pure: no I/O;
// tested in src/tests/stepIngredients.test.js.
import { aisleFor } from './aisles'

// Words that never count on their own: colors and sizes, forms, and container words.
const GENERIC_WORDS = new Set([
  'red', 'green', 'yellow', 'white', 'black', 'brown', 'golden', 'dark', 'light',
  'large', 'small', 'medium', 'big', 'baby', 'mini', 'extra', 'fresh', 'frozen', 'raw', 'hot', 'mild', 'sweet',
  'whole', 'ground', 'dried', 'sliced', 'chopped', 'diced', 'minced', 'grated', 'shredded', 'crushed', 'canned',
  'pepper', 'paste', 'sauce', 'oil', 'stock', 'broth', 'bouillon', 'concentrate', 'powder', 'blend', 'seasoning',
  'cheese', 'cream', 'spice', 'spices', 'mix', 'juice', 'vinegar', 'and', 'or', 'of', 'the', 'with', 'for', 'to',
])

const COLOR_KEYS = {
  'Produce': 'produce',
  'Meat & fish': 'meat',
  'Dairy & eggs': 'dairy',
  'Bakery': 'bakery',
  'Pantry': 'pantry',
  'Herbs & spices': 'spice',
}

/** The color key for an ingredient (its shopping aisle); null for Household, Other and anything unreadable. */
export function ingredientColorKey(name) {
  return COLOR_KEYS[aisleFor(name)] ?? null
}

// Lowercase ASCII with accents removed, the same length as the text, so positions still fit the original.
function fold(text) {
  return text
    .replace(/[^\u0000-\u007f]/g, (ch) => ch.normalize('NFD')[0])
    .replace(/[A-Z]/g, (ch) => ch.toLowerCase())
}

// "White Cheddar Cheese (Contains: Milk)" → ["white", "cheddar", "cheese"]: no brackets, nothing after a comma.
function wordsOf(name) {
  if (typeof name !== 'string') return []
  const cleaned = fold(name).replace(/\([^)]*\)/g, ' ').split(',')[0]
  return cleaned.split(/[^a-z0-9]+/).filter(Boolean)
}

// A word sequence as a pattern: whole words only, an `s` or `es` allowed after the last one.
function patternFor(words) {
  return new RegExp(`(?<![a-z0-9])${words.join('[^a-z0-9]+')}(?:es|s)?(?![a-z0-9])`, 'g')
}

/**
 * The step as pieces: { text } for plain text and { text, ingredient } for a name found in the
 * recipe's ingredients (objects with name and canonical_name). The texts join back into the step.
 * Longest match wins; where the same words could be two different ingredients, nothing is marked.
 */
export function markIngredients(stepText, ingredients) {
  if (typeof stepText !== 'string' || stepText === '') return []
  const list = Array.isArray(ingredients) ? ingredients : []
  const plain = [{ text: stepText }]
  if (list.length === 0) return plain

  const nameWords = list.map((i) => wordsOf(i?.name))
  const wordCount = new Map()
  for (const words of nameWords) for (const w of new Set(words)) wordCount.set(w, (wordCount.get(w) ?? 0) + 1)

  // Each ingredient's search terms: its whole name, its canonical name, and its distinctive words.
  const terms = []
  list.forEach((ingredient, index) => {
    const sets = new Map()
    const add = (words) => { if (words.length) sets.set(words.join(' '), words) }
    add(nameWords[index])
    add(wordsOf(ingredient?.canonical_name))
    for (const w of nameWords[index]) {
      if (w.length >= 3 && !GENERIC_WORDS.has(w) && !/\d/.test(w) && wordCount.get(w) === 1) add([w])
    }
    for (const words of sets.values()) terms.push({ index, words })
  })

  const folded = fold(stepText)
  const candidates = []
  for (const { index, words } of terms) {
    for (const m of folded.matchAll(patternFor(words))) {
      candidates.push({ start: m.index, end: m.index + m[0].length, index })
    }
  }
  if (candidates.length === 0) return plain

  // The same span for two different ingredients is ambiguous: mark neither.
  const bySpan = new Map()
  for (const c of candidates) {
    const key = `${c.start}:${c.end}`
    if (!bySpan.has(key)) bySpan.set(key, new Set())
    bySpan.get(key).add(c.index)
  }
  const clear = candidates.filter((c) => bySpan.get(`${c.start}:${c.end}`).size === 1)

  // Longest first, then earliest; keep what does not overlap what is already kept.
  clear.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start)
  const kept = []
  for (const c of clear) {
    if (!kept.some((k) => c.start < k.end && k.start < c.end)) kept.push(c)
  }
  kept.sort((a, b) => a.start - b.start)

  const pieces = []
  let at = 0
  for (const k of kept) {
    if (k.start > at) pieces.push({ text: stepText.slice(at, k.start) })
    pieces.push({ text: stepText.slice(k.start, k.end), ingredient: list[k.index] })
    at = k.end
  }
  if (at < stepText.length) pieces.push({ text: stepText.slice(at) })
  return pieces
}
