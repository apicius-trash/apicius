// Cooking techniques (docs/adr/0040): the list with its texts, and finding the words in a recipe step. A missed word is
// better than a wrong link. Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { GROUPS, TECHNIQUES, techniqueById } from '@/lib/techniques'
import { findTechniques } from '@/lib/techniqueWords'

// The linked words of a step, as "word → id".
const found = (text) => findTechniques(text).map(f => `${text.slice(f.start, f.end)} → ${f.id}`)

describe('the list', () => {
  it('has the first twelve, in four groups', () => {
    expect(TECHNIQUES.map(t => t.id)).toEqual([
      'chop', 'dice', 'mince', 'slice', 'boil', 'simmer', 'poach', 'steam', 'saute', 'sear', 'deglaze', 'fold',
    ])
    expect(new Set(TECHNIQUES.map(t => t.group))).toEqual(new Set(GROUPS.map(g => g.id)))
    expect(GROUPS).toHaveLength(4)
  })
  it('each has a short meaning, how to do it, and a source to check', () => {
    for (const t of TECHNIQUES) {
      expect(t.name, t.id).toMatch(/^[A-Z]/)
      expect(t.meaning.length, t.id).toBeGreaterThan(20)
      expect(t.meaning.length, t.id).toBeLessThanOrEqual(140)
      expect(t.how.length, t.id).toBeGreaterThanOrEqual(2)
      for (const step of t.how) expect(step.length, step).toBeLessThanOrEqual(160)
      expect(t.sources.length, t.id).toBeGreaterThan(0)
      for (const s of t.sources) {
        expect(s.name, t.id).toMatch(/\S{3,}/)
        expect(s.url, t.id).toMatch(/^https:\/\//)
      }
    }
  })
  it('compares only with techniques that are in the list', () => {
    for (const t of TECHNIQUES) for (const c of t.notTheSame ?? []) {
      expect(techniqueById(c.id), `${t.id}: ${c.id}`).toBeTruthy()
      expect(c.id).not.toBe(t.id)
      expect(c.text).toMatch(/\.$/)
    }
  })
  it('looks one up by id', () => {
    expect(techniqueById('poach').name).toBe('Poach')
    expect(techniqueById('nope')).toBeNull()
  })
})

describe('findTechniques', () => {
  it('finds the word in its different forms', () => {
    expect(found('Dice the onion.')).toEqual(['Dice → dice'])
    expect(found('Add the diced onion and keep simmering.')).toEqual(['diced → dice', 'simmering → simmer'])
    expect(found('Roughly chop the parsley, then mince the garlic.')).toEqual(['chop → chop', 'mince → mince'])
    expect(found('Bring to a boil.')).toEqual(['boil → boil'])
    expect(found('Deglaze the pan with wine.')).toEqual(['Deglaze → deglaze'])
  })
  it('finds sauté with and without its accent', () => {
    expect(found('Sauté the leeks.')).toEqual(['Sauté → saute'])
    expect(found('Saute the leeks until the sautéed edges brown.')).toEqual(['Saute → saute'])
    expect(found('Saute\u0301 the leeks.')).toEqual(['Saute\u0301 → saute'])
  })
  it('links each technique once per step', () => {
    expect(found('Chop the onion. Chop the carrot. Simmer, then simmer again.')).toEqual(['Chop → chop', 'Simmer → simmer'])
  })
  it('only takes whole words', () => {
    expect(found('Use the searchable Spiced Foldable chopsticks and a slicer.')).toEqual([])
  })
  it('leaves ingredients alone', () => {
    for (const text of [
      'Brown the minced beef.', 'Add the minced meat.', 'Season the pork chops.', 'Lay the lamb chop in the pan.',
      'Stir in the canned chopped tomatoes.', 'Add a can of diced tomatoes.', 'Open the tin of chopped tomatoes.',
      'Toast the sliced bread.', 'Top with the hard-boiled eggs.', 'Peel the soft boiled egg.',
    ]) expect(found(text), text).toEqual([])
  })
  it('knows a slice from slicing', () => {
    expect(found('Slice the cucumber thinly.')).toEqual(['Slice → slice'])
    for (const text of ['Serve with a slice of lemon.', 'Add 2 slices of bacon.', 'Put one slice on each plate.']) expect(found(text), text).toEqual([])
  })
  it('knows steaming food from steam', () => {
    expect(found('Steam the broccoli for 5 minutes.')).toEqual(['Steam → steam'])
    for (const text of ['Let the steam escape.', 'Cover so no steam escapes.', 'Serve steaming hot.', 'Open a corner to let steam out.']) {
      expect(found(text), text).toEqual([])
    }
  })
  it('links fold only for mixing, not for folding something over', () => {
    expect(found('Gently fold the egg whites into the batter.')).toEqual(['fold → fold'])
    expect(found('Fold in the blueberries.')).toEqual(['Fold → fold'])
    for (const text of [
      'Fold the tortilla over the filling.', 'Fold in the sides and roll up the wrap.', 'Fold the dough in half.',
      'Fold the foil into a packet.', 'Serve with a folded napkin.',
    ]) expect(found(text), text).toEqual([])
  })
  it('gives places in the text from first to last, without overlap', () => {
    const list = findTechniques('Sear the beef, deglaze with stock and simmer. Slice and serve.')
    expect(list.map(f => f.id)).toEqual(['sear', 'deglaze', 'simmer', 'slice'])
    list.forEach((f, i) => { if (i) expect(f.start).toBeGreaterThanOrEqual(list[i - 1].end) })
  })
  it('copes with no text', () => {
    for (const text of [null, undefined, '', 5]) expect(findTechniques(text)).toEqual([])
  })
})
