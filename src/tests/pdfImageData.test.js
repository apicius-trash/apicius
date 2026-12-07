import { describe, it, expect } from 'vitest'
import { imageRgba } from '@/lib/pdfImageData'

// 7 Dec 2026: a web page saved as PDF often splits its dish photo across a page break, so
// cropping what shows on one page cuts the photo in half. Instead the cover takes the whole
// image as pdf.js decoded it ({ width, height, kind, data }) and turns it into RGBA pixels
// for a canvas. kind: 1 = 1 bit grey (rows padded to whole bytes), 2 = RGB, 3 = RGBA.

describe('imageRgba', () => {
  it('RGB gets a solid alpha channel', () => {
    const img = { width: 2, height: 1, kind: 2, data: new Uint8ClampedArray([10, 20, 30, 40, 50, 60]) }
    expect([...imageRgba(img)]).toEqual([10, 20, 30, 255, 40, 50, 60, 255])
  })

  it('RGBA is copied as it is', () => {
    const img = { width: 1, height: 1, kind: 3, data: new Uint8ClampedArray([1, 2, 3, 4]) }
    expect([...imageRgba(img)]).toEqual([1, 2, 3, 4])
  })

  it('1-bit grey: each bit is a white or black pixel, rows start on a new byte', () => {
    // 3 px wide, 2 rows: row 1 = 1,0,1 → 0b10100000; row 2 = 0,1,0 → 0b01000000
    const img = { width: 3, height: 2, kind: 1, data: new Uint8ClampedArray([0b10100000, 0b01000000]) }
    expect([...imageRgba(img)]).toEqual([
      255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255,
      0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255,
    ])
  })

  it('nothing for missing, short or unknown data (the caller crops the page instead)', () => {
    expect(imageRgba(null)).toBeNull()
    expect(imageRgba({ width: 2, height: 2, kind: 2, data: new Uint8ClampedArray(3) })).toBeNull()
    expect(imageRgba({ width: 1, height: 1, kind: 9, data: new Uint8ClampedArray(4) })).toBeNull()
  })
})
