// Upload review for photos without a place: group by day, select several, act on the selection.
import { describe, it, expect } from 'vitest'
import { groupByDay, toggleIds, placeForSelected, dropSelected, dropWithoutPlace } from '@/lib/photoBatch'

const item = (id, takenOn, extra = {}) => ({ id, name: `${id}.jpg`, exif: { takenOn }, place: null, fromPhoto: false, ...extra })
const paris = { label: 'Paris, France' }

describe('groupByDay', () => {
  it('groups photos by the day they were taken, oldest day first', () => {
    const groups = groupByDay([item('a', '2018-07-16'), item('b', '2018-07-15'), item('c', '2018-07-16')])
    expect(groups.map(g => g.key)).toEqual(['2018-07-15', '2018-07-16'])
    expect(groups[1].items.map(i => i.id)).toEqual(['a', 'c'])
  })

  it('labels a day in plain words', () => {
    expect(groupByDay([item('a', '2018-07-05')])[0].label).toBe('5 Jul 2018')
    expect(groupByDay([item('a', '2018-11-23')])[0].label).toBe('23 Nov 2018')
  })

  it('puts photos with no date last, in an Unknown date group', () => {
    const groups = groupByDay([item('a', null), item('b', '2018-07-15'), { id: 'c', name: 'c.jpg' }])
    expect(groups.map(g => g.label)).toEqual(['15 Jul 2018', 'Unknown date'])
    expect(groups[1].items.map(i => i.id)).toEqual(['a', 'c'])
  })

  it('returns nothing for no photos', () => {
    expect(groupByDay([])).toEqual([])
    expect(groupByDay(null)).toEqual([])
  })
})

describe('toggleIds', () => {
  it('selects ids that are not all selected yet', () => {
    expect([...toggleIds(new Set(['a']), ['a', 'b'])].sort()).toEqual(['a', 'b'])
    expect([...toggleIds(new Set(), ['a', 'b'])].sort()).toEqual(['a', 'b'])
  })

  it('deselects ids when all of them are selected', () => {
    expect([...toggleIds(new Set(['a', 'b', 'c']), ['a', 'b'])]).toEqual(['c'])
  })

  it('does not change the set it was given', () => {
    const before = new Set(['a'])
    toggleIds(before, ['a'])
    expect([...before]).toEqual(['a'])
  })
})

describe('placeForSelected', () => {
  it('gives the place to the selected photos that have none', () => {
    const out = placeForSelected([item('a', null), item('b', null)], new Set(['a']), paris)
    expect(out.find(i => i.id === 'a').place).toBe(paris)
    expect(out.find(i => i.id === 'b').place).toBeNull()
  })

  it('never replaces a place read from the photo', () => {
    const rome = { label: 'Rome, Italy' }
    const out = placeForSelected([item('a', null, { place: rome, fromPhoto: true })], new Set(['a']), paris)
    expect(out[0].place).toBe(rome)
  })

  it('can remove a place by passing null', () => {
    const out = placeForSelected([item('a', null, { place: paris })], new Set(['a']), null)
    expect(out[0].place).toBeNull()
  })
})

describe('dropSelected', () => {
  it('leaves the selected photos out of the batch', () => {
    expect(dropSelected([item('a', null), item('b', null), item('c', null)], new Set(['a', 'c'])).map(i => i.id)).toEqual(['b'])
  })
})

describe('dropWithoutPlace', () => {
  it('leaves out every photo that has no place, keeping those with one', () => {
    const items = [
      item('a', null),
      item('b', null, { place: paris }),
      item('c', null, { place: paris, fromPhoto: true }),
      item('d', null, { lookupFailed: true }),
    ]
    expect(dropWithoutPlace(items).map(i => i.id)).toEqual(['b', 'c'])
  })

  it('returns an empty list when nothing has a place', () => {
    expect(dropWithoutPlace([item('a', null)])).toEqual([])
  })
})
