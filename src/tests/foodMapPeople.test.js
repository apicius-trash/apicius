// The food map's people tick list (decided 11 Dec 2026): every friend (and anyone else whose photos are on the map)
// can be ticked or unticked, everyone ticked by default, with an "Only me" shortcut.
import { describe, it, expect } from 'vitest'
import { mapTickList, hideOwners, togglePerson, onlyMe, peopleSummary } from '@/lib/foodMap'

const me = 'me1'
const friends = [
  { id: 'f2', display_name: 'Zed' },
  { id: 'f1', display_name: 'Amy' },
  { id: 'f3', display_name: 'Bo' }, // a friend with no photos
]
const photo = (id, owner_id, extra = {}) => ({ id, owner_id, owner_name: owner_id, lat: 1, lon: 2, ...extra })
const photos = [
  photo('p1', me),
  photo('p2', 'f1'),
  photo('p3', 'f2'),
  photo('p4', 'x9', { owner_name: 'Cy' }),               // in a group, not a friend
  photo('p5', 'x8', { owner_name: 'Di', lat: null }),     // no place: not on the map
]

describe('mapTickList', () => {
  it('lists me first, then every friend and other photo owner by name', () => {
    expect(mapTickList(friends, photos, me)).toEqual([
      { id: me, name: 'Me' },
      { id: 'f1', name: 'Amy' },
      { id: 'f3', name: 'Bo' },
      { id: 'x9', name: 'Cy' },
      { id: 'f2', name: 'Zed' },
    ])
  })
  it('lists a friend even without photos, but not a non-friend without a place on the map', () => {
    const ids = mapTickList(friends, photos, me).map(p => p.id)
    expect(ids).toContain('f3')
    expect(ids).not.toContain('x8')
  })
  it('lists each person once and falls back to "A friend" without a name', () => {
    const list = mapTickList([{ id: 'f1', display_name: '' }, { id: 'f1', display_name: 'Amy' }], [photo('p9', 'f1')], me)
    expect(list.filter(p => p.id === 'f1')).toHaveLength(1)
    expect(list.find(p => p.id === 'f1').name).toBe('A friend')
  })
  it('copes with nothing at all', () => {
    expect(mapTickList(undefined, undefined, me)).toEqual([{ id: me, name: 'Me' }])
  })
})

describe('hideOwners', () => {
  it('keeps everything when nobody is hidden', () => {
    expect(hideOwners(photos, new Set())).toEqual(photos)
    expect(hideOwners(photos, undefined)).toEqual(photos)
  })
  it('drops photos of hidden people only', () => {
    expect(hideOwners(photos, new Set(['f1', 'x9'])).map(p => p.id)).toEqual(['p1', 'p3', 'p5'])
  })
  it('can hide my own photos too', () => {
    expect(hideOwners(photos, new Set([me])).map(p => p.id)).toEqual(['p2', 'p3', 'p4', 'p5'])
  })
})

describe('togglePerson', () => {
  it('adds an id that is not hidden and removes one that is', () => {
    expect([...togglePerson(new Set(), 'f1')]).toEqual(['f1'])
    expect([...togglePerson(new Set(['f1', 'f2']), 'f1')]).toEqual(['f2'])
  })
  it('does not change the set it was given', () => {
    const hidden = new Set(['f1'])
    togglePerson(hidden, 'f2')
    expect([...hidden]).toEqual(['f1'])
  })
})

describe('onlyMe', () => {
  it('hides everyone except me', () => {
    const list = mapTickList(friends, photos, me)
    expect([...onlyMe(list, me)].sort()).toEqual(['f1', 'f2', 'f3', 'x9'])
  })
})

describe('peopleSummary', () => {
  const list = mapTickList(friends, photos, me) // 5 people
  it('says Everyone when nobody is hidden', () => {
    expect(peopleSummary(list, new Set(), me)).toBe('Everyone')
  })
  it('says Only me when everyone else is hidden', () => {
    expect(peopleSummary(list, onlyMe(list, me), me)).toBe('Only me')
  })
  it('counts the people shown otherwise', () => {
    expect(peopleSummary(list, new Set(['f1', 'f2']), me)).toBe('3 of 5 people')
  })
  it('says No one when everybody is hidden', () => {
    expect(peopleSummary(list, new Set(list.map(p => p.id)), me)).toBe('No one')
  })
  it('ignores hidden ids that are not in the list', () => {
    expect(peopleSummary(list, new Set(['gone']), me)).toBe('Everyone')
  })
  it('says Everyone when I am the only person', () => {
    expect(peopleSummary([{ id: me, name: 'Me' }], new Set(), me)).toBe('Everyone')
  })
})
