// Cookbook photos, phase C2 (docs/adr/0013): the pure steps of the upload screen.
import { describe, it, expect } from 'vitest'
import { moveItem, defaultCrop, dragToCrop, cropOutputSize, cookbookFilename } from '@/lib/cookbookUpload'

describe('moveItem', () => {
  const list = ['a', 'b', 'c']
  it('moves a photo up or down, leaving the list as it was', () => {
    expect(moveItem(list, 2, 1)).toEqual(['a', 'c', 'b'])
    expect(moveItem(list, 0, 1)).toEqual(['b', 'a', 'c'])
    expect(list).toEqual(['a', 'b', 'c'])
  })
  it('ignores moves past either end', () => {
    expect(moveItem(list, 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moveItem(list, 2, 3)).toEqual(['a', 'b', 'c'])
  })
})

describe('defaultCrop', () => {
  it('starts with a centred box covering most of the photo, in 4:3', () => {
    expect(defaultCrop({ width: 4000, height: 3000 })).toEqual({ x: 400, y: 300, width: 3200, height: 2400 })
  })
  it('fits a 4:3 box inside a tall photo', () => {
    const c = defaultCrop({ width: 3000, height: 4000 })
    expect(c.width / c.height).toBeCloseTo(4 / 3, 2)
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.width).toBeLessThanOrEqual(3000)
    expect(c.y + c.height).toBeLessThanOrEqual(4000)
  })
})

describe('dragToCrop', () => {
  // The photo is shown at 400×300 on screen; it is really 4000×3000.
  const shown = { width: 400, height: 300 }
  const natural = { width: 4000, height: 3000 }
  it('turns a drag on screen into a box on the real photo', () => {
    expect(dragToCrop({ x: 40, y: 30 }, { x: 240, y: 180 }, shown, natural)).toEqual({ x: 400, y: 300, width: 2000, height: 1500 })
  })
  it('works whichever way you drag', () => {
    expect(dragToCrop({ x: 240, y: 180 }, { x: 40, y: 30 }, shown, natural)).toEqual({ x: 400, y: 300, width: 2000, height: 1500 })
  })
  it('keeps the box inside the photo', () => {
    expect(dragToCrop({ x: -50, y: -10 }, { x: 900, y: 400 }, shown, natural)).toEqual({ x: 0, y: 0, width: 4000, height: 3000 })
  })
  it('gives nothing for a tap or a tiny box (under 5% of the photo either way)', () => {
    expect(dragToCrop({ x: 100, y: 100 }, { x: 101, y: 101 }, shown, natural)).toBeNull()
    expect(dragToCrop({ x: 100, y: 100 }, { x: 300, y: 110 }, shown, natural)).toBeNull()
  })
})

describe('cropOutputSize', () => {
  it('shrinks the cover to at most 1200 px wide, keeping its shape', () => {
    expect(cropOutputSize({ width: 3200, height: 2400 })).toEqual({ width: 1200, height: 900 })
  })
  it('never enlarges a small crop', () => {
    expect(cropOutputSize({ width: 600, height: 400 })).toEqual({ width: 600, height: 400 })
  })
})

describe('cookbookFilename', () => {
  it('names the recipe row after the first photo, tidied', () => {
    expect(cookbookFilename(['IMG_1234.HEIC', 'IMG_1235.HEIC'])).toBe('Cookbook photos - IMG_1234.HEIC')
    expect(cookbookFilename(['räk/smörgås?.jpg'])).toBe('Cookbook photos - rksmrgs.jpg')
    expect(cookbookFilename([])).toBe('Cookbook photos')
  })
})
