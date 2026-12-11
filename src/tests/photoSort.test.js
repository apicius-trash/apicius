// Sorting and grouping my food photos (Settings food photos list, decided 11 Dec 2026): newest or
// oldest first by the date taken (the date added when there is none), or by place A-Z; the list is
// grouped under city headings, and photos without a place go in a "No place" group at the end. Pure.
import { describe, it, expect } from 'vitest'
import { PHOTO_SORTS, sortPhotos, groupPhotosByPlace, NO_PLACE } from '@/lib/photoSort'

const photo = (id, place_name, taken_on, created_at = '2026-12-01T10:00:00Z') => ({ id, place_name, taken_on, created_at })

const A = photo('a', 'Bangkok, Thailand', '2026-03-01')
const B = photo('b', 'Haarlem, Netherlands', '2026-11-20')
const C = photo('c', 'Bangkok, Thailand', '2026-03-05')
const D = photo('d', null, '2026-12-02')
const E = photo('e', 'Amsterdam, Netherlands', null, '2026-12-05T09:00:00Z')
const ALL = [A, B, C, D, E]
const ids = list => list.map(p => p.id)

describe('PHOTO_SORTS', () => {
  it('offers newest, oldest, place, country and continent', () => {
    expect(PHOTO_SORTS.map(s => s.id)).toEqual(['newest', 'oldest', 'place', 'country', 'continent'])
    expect(PHOTO_SORTS.every(s => typeof s.label === 'string' && s.label)).toBe(true)
  })
})

describe('sortPhotos', () => {
  it('sorts newest first by the date taken, using the date added when there is none', () => {
    // e has no taken_on: its created_at (5 Dec) counts
    expect(ids(sortPhotos(ALL, 'newest'))).toEqual(['e', 'd', 'b', 'c', 'a'])
  })

  it('sorts oldest first', () => {
    expect(ids(sortPhotos(ALL, 'oldest'))).toEqual(['a', 'c', 'b', 'd', 'e'])
  })

  it('sorts by place A-Z, newest first within a place, photos without a place last', () => {
    expect(ids(sortPhotos(ALL, 'place'))).toEqual(['e', 'c', 'a', 'b', 'd'])
  })

  it('breaks a tie on the date by the time added, newest first', () => {
    const x = photo('x', 'Rome, Italy', '2026-05-01', '2026-12-01T10:00:00Z')
    const y = photo('y', 'Rome, Italy', '2026-05-01', '2026-12-03T10:00:00Z')
    expect(ids(sortPhotos([x, y], 'newest'))).toEqual(['y', 'x'])
  })

  it('does not change the list it is given, and falls back to newest for an unknown sort', () => {
    const copy = [...ALL]
    sortPhotos(ALL, 'oldest')
    expect(ALL).toEqual(copy)
    expect(ids(sortPhotos(ALL, 'nonsense'))).toEqual(ids(sortPhotos(ALL, 'newest')))
  })

  it('treats a blank place as no place', () => {
    const blank = photo('z', '   ', '2026-12-10')
    expect(ids(sortPhotos([blank, A], 'place'))).toEqual(['a', 'z'])
  })
})

describe('groupPhotosByPlace', () => {
  it('groups by city, cities ordered by their first photo in the chosen sort', () => {
    const groups = groupPhotosByPlace(ALL, 'newest')
    expect(groups.map(g => g.label)).toEqual(['Amsterdam, Netherlands', 'Haarlem, Netherlands', 'Bangkok, Thailand', NO_PLACE])
    expect(ids(groups[2].photos)).toEqual(['c', 'a'])
  })

  it('orders cities by their oldest photo when sorting oldest first', () => {
    const groups = groupPhotosByPlace(ALL, 'oldest')
    expect(groups.map(g => g.label)).toEqual(['Bangkok, Thailand', 'Haarlem, Netherlands', 'Amsterdam, Netherlands', NO_PLACE])
    expect(ids(groups[0].photos)).toEqual(['a', 'c'])
  })

  it('orders cities A-Z when sorting by place', () => {
    const groups = groupPhotosByPlace(ALL, 'place')
    expect(groups.map(g => g.label)).toEqual(['Amsterdam, Netherlands', 'Bangkok, Thailand', 'Haarlem, Netherlands', NO_PLACE])
  })

  it('always puts photos without a place in the last group, and leaves the group out when there are none', () => {
    expect(groupPhotosByPlace([D, A], 'oldest').map(g => g.label)).toEqual(['Bangkok, Thailand', NO_PLACE])
    expect(groupPhotosByPlace([A, B], 'newest').map(g => g.label)).toEqual(['Haarlem, Netherlands', 'Bangkok, Thailand'])
  })

  it('gives every group a stable key and returns nothing for no photos', () => {
    const groups = groupPhotosByPlace(ALL, 'newest')
    expect(new Set(groups.map(g => g.key)).size).toBe(groups.length)
    expect(groupPhotosByPlace([], 'newest')).toEqual([])
  })
})
