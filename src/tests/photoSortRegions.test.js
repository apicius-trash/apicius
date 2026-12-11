// Sorting and grouping my food photos by country and by continent (11 Dec 2026). The country is the
// last part of the place name ("Bangkok, Thailand"); the continent comes from a built-in list of
// country names (English, as the place search returns them). Pure.
import { describe, it, expect } from 'vitest'
import { countryOf, continentOf, sortPhotos, groupPhotosByPlace, NO_PLACE, OTHER_CONTINENT } from '@/lib/photoSort'

const photo = (id, place_name, taken_on, created_at = '2026-12-01T10:00:00Z') => ({ id, place_name, taken_on, created_at })

const A = photo('a', 'Bangkok, Thailand', '2026-03-01')
const B = photo('b', 'Haarlem, Netherlands', '2026-11-20')
const C = photo('c', 'Bangkok, Thailand', '2026-03-05')
const D = photo('d', null, '2026-12-02')
const E = photo('e', 'Amsterdam, Netherlands', '2026-12-05')
const F = photo('f', 'Lima, Peru', '2026-06-01')
const G = photo('g', 'Atlantis, Narnia', '2026-07-01')
const ALL = [A, B, C, D, E, F, G]
const ids = list => list.map(p => p.id)

describe('countryOf', () => {
  it('is the last part of the place name', () => {
    expect(countryOf('Bangkok, Thailand')).toBe('Thailand')
    expect(countryOf('Cafe Central, Vienna, Austria')).toBe('Austria')
    expect(countryOf('  Haarlem ,  Netherlands ')).toBe('Netherlands')
  })

  it('is the whole name when it has one part, and null for no place', () => {
    expect(countryOf('Netherlands')).toBe('Netherlands')
    for (const v of [null, undefined, '', '   ']) expect(countryOf(v)).toBeNull()
  })
})

describe('continentOf', () => {
  it('names the continent of common countries', () => {
    const expected = {
      Thailand: 'Asia', Japan: 'Asia', 'South Korea': 'Asia', India: 'Asia',
      Netherlands: 'Europe', Italy: 'Europe', 'United Kingdom': 'Europe', Czechia: 'Europe', Turkey: 'Asia',
      'United States': 'North America', Mexico: 'North America', Canada: 'North America',
      Peru: 'South America', Brazil: 'South America',
      Egypt: 'Africa', Morocco: 'Africa', 'South Africa': 'Africa',
      Australia: 'Oceania', 'New Zealand': 'Oceania',
    }
    for (const [country, continent] of Object.entries(expected)) expect(continentOf(country), country).toBe(continent)
  })

  it('knows common alternative names, ignoring case', () => {
    expect(continentOf('USA')).toBe('North America')
    expect(continentOf('United States of America')).toBe('North America')
    expect(continentOf('Czech Republic')).toBe('Europe')
    expect(continentOf('Türkiye')).toBe('Asia')
    expect(continentOf('uk')).toBe('Europe')
    expect(continentOf('thailand')).toBe('Asia')
  })

  it('is null for a country it does not know or no country', () => {
    expect(continentOf('Narnia')).toBeNull()
    expect(continentOf(null)).toBeNull()
  })
})

describe('sortPhotos by country and continent', () => {
  it('sorts by country A-Z, then city A-Z, then newest first; no place last', () => {
    expect(ids(sortPhotos(ALL, 'country'))).toEqual(['g', 'e', 'b', 'f', 'c', 'a', 'd'])
  })

  it('sorts by continent A-Z, then country, city and newest; unknown countries after the continents, no place last', () => {
    expect(ids(sortPhotos(ALL, 'continent'))).toEqual(['c', 'a', 'e', 'b', 'f', 'g', 'd'])
  })
})

describe('groupPhotosByPlace by country and continent', () => {
  it('groups by country, A-Z, no place last', () => {
    const groups = groupPhotosByPlace(ALL, 'country')
    expect(groups.map(g => g.label)).toEqual(['Narnia', 'Netherlands', 'Peru', 'Thailand', NO_PLACE])
    expect(ids(groups[1].photos)).toEqual(['e', 'b'])
  })

  it('groups by continent, A-Z, then Other for unknown countries, then no place', () => {
    const groups = groupPhotosByPlace(ALL, 'continent')
    expect(groups.map(g => g.label)).toEqual(['Asia', 'Europe', 'South America', OTHER_CONTINENT, NO_PLACE])
    expect(ids(groups[0].photos)).toEqual(['c', 'a'])
    expect(ids(groups[3].photos)).toEqual(['g'])
  })

  it('gives every group a stable, distinct key', () => {
    for (const sort of ['country', 'continent']) {
      const groups = groupPhotosByPlace(ALL, sort)
      expect(new Set(groups.map(g => g.key)).size).toBe(groups.length)
    }
  })

  it('still groups by city for the other sorts', () => {
    expect(groupPhotosByPlace(ALL, 'newest').map(g => g.label)).toContain('Bangkok, Thailand')
  })
})
