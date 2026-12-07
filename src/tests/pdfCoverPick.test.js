import { describe, it, expect } from 'vitest'
import { rankCoverCandidates } from '@/lib/pdfCoverPick'

// 7 Dec 2026 (item 1): PDF recipes without a cover use the dish photo printed in the PDF —
// the largest photo-shaped image on any page — and fall back to page 1 when there isn't one.
// Rects are on-page image rectangles in canvas pixels, as pdfStepImages.js finds them.
const rect = (x0, y0, w, h) => ({ x0, y0, x1: x0 + w, y1: y0 + h })

describe('rankCoverCandidates', () => {
  it('puts the largest image first, whichever page it is on', () => {
    const pages = [
      [rect(0, 0, 200, 150)],                              // page 1: a small photo
      [rect(0, 0, 600, 400), rect(0, 500, 150, 150)],      // page 2: the dish photo and a step photo
    ]
    const ranked = rankCoverCandidates(pages)
    expect(ranked[0]).toEqual({ page: 2, rect: rect(0, 0, 600, 400) })
    expect(ranked.map(c => c.page)).toEqual([2, 1, 2])
  })

  it('skips thin banners and strips, which are not dish photos', () => {
    const pages = [[rect(0, 0, 900, 120), rect(0, 200, 80, 700), rect(0, 300, 300, 200)]]
    expect(rankCoverCandidates(pages)).toEqual([{ page: 1, rect: rect(0, 300, 300, 200) }])
  })

  it('prefers the earlier page when two photos are the same size', () => {
    const pages = [[rect(0, 0, 300, 200)], [rect(10, 10, 300, 200)]]
    expect(rankCoverCandidates(pages).map(c => c.page)).toEqual([1, 2])
  })

  it('nothing when no page has a photo (the caller falls back to page 1)', () => {
    expect(rankCoverCandidates([[], []])).toEqual([])
    expect(rankCoverCandidates([])).toEqual([])
  })
})
