// A recipe step cut into pieces to show: plain text, ingredient names to color (docs/adr/0025) and technique words to
// link (docs/adr/0040). Pure: no I/O; tested in src/tests/stepPieces.test.js.
import { markIngredients } from './stepIngredients'
import { findTechniques } from './techniqueWords'

/**
 * [{ text, ingredient? , technique? }]; the texts join back into the step. A word inside an ingredient's name
 * ("diced tomatoes") is never a technique, also when the colors are off.
 */
export function stepPieces(text, ingredients, { colors, techniques }) {
  const pieces = markIngredients(text, ingredients)
  const shown = colors ? pieces : pieces.length ? [{ text }] : []
  if (!techniques || pieces.length === 0) return shown

  const names = []
  let at = 0
  for (const piece of pieces) {
    if (piece.ingredient) names.push({ start: at, end: at + piece.text.length })
    at += piece.text.length
  }
  const words = findTechniques(text, names)

  // Cut the plain pieces at the technique words. A word never crosses an ingredient, so it lies in one piece.
  const out = []
  at = 0
  for (const piece of shown) {
    const end = at + piece.text.length
    if (piece.ingredient) out.push(piece)
    else {
      let from = at
      for (const word of words) {
        if (word.start < at || word.end > end) continue
        if (word.start > from) out.push({ text: text.slice(from, word.start) })
        out.push({ text: text.slice(word.start, word.end), technique: word.id })
        from = word.end
      }
      if (from < end) out.push({ text: text.slice(from, end) })
    }
    at = end
  }
  return out
}
