// The line at the top of the Recipes page (idea-home-greetings): five welcomes, then food facts and quotes that don't
// repeat until all have been shown. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { RECENT, lineId, nextGreeting, readGreetingState } from '@/lib/greetings'
import { FACTS, QUOTES, WELCOMES } from '@/lib/greetingLines'

const pool = Array.from({ length: 30 }, (_, i) => ({ text: `Fact ${i}.` }))
const start = { visits: 0, seen: [] }

// Runs n visits and returns the lines shown.
function visits(n, state = start, lines = pool, random = Math.random) {
  const shown = []
  for (let i = 0; i < n; i++) {
    const next = nextGreeting(state, { welcomes: WELCOMES, pool: lines, random })
    shown.push(next.line.text); state = next.state
  }
  return { shown, state }
}

describe('nextGreeting', () => {
  it('shows the five welcomes first, in order, all different', () => {
    const { shown } = visits(5)
    expect(shown).toEqual(WELCOMES.map(w => w.text))
    expect(new Set(shown).size).toBe(5)
  })
  it('then shows every line of the pool once before any comes back', () => {
    const { shown } = visits(5 + pool.length)
    expect(new Set(shown.slice(5)).size).toBe(pool.length)
  })
  it('starts again when all were shown, without one of the most recent lines', () => {
    for (let run = 0; run < 20; run++) {
      const { shown } = visits(5 + pool.length + 1)
      const last = shown[shown.length - 1]
      expect(shown.slice(-1 - RECENT, -1)).not.toContain(last)
      expect(pool.map(l => l.text)).toContain(last)
    }
  })
  it('shows lines added later, and copes with lines that were removed', () => {
    const { state } = visits(5 + pool.length)
    const added = { text: 'A brand new fact.' }
    expect(nextGreeting(state, { welcomes: WELCOMES, pool: [...pool.slice(3), added], random: Math.random }).line).toEqual(added)
  })
  it('works with a pool smaller than the recent list, and never fails on an empty one', () => {
    expect(visits(20, start, pool.slice(0, 2)).shown).toHaveLength(20)
    expect(nextGreeting({ visits: 9, seen: [] }, { welcomes: WELCOMES, pool: [], random: Math.random }).line).toEqual(WELCOMES[0])
  })
})

describe('readGreetingState', () => {
  it('reads what was saved', () => {
    expect(readGreetingState('{"visits":7,"seen":["a","b"]}')).toEqual({ visits: 7, seen: ['a', 'b'] })
  })
  it('starts over from anything unreadable', () => {
    for (const raw of [null, undefined, '', 'x', '[]', '5', '{}', '{"visits":-1,"seen":[]}', '{"visits":"7","seen":"a"}']) {
      expect(readGreetingState(raw)).toEqual(start)
    }
  })
  it('keeps only text ids', () => {
    expect(readGreetingState('{"visits":6,"seen":["a",5,null]}')).toEqual({ visits: 6, seen: ['a'] })
  })
})

describe('the lines', () => {
  const all = [...WELCOMES, ...FACTS, ...QUOTES]
  it('there are five welcomes and at least 200 facts and quotes', () => {
    expect(WELCOMES).toHaveLength(5)
    expect(FACTS.length + QUOTES.length).toBeGreaterThanOrEqual(200)
  })
  it('no line is in there twice, and every id is its own', () => {
    expect(new Set(all.map(l => l.text.toLowerCase())).size).toBe(all.length)
    expect(new Set(all.map(l => lineId(l.text))).size).toBe(all.length)
  })
  it('each fits the top of a phone screen and is a finished sentence', () => {
    for (const { text } of [...WELCOMES, ...FACTS]) expect(text.length, text).toBeLessThanOrEqual(90)
    for (const { text } of QUOTES) expect(text.length, text).toBeLessThanOrEqual(110)
    for (const { text } of all) expect(text, text).toMatch(/^[A-Z0-9“].*[.!?]$/)
  })
  it('every quote names its author, and only quotes do', () => {
    for (const { text, by } of QUOTES) expect(by, text).toMatch(/\S{3,}/)
    for (const line of [...WELCOMES, ...FACTS]) expect(line.by, line.text).toBeUndefined()
  })
})
