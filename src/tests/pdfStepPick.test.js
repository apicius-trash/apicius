import { describe, it, expect } from 'vitest'
import { dropHeroImages } from '@/lib/pdfStepPick'

const rect = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 })

// The steps page of a PDF with a big photo of the finished dish beside the 3 + 4 step photos
// (page 2 of a real recipe PDF, 8 Dec 2026; rounded).
const hero = rect(-2, 25, 816, 823)
const steps = [
  rect(313, 36, 578, 195), rect(597, 36, 862, 195), rect(881, 36, 1146, 195),
  rect(24, 433, 289, 592), rect(309, 433, 574, 592), rect(594, 433, 859, 592), rect(879, 433, 1144, 592),
]

describe('dropHeroImages', () => {
  it('drops the one big photo of the finished dish and keeps the 7 step photos', () => {
    const kept = dropHeroImages([hero, ...steps])
    expect(kept).toHaveLength(7)
    expect(kept).not.toContain(hero)
  })
  it('keeps the order of the rects it keeps', () => {
    expect(dropHeroImages([steps[0], hero, steps[1]])).toEqual([steps[0], steps[1]])
  })
  it('changes nothing on a normal grid of similar-sized photos', () => {
    expect(dropHeroImages(steps)).toEqual(steps)
  })
  it('still drops a hero when there are only two step photos', () => {
    expect(dropHeroImages([hero, steps[0], steps[1]])).toEqual([steps[0], steps[1]])
  })
  it('keeps a lone photo and a pair, since there is nothing to compare with', () => {
    expect(dropHeroImages([hero])).toEqual([hero])
    expect(dropHeroImages([hero, steps[0]])).toEqual([hero, steps[0]])
  })
  it('copes with nothing at all', () => {
    expect(dropHeroImages([])).toEqual([])
    expect(dropHeroImages(null)).toEqual([])
  })
})
