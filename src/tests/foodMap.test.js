// Food map, phase F2 (docs/adr/0012): which photos show, and how they become map points.
import { describe, it, expect } from 'vitest'
import { mapFilterOptions, filterMapPhotos, placePoints, photosAt, mapBounds, placeKey, mapPeople, mapGestures, newFromFriends, latestPhotoLines, mapSummaryText, viewCountText, shouldRecordView, photoCheckText, photosToCheck } from '@/lib/foodMap'

const me = 'u-me'
const photo = (id, owner, lat, lon, extra = {}) => ({ id, owner_id: owner, lat, lon, place_name: `P${lat},${lon}`, visibility: 'friends', group_id: null, created_at: `2026-11-${10 + Number(id.slice(1))}T00:00:00Z`, ...extra })
const photos = [
  photo('p1', me, 52.38121, 4.63684),
  photo('p2', 'u-ann', 52.38121, 4.63684),
  photo('p3', 'u-ann', 13.75, 100.49, { visibility: 'group', group_id: 'g1' }),
  photo('p4', me, 48.85, 2.35, { visibility: 'group', group_id: 'g1' }),
  photo('p5', 'u-bob', null, null),
]

describe('mapFilterOptions', () => {
  it('offers everyone, mine, friends, then my groups by name', () => {
    expect(mapFilterOptions([{ id: 'g2', name: 'Work' }, { id: 'g1', name: 'Family' }])).toEqual([
      { value: 'all', label: 'Everyone' },
      { value: 'mine', label: 'Mine' },
      { value: 'friends', label: 'Friends' },
      { value: 'group:g1', label: 'Family' },
      { value: 'group:g2', label: 'Work' },
    ])
    expect(mapFilterOptions()).toHaveLength(3)
  })
})

describe('filterMapPhotos', () => {
  const ids = (list) => list.map(p => p.id)
  it('leaves out photos without a place', () => {
    expect(ids(filterMapPhotos(photos, 'all', me))).toEqual(['p1', 'p2', 'p3', 'p4'])
  })
  it('mine: only my photos; friends: only other people’s', () => {
    expect(ids(filterMapPhotos(photos, 'mine', me))).toEqual(['p1', 'p4'])
    expect(ids(filterMapPhotos(photos, 'friends', me))).toEqual(['p2', 'p3'])
  })
  it('a group: photos shared with that group, mine included', () => {
    expect(ids(filterMapPhotos(photos, 'group:g1', me))).toEqual(['p3', 'p4'])
    expect(filterMapPhotos(photos, 'group:nope', me)).toEqual([])
  })
  it('treats an unknown filter as everyone', () => {
    expect(filterMapPhotos(photos, undefined, me)).toHaveLength(4)
    expect(filterMapPhotos(undefined, 'all', me)).toEqual([])
  })
})

describe('placePoints', () => {
  it('makes one point per place, with how many photos are there', () => {
    const fc = placePoints(filterMapPhotos(photos, 'all', me))
    expect(fc.type).toBe('FeatureCollection')
    expect(fc.features).toHaveLength(3)
    const haarlem = fc.features.find(f => f.properties.count === 2)
    expect(haarlem.geometry).toEqual({ type: 'Point', coordinates: [4.63684, 52.38121] })
    expect(haarlem.properties).toEqual({ key: placeKey(photos[0]), count: 2, label: 'P52.38121,4.63684' })
  })
  it('gives an empty collection for no photos', () => {
    expect(placePoints([])).toEqual({ type: 'FeatureCollection', features: [] })
  })
})

describe('photosAt', () => {
  it('lists the photos at one place, newest first', () => {
    expect(photosAt(photos, placeKey(photos[0])).map(p => p.id)).toEqual(['p2', 'p1'])
    expect(photosAt(photos, 'nowhere')).toEqual([])
  })
})

