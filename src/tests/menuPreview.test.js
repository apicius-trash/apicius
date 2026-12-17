import { describe, it, expect } from 'vitest'
import { COLLAGE, menuPreviewDescription, menuPreviewTags, collagePicks, collageLayout } from '@/lib/menuPreview'

const TOKEN = 'b'.repeat(64)
const ORIGIN = 'https://apicius-trash.vercel.app'
const item = (n, course, cover_url = `https://x.supabase.co/s/${n}.jpg`) => ({ n, course, name: `Dish ${n}`, cover_url })

describe('menuPreviewDescription', () => {
  it('counts the recipes and the guests', () => {
    expect(menuPreviewDescription({ guests: 8, items: [item(1, 'Mains'), item(2, 'Desserts')] })).toBe('2 recipes · serves 8')
  })
  it('uses the singular for one recipe', () => {
    expect(menuPreviewDescription({ guests: 4, items: [item(1, 'Mains')] })).toBe('1 recipe · serves 4')
  })
  it('leaves out guests when there are none', () => {
    expect(menuPreviewDescription({ guests: null, items: [item(1, 'Mains')] })).toBe('1 recipe')
  })
  it('falls back for a menu with no items', () => {
    expect(menuPreviewDescription({ guests: 4, items: [] })).toBe('A menu shared on Apicius')
    expect(menuPreviewDescription(undefined)).toBe('A menu shared on Apicius')
  })
})

describe('menuPreviewTags', () => {
  const menu = { name: 'Christmas dinner', guests: 8, items: [item(1, 'Starters'), item(2, 'Mains')] }
  it('gives the name, description, address and our own image address', () => {
    const tags = menuPreviewTags(menu, ORIGIN, TOKEN)
    expect(tags).toContain('<title>Christmas dinner</title>')
    expect(tags).toContain('<meta property="og:title" content="Christmas dinner" />')
    expect(tags).toContain('content="2 recipes · serves 8"')
    expect(tags).toContain(`<meta property="og:url" content="${ORIGIN}/m/${TOKEN}" />`)
    expect(tags).toContain(`<meta property="og:image" content="${ORIGIN}/m/${TOKEN}/image" />`)
    expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />')
  })
  it('never contains a cover link', () => {
    expect(menuPreviewTags(menu, ORIGIN, TOKEN)).not.toContain('supabase.co')
  })
  it('has no image tag when no recipe has a photo', () => {
    const tags = menuPreviewTags({ ...menu, items: [item(1, 'Mains', null)] }, ORIGIN, TOKEN)
    expect(tags).not.toContain('og:image')
    expect(tags).toContain('<meta name="twitter:card" content="summary" />')
  })
  it('escapes a name that tries to break out of a tag', () => {
    const tags = menuPreviewTags({ ...menu, name: '"><script>alert(1)</script>' }, ORIGIN, TOKEN)
    expect(tags).not.toContain('<script>')
    expect(tags).toContain('&quot;&gt;&lt;script&gt;')
  })
  it('does not use the note', () => {
    expect(menuPreviewTags({ ...menu, note: 'secret allergy note' }, ORIGIN, TOKEN)).not.toContain('secret allergy note')
  })
})

describe('collagePicks', () => {
  it('takes the first photo of each course in meal order, then fills from the rest', () => {
    const items = [
      item(1, 'Desserts'), item(2, 'Mains'), item(3, 'Mains'), item(4, 'Starters'), item(5, 'Desserts'),
    ]
    expect(collagePicks(items).map(i => i.n)).toEqual([4, 2, 1, 3])
  })
  it('stops at four', () => {
    const items = [item(1, 'Starters'), item(2, 'Soups'), item(3, 'Mains'), item(4, 'Sides'), item(5, 'Desserts')]
    expect(collagePicks(items).map(i => i.n)).toEqual([1, 2, 3, 4])
  })
  it('skips recipes without a photo', () => {
    const items = [item(1, 'Starters', null), item(2, 'Mains'), item(3, 'Desserts', null)]
    expect(collagePicks(items).map(i => i.n)).toEqual([2])
  })
  it('counts a recipe with no course as Other, after the desserts', () => {
    const items = [item(1, null), item(2, 'Desserts')]
    expect(collagePicks(items).map(i => i.n)).toEqual([2, 1])
  })
  it('gives nothing for nothing', () => {
    expect(collagePicks([])).toEqual([])
    expect(collagePicks(undefined)).toEqual([])
  })
})

describe('collageLayout', () => {
  const area = (r) => r.w * r.h
  const total = (rects) => rects.reduce((sum, r) => sum + area(r), 0)
  it('is 1200 by 630', () => {
    expect(COLLAGE).toEqual({ width: 1200, height: 630 })
  })
  it('fills the whole picture for 1 to 4 photos', () => {
    for (const count of [1, 2, 3, 4]) {
      const rects = collageLayout(count)
      expect(rects).toHaveLength(count)
      expect(total(rects)).toBe(COLLAGE.width * COLLAGE.height)
      for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(0)
        expect(r.y).toBeGreaterThanOrEqual(0)
        expect(r.x + r.w).toBeLessThanOrEqual(COLLAGE.width)
        expect(r.y + r.h).toBeLessThanOrEqual(COLLAGE.height)
      }
    }
  })
  it('puts one large photo on the left for three', () => {
    const [first, second, third] = collageLayout(3)
    expect(first).toEqual({ x: 0, y: 0, w: 600, h: 630 })
    expect(second.x).toBe(600)
    expect(third.x).toBe(600)
    expect(second.y).toBe(0)
    expect(third.y).toBe(315)
  })
  it('has no photos for none and never more than four', () => {
    expect(collageLayout(0)).toEqual([])
    expect(collageLayout(7)).toHaveLength(4)
  })
})
