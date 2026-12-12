// Bug (12 Dec 2026): choosing a group on the food map showed only photos shared WITH that group, so a group
// nobody had posted to showed 0. It should show photos by every member of the group.
import { describe, it, expect } from 'vitest'
import { filterMapPhotos } from '@/lib/foodMap'

const me = 'u-me'
const photo = (id, owner, extra = {}) => ({ id, owner_id: owner, lat: 1, lon: 2, visibility: 'friends', group_id: null, ...extra })
const photos = [
  photo('p1', me),
  photo('p2', 'u-ann'),
  photo('p3', 'u-bob'),
  photo('p4', 'u-cy', { visibility: 'group', group_id: 'g1' }),
  photo('p5', 'u-ann', { lat: null, lon: null }),
]
const groups = [
  { id: 'g1', members: [{ user_id: 'u-ann' }, { user_id: 'u-bob' }] },
  { id: 'g2', members: [{ user_id: me }] },
  { id: 'g3', members: [] },
]
const ids = (list) => list.map(p => p.id)

describe('filterMapPhotos with a group', () => {
  it('shows photos by every member of the group, even if none was shared with the group', () => {
    expect(ids(filterMapPhotos(photos, 'group:g1', me, groups))).toEqual(['p2', 'p3', 'p4'])
  })
  it('still shows photos shared with the group by someone who is no longer a member', () => {
    expect(ids(filterMapPhotos(photos, 'group:g1', me, groups))).toContain('p4')
  })
  it('includes my own photos when I am a member', () => {
    expect(ids(filterMapPhotos(photos, 'group:g2', me, groups))).toEqual(['p1'])
  })
  it('leaves out photos without a place', () => {
    expect(ids(filterMapPhotos(photos, 'group:g1', me, groups))).not.toContain('p5')
  })
  it('shows nothing for an empty or unknown group', () => {
    expect(filterMapPhotos(photos, 'group:g3', me, groups)).toEqual([])
    expect(filterMapPhotos(photos, 'group:nope', me, groups)).toEqual([])
  })
  it('falls back to photos shared with the group when no groups are given', () => {
    expect(ids(filterMapPhotos(photos, 'group:g1', me))).toEqual(['p4'])
  })
})
