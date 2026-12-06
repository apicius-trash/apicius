import { describe, it, expect } from 'vitest'
import { canAddCover, coverPhotoPath } from '@/lib/recipeCover'

const me = '00000000-0000-0000-0000-00000000000a'
const id = '11111111-2222-3333-4444-555555555555'

describe('canAddCover', () => {
  it('lets the uploader add a cover to a ready recipe without one (e.g. a Serious Eats link whose photo was refused)', () => {
    expect(canAddCover({ uploaded_by: me, status: 'ready', cover_path: null }, me)).toBe(true)
  })
  it('not when it already has a cover', () => {
    expect(canAddCover({ uploaded_by: me, status: 'ready', cover_path: 'covers/x/y.jpg' }, me)).toBe(false)
  })
  it('not for someone else, or signed out', () => {
    expect(canAddCover({ uploaded_by: 'someone-else', status: 'ready', cover_path: null }, me)).toBe(false)
    expect(canAddCover({ uploaded_by: me, status: 'ready', cover_path: null }, null)).toBe(false)
  })
  it('not on an edited copy (it shows the original\'s cover, ADR 0015)', () => {
    expect(canAddCover({ uploaded_by: me, status: 'ready', cover_path: null, is_copy: true }, me)).toBe(false)
  })
  it('not while the recipe is still being read', () => {
    expect(canAddCover({ uploaded_by: me, status: 'processing', cover_path: null }, me)).toBe(false)
  })
})

describe('coverPhotoPath', () => {
  it('stores it under the uploader\'s own covers folder as a jpg', () => {
    expect(coverPhotoPath(me, id)).toBe(`covers/${me}/${id}.jpg`)
  })
})
