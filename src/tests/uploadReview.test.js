// The admin review page for flagged uploads (docs/adr/0017): what it lists, in what order.
import { describe, it, expect } from 'vitest'
import { reviewQueue, uploadKind } from '@/lib/uploadReview'

const row = (id, status, completed, extra = {}) => ({ id, status, processing_completed_at: completed, ...extra })

describe('reviewQueue', () => {
  it('lists flagged uploads first, then those on hold, oldest first within each', () => {
    const rows = [
      row('held-new', 'held', '2026-12-06T10:00:00Z'),
      row('flag-new', 'flagged', '2026-12-07T09:00:00Z'),
      row('held-old', 'held', '2026-12-01T10:00:00Z'),
      row('flag-old', 'flagged', '2026-12-05T09:00:00Z'),
    ]
    expect(reviewQueue(rows).map(r => r.id)).toEqual(['flag-old', 'flag-new', 'held-old', 'held-new'])
  })

  it('leaves out anything that is not flagged or held (a decision just made, for example)', () => {
    const rows = [row('a', 'flagged', '2026-12-05T09:00:00Z'), row('b', 'pending', null), row('c', 'rejected', '2026-12-05T09:00:00Z')]
    expect(reviewQueue(rows).map(r => r.id)).toEqual(['a'])
  })

  it('puts uploads without a time last in their group', () => {
    const rows = [row('none', 'flagged', null), row('dated', 'flagged', '2026-12-05T09:00:00Z')]
    expect(reviewQueue(rows).map(r => r.id)).toEqual(['dated', 'none'])
  })

  it('does not change the list it was given, and copes with none', () => {
    const rows = [row('b', 'held', '2026-12-02T00:00:00Z'), row('a', 'flagged', '2026-12-03T00:00:00Z')]
    reviewQueue(rows)
    expect(rows.map(r => r.id)).toEqual(['b', 'a'])
    expect(reviewQueue(null)).toEqual([])
  })
})

describe('uploadKind', () => {
  it('names what was uploaded', () => {
    expect(uploadKind({ storage_path: 'recipes/u/x.pdf' })).toBe('PDF')
    expect(uploadKind({ page_photos: ['pages/u/r/1.jpg', 'pages/u/r/2.jpg'] })).toBe('2 cookbook photos')
    expect(uploadKind({ page_photos: ['pages/u/r/1.jpg'] })).toBe('1 cookbook photo')
    expect(uploadKind({ source_url: 'https://example.com/soup', page_photos: [] })).toBe('Link')
    expect(uploadKind({})).toBe('Upload')
  })
})
