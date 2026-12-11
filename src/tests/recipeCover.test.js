import { describe, it, expect } from 'vitest'
import { canAddCover, canChangeCover, ownCoverFile, coverPhotoPath } from '@/lib/recipeCover'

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

describe('canChangeCover', () => {
  const recipe = { uploaded_by: me, status: 'ready', cover_path: `covers/${me}/${id}.jpg`, is_copy: false }

  it('lets the uploader change or remove the cover of a ready recipe that has one', () => {
    expect(canChangeCover(recipe, me)).toBe(true)
    expect(canChangeCover({ ...recipe, cover_path: 'covers/someone-else/x.jpg' }, me)).toBe(true)
  })

  it('is false when there is no cover to change (the Add button is for that)', () => {
    expect(canChangeCover({ ...recipe, cover_path: null }, me)).toBe(false)
  })

  it('is false for anyone but the uploader, for copies, and for recipes that are not ready', () => {
    expect(canChangeCover(recipe, 'someone-else')).toBe(false)
    expect(canChangeCover(recipe, null)).toBe(false)
    expect(canChangeCover({ ...recipe, is_copy: true }, me)).toBe(false)
    expect(canChangeCover({ ...recipe, status: 'held' }, me)).toBe(false)
    expect(canChangeCover(null, me)).toBe(false)
  })

  it('is never true together with canAddCover', () => {
    for (const cover_path of [null, `covers/${me}/${id}.jpg`]) {
      const r = { ...recipe, cover_path }
      expect(canAddCover(r, me) && canChangeCover(r, me)).toBe(false)
    }
  })
})

describe('ownCoverFile', () => {
  it('is true for a file in my own covers folder, which I may delete', () => {
    expect(ownCoverFile(`covers/${me}/${id}.jpg`, me)).toBe(true)
  })

  it('is false for someone else\'s folder, other folders, tricks and no path', () => {
    expect(ownCoverFile(`covers/someone-else/${id}.jpg`, me)).toBe(false)
    expect(ownCoverFile(`recipes/${me}/${id}.pdf`, me)).toBe(false)
    expect(ownCoverFile(`covers/${me}/../other/${id}.jpg`, me)).toBe(false)
    expect(ownCoverFile(`covers/${me}x/${id}.jpg`, me)).toBe(false)
    expect(ownCoverFile(null, me)).toBe(false)
    expect(ownCoverFile(`covers/${me}/${id}.jpg`, null)).toBe(false)
  })
})
