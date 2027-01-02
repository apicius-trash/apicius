// A recipe step cut into pieces: plain text, ingredient names (docs/adr/0025) and technique words (docs/adr/0040).
// Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { stepPieces } from '@/lib/stepPieces'

const onion = { name: 'Yellow Onion' }
const garlic = { name: 'Garlic' }
const tomatoes = { name: 'Diced Tomatoes' }
const both = { colors: true, techniques: true }

// The marked parts only, as "text → ingredient name or technique id".
const marked = (text, ingredients, options = both) =>
  stepPieces(text, ingredients, options).filter(p => p.ingredient || p.technique).map(p => `${p.text} → ${p.ingredient?.name ?? p.technique}`)

describe('stepPieces', () => {
  const step = 'Dice the onion and mince the garlic. Simmer for 5 minutes.'

  it('marks ingredients and techniques in the order of the text', () => {
    expect(marked(step, [onion, garlic])).toEqual([
      'Dice → dice', 'onion → Yellow Onion', 'mince → mince', 'garlic → Garlic', 'Simmer → simmer',
    ])
  })
  it('joins back into exactly the same step, whatever is on', () => {
    for (const colors of [true, false]) for (const techniques of [true, false]) {
      expect(stepPieces(step, [onion, garlic], { colors, techniques }).map(p => p.text).join('')).toBe(step)
    }
  })
  it('each can be switched off on its own', () => {
    expect(marked(step, [onion, garlic], { colors: false, techniques: true })).toEqual(['Dice → dice', 'mince → mince', 'Simmer → simmer'])
    expect(marked(step, [onion, garlic], { colors: true, techniques: false })).toEqual(['onion → Yellow Onion', 'garlic → Garlic'])
    expect(stepPieces(step, [onion], { colors: false, techniques: false })).toEqual([{ text: step }])
  })
  it('a word that is part of an ingredient name is not a technique, also with the colors off', () => {
    const canned = 'Stir in the diced tomatoes.'
    expect(marked(canned, [tomatoes])).toEqual(['diced tomatoes → Diced Tomatoes'])
    expect(marked(canned, [tomatoes], { colors: false, techniques: true })).toEqual([])
  })
  it('then links the next place where that word is an instruction', () => {
    expect(marked('Add the diced tomatoes, then dice the onion.', [tomatoes, onion])).toEqual([
      'diced tomatoes → Diced Tomatoes', 'dice → dice', 'onion → Yellow Onion',
    ])
  })
  it('works without ingredients and without text', () => {
    expect(marked('Simmer gently.', null)).toEqual(['Simmer → simmer'])
    for (const text of [null, undefined, '']) expect(stepPieces(text, [onion], both)).toEqual([])
  })
})