describe('mapBounds', () => {
  it('fits all the photos ([west, south], [east, north])', () => {
    expect(mapBounds(filterMapPhotos(photos, 'all', me))).toEqual([[2.35, 13.75], [100.49, 52.38121]])
  })
  it('gives nothing for no photos, and a small box around a single place', () => {
    expect(mapBounds([])).toBeNull()
    expect(mapBounds([photos[0]])).toEqual([[4.13684, 51.88121], [5.13684, 52.88121]])
  })
})

describe('per-person filter (4 Dec)', () => {
  const named = [
    photo('p1', me, 52.38, 4.63, { owner_name: 'You' }),
    photo('p2', 'u-bob', 52.38, 4.63, { owner_name: 'Bob' }),
    photo('p3', 'u-ann', 13.75, 100.49, { owner_name: 'Ann' }),
    photo('p4', 'u-ann', 48.85, 2.35, { owner_name: 'Ann' }),
    photo('p5', 'u-cy', null, null, { owner_name: 'Cy' }),
  ]
  it('lists the other people with photos on the map, by name, once each', () => {
    expect(mapPeople(named, me)).toEqual([{ id: 'u-ann', name: 'Ann' }, { id: 'u-bob', name: 'Bob' }])
    expect(mapPeople(undefined, me)).toEqual([])
  })
  it('adds a "Photos by" choice per person after the groups', () => {
    const opts = mapFilterOptions([{ id: 'g1', name: 'Family' }], [{ id: 'u-ann', name: 'Ann' }])
    expect(opts.slice(3)).toEqual([
      { value: 'group:g1', label: 'Family' },
      { value: 'person:u-ann', label: 'Photos by Ann' },
    ])
  })
  it('shows only that person’s photos with a place', () => {
    expect(filterMapPhotos(named, 'person:u-ann', me).map(p => p.id)).toEqual(['p3', 'p4'])
    expect(filterMapPhotos(named, 'person:u-cy', me)).toEqual([])
  })
})

describe('mapGestures (bug 6 Dec: on phones the map trapped scrolling)', () => {
  it('on touch screens one finger scrolls the page and two fingers move the map', () => {
    expect(mapGestures({ touch: true })).toEqual({ cooperativeGestures: true })
  })
  it('on computers the map keeps normal mouse and trackpad gestures', () => {
    expect(mapGestures({ touch: false })).toEqual({ cooperativeGestures: false })
    expect(mapGestures()).toEqual({ cooperativeGestures: false })
  })
})

// 7 Dec 2026: a map preview and "New from friends" at the top of the Social tab.
describe('newFromFriends', () => {
  const named = [
    ...photos,
    photo('p6', 'u-bob', 35.68, 139.69),
    photo('p7', 'u-cy', 41.9, 12.5),
  ]
  it('the newest photos from other people, not mine, three by default', () => {
    expect(newFromFriends(named, me).map(p => p.id)).toEqual(['p7', 'p6', 'p3'])
  })
  it('skips photos without a place, and takes a different limit', () => {
    expect(newFromFriends(named, me, 5).map(p => p.id)).toEqual(['p7', 'p6', 'p3', 'p2'])
  })
  it('nothing when only my photos are there (or nothing at all)', () => {
    expect(newFromFriends([photo('p1', me, 1, 1)], me)).toEqual([])
    expect(newFromFriends(null, me)).toEqual([])
  })
})

describe('latestPhotoLines', () => {
  const base = { owner_name: 'Ann', place_name: 'Rome', taken_on: '2026-06-12' }
  it('the dish as the title, then who, where and when', () => {
    expect(latestPhotoLines({ ...base, dish_name: 'Carbonara' })).toEqual({ title: 'Carbonara', detail: 'Ann · Rome · 2026-06-12' })
  })
  it('every dish in the title when the photo has several plates', () => {
    const photo = { ...base, dish_name: 'Carbonara', extra_dishes: [{ position: 2, dish_name: 'Tiramisu' }] }
    expect(latestPhotoLines(photo)).toEqual({ title: 'Carbonara + Tiramisu', detail: 'Ann · Rome · 2026-06-12' })
  })
  it('the place as the title when there is no dish, so it is not said twice', () => {
    expect(latestPhotoLines(base)).toEqual({ title: 'Rome', detail: 'Ann · 2026-06-12' })
  })
  it('a plain title when there is neither, and no date when there is none', () => {
    expect(latestPhotoLines({ owner_name: 'Ann' })).toEqual({ title: 'Food photo', detail: 'Ann' })
  })
})

