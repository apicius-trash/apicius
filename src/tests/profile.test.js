// Profile pages (docs/adr/0021): what a person's page shows, from rows the viewer's own login can already read.
import { describe, it, expect } from 'vitest'
import {
  profileLink, memberSinceText, uploadedRecipes, shownPhotos, photoPlaces, recentComments, profileSummary, profileEmptyText,
} from '@/lib/profile'

const ID = '3f2b8c1e-9a4d-4e7b-8c55-0d1e2f3a4b5c'

describe('profileLink', () => {
  it('is /people/ and the id', () => {
    expect(profileLink(ID)).toBe(`/people/${ID}`)
  })
  it('is null for anything that is not an id, so a name never links to a wrong page', () => {
    expect(profileLink(null)).toBeNull()
    expect(profileLink('')).toBeNull()
    expect(profileLink('abc')).toBeNull()
    expect(profileLink(`${ID}/../x`)).toBeNull()
    expect(profileLink(5)).toBeNull()
  })
})

describe('memberSinceText', () => {
  it('names the month and year', () => {
    expect(memberSinceText('2026-12-12T10:00:00Z')).toBe('Member since December 2026')
    expect(memberSinceText('2026-01-31T23:59:59Z')).toBe('Member since January 2026')
  })
  it('is empty for a missing or unreadable date', () => {
    expect(memberSinceText(null)).toBe('')
    expect(memberSinceText('nonsense')).toBe('')
  })
})

describe('uploadedRecipes', () => {
  const recipes = [
    { id: 'a', uploaded_by: ID, status: 'ready', is_copy: false, created_at: '2026-12-01T10:00:00Z' },
    { id: 'b', uploaded_by: ID, status: 'ready', is_copy: false, created_at: '2026-12-05T10:00:00Z' },
    { id: 'c', uploaded_by: ID, status: 'ready', is_copy: true, created_at: '2026-12-06T10:00:00Z' },
    { id: 'd', uploaded_by: ID, status: 'held', is_copy: false, created_at: '2026-12-07T10:00:00Z' },
    { id: 'e', uploaded_by: 'someone-else', status: 'ready', is_copy: false, created_at: '2026-12-08T10:00:00Z' },
  ]
  it('lists the person\'s ready uploads, newest first, never edited copies', () => {
    expect(uploadedRecipes(recipes, ID).map(r => r.id)).toEqual(['b', 'a'])
  })
  it('copes with no list', () => {
    expect(uploadedRecipes(undefined, ID)).toEqual([])
  })
})

describe('shownPhotos', () => {
  const photos = [
    { id: 'p1', owner_id: ID, check_status: 'ok', taken_on: '2026-11-01', created_at: '2026-11-02T00:00:00Z' },
    { id: 'p2', owner_id: ID, check_status: 'ok', taken_on: '2026-12-01', created_at: '2026-12-02T00:00:00Z' },
    { id: 'p3', owner_id: ID, check_status: 'held', taken_on: '2026-12-03', created_at: '2026-12-03T00:00:00Z' },
    { id: 'p4', owner_id: ID, check_status: 'pending', taken_on: null, created_at: '2026-12-04T00:00:00Z' },
    { id: 'p5', owner_id: 'someone-else', check_status: 'ok', taken_on: '2026-12-05', created_at: '2026-12-05T00:00:00Z' },
  ]
  it('keeps the person\'s photos that passed the safety check, newest first', () => {
    expect(shownPhotos(photos, ID).map(p => p.id)).toEqual(['p2', 'p1'])
  })
  it('copes with no list', () => {
    expect(shownPhotos(null, ID)).toEqual([])
  })
})

describe('photoPlaces', () => {
  const photos = [
    { place_name: 'Bangkok, Thailand' }, { place_name: ' bangkok, thailand ' }, { place_name: 'Haarlem, Netherlands' },
    { place_name: 'Bangkok, Thailand' }, { place_name: null }, { place_name: '' }, {},
  ]
  it('counts photos per place, ignoring case and spaces, most photos first then A-Z', () => {
    expect(photoPlaces(photos)).toEqual([
      { name: 'Bangkok, Thailand', count: 3 },
      { name: 'Haarlem, Netherlands', count: 1 },
    ])
  })
  it('breaks ties alphabetically', () => {
    expect(photoPlaces([{ place_name: 'Oslo, Norway' }, { place_name: 'Athens, Greece' }]).map(p => p.name)).toEqual(['Athens, Greece', 'Oslo, Norway'])
  })
  it('is empty with no places', () => {
    expect(photoPlaces([{ place_name: null }])).toEqual([])
    expect(photoPlaces(undefined)).toEqual([])
  })
})

describe('recentComments', () => {
  const comment = (id, over = {}) => ({ id, author: ID, body: `text ${id}`, created_at: `2026-12-${String(id).padStart(2, '0')}T10:00:00Z`, hidden_at: null, ...over })
  it('lists the person\'s visible comments, newest first', () => {
    const list = [comment(1), comment(3), comment(2, { hidden_at: '2026-12-09T00:00:00Z' }), comment(4, { author: 'someone-else' })]
    expect(recentComments(list, ID).map(c => c.id)).toEqual([3, 1])
  })
  it('stops at the limit (10 by default)', () => {
    const list = Array.from({ length: 15 }, (_, i) => comment(i + 1))
    expect(recentComments(list, ID)).toHaveLength(10)
    expect(recentComments(list, ID, 3).map(c => c.id)).toEqual([15, 14, 13])
  })
  it('copes with no list', () => {
    expect(recentComments(undefined, ID)).toEqual([])
  })
})

describe('profileSummary', () => {
  it('counts recipes, photos and places from what was loaded', () => {
    const summary = profileSummary({
      recipes: [{ id: 'a' }, { id: 'b' }],
      photos: [{ place_name: 'Bangkok, Thailand' }, { place_name: 'bangkok, thailand' }, { place_name: 'Oslo, Norway' }, { place_name: null }],
    })
    expect(summary).toEqual({ recipes: 2, photos: 4, places: 2 })
  })
  it('is all zeros with nothing', () => {
    expect(profileSummary({})).toEqual({ recipes: 0, photos: 0, places: 0 })
    expect(profileSummary()).toEqual({ recipes: 0, photos: 0, places: 0 })
  })
})

describe('profileEmptyText', () => {
  it('speaks to the person on their own page', () => {
    expect(profileEmptyText('recipes', { isMe: true, name: 'Chris' })).toBe("You haven't added any recipes yet.")
    expect(profileEmptyText('photos', { isMe: true, name: 'Chris' })).toBe("You haven't added any food photos yet.")
    expect(profileEmptyText('comments', { isMe: true, name: 'Chris' })).toBe("You haven't commented on any recipes yet.")
  })
  it('on someone else\'s page says only that nothing is visible to you', () => {
    expect(profileEmptyText('recipes', { isMe: false, name: 'Alex' })).toBe('Nothing here that you can see yet.')
    expect(profileEmptyText('photos', { isMe: false, name: 'Alex' })).toBe('Nothing here that you can see yet.')
    expect(profileEmptyText('comments', { isMe: false, name: 'Alex' })).toBe('Nothing here that you can see yet.')
  })
})