describe('mapSummaryText', () => {
  it('counts photos with a place and the people who took them', () => {
    expect(mapSummaryText(photos)).toBe('4 photos from 2 people')
  })
  it('singular for one', () => {
    expect(mapSummaryText([photo('p1', me, 1, 1)])).toBe('1 photo from 1 person')
  })
  it('nothing for nothing', () => {
    expect(mapSummaryText([])).toBe('')
    expect(mapSummaryText(null)).toBe('')
  })
})

describe('viewCountText', () => {
  it('says how many people viewed the photo', () => {
    expect(viewCountText(3)).toBe('Viewed by 3 people')
  })
  it('singular for one', () => {
    expect(viewCountText(1)).toBe('Viewed by 1 person')
  })
  it('nothing for none, or when the count is not known', () => {
    expect(viewCountText(0)).toBe('')
    expect(viewCountText(null)).toBe('')
    expect(viewCountText(undefined)).toBe('')
  })
})

describe('shouldRecordView', () => {
  it('records a view of someone else\'s photo', () => {
    expect(shouldRecordView({ id: 'p2', owner_id: 'u-ann' }, me)).toBe(true)
  })
  it('does not record the owner opening their own photo', () => {
    expect(shouldRecordView({ id: 'p1', owner_id: me }, me)).toBe(false)
  })
  it('does not record without a photo or without knowing who I am', () => {
    expect(shouldRecordView(null, me)).toBe(false)
    expect(shouldRecordView({ id: 'p2', owner_id: 'u-ann' }, null)).toBe(false)
  })
})

// Moderation (e), ADR 0017: a food photo shows to others only once checked. The owner sees its state.
describe('photoCheckText', () => {
  it('says nothing for a checked photo or one with no state', () => {
    expect(photoCheckText({ check_status: 'ok' })).toBe('')
    expect(photoCheckText({})).toBe('')
    expect(photoCheckText(null)).toBe('')
  })

  it('says Checking for a photo waiting for its check', () => {
    expect(photoCheckText({ check_status: 'pending' })).toBe('Checking this photo. Only you can see it until then.')
  })

  it('says Removed for a photo an admin removed', () => {
    expect(photoCheckText({ check_status: 'removed' })).toBe('Removed: it broke the terms of use.')
  })

  it('says Under review for a held photo', () => {
    expect(photoCheckText({ check_status: 'held' })).toBe('Under review. Only you and the admins can see it.')
  })
})

describe('photosToCheck', () => {
  it('lists my own photos waiting for their check, oldest first', () => {
    const list = [
      { id: 'a', owner_id: me, check_status: 'pending', created_at: '2026-12-02T00:00:00Z' },
      { id: 'b', owner_id: me, check_status: 'ok', created_at: '2026-12-01T00:00:00Z' },
      { id: 'c', owner_id: me, check_status: 'pending', created_at: '2026-12-01T00:00:00Z' },
      { id: 'd', owner_id: me, check_status: 'held', created_at: '2026-12-01T00:00:00Z' },
      { id: 'e', owner_id: 'u-ann', check_status: 'pending', created_at: '2026-12-01T00:00:00Z' },
    ]
    expect(photosToCheck(list, me)).toEqual(['c', 'a'])
  })

  it('returns nothing without a list or without knowing me', () => {
    expect(photosToCheck(null, me)).toEqual([])
    expect(photosToCheck([{ id: 'a', owner_id: me, check_status: 'pending' }], null)).toEqual([])
  })
})
