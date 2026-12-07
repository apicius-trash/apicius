// @vitest-environment node
// Cookbook photos (docs/adr/0013, C1): the pure parts shared by the app and parse-recipe.
import { describe, it, expect } from 'vitest'
import {
  MAX_COOKBOOK_PHOTOS, cookbookPhotoPaths, cookbookPromptPrefix, cleanCookbookSource, isJpeg, cookbookSourceLabel,
  checkCookbookSourceEdit,
} from '../../supabase/functions/_shared/cookbook.ts'

const user = '00000000-0000-0000-0000-00000000000a'
const recipe = 'f3b0c1d2-1111-4222-8333-444455556666'

describe('cookbookPhotoPaths', () => {
  it("puts the photos in order in the uploader's pages folder", () => {
    expect(cookbookPhotoPaths(user, recipe, 2)).toEqual([
      `pages/${user}/${recipe}/1.jpg`,
      `pages/${user}/${recipe}/2.jpg`,
    ])
  })
  it('allows 1 to 4 photos', () => {
    expect(MAX_COOKBOOK_PHOTOS).toBe(4)
    expect(cookbookPhotoPaths(user, recipe, 4)).toHaveLength(4)
    expect(() => cookbookPhotoPaths(user, recipe, 0)).toThrow()
    expect(() => cookbookPhotoPaths(user, recipe, 5)).toThrow()
  })
  it('refuses ids that could leave the folder', () => {
    expect(() => cookbookPhotoPaths('../x', recipe, 1)).toThrow()
    expect(() => cookbookPhotoPaths(user, 'a/b', 1)).toThrow()
    expect(() => cookbookPhotoPaths('', recipe, 1)).toThrow()
  })
})

describe('cookbookPromptPrefix', () => {
  it('says how many photos there are and that they are in reading order', () => {
    const p = cookbookPromptPrefix(3)
    expect(p).toMatch(/3 photos/)
    expect(p).toMatch(/order/i)
    expect(p).toMatch(/cookbook/i)
  })
  it('asks for the book title and page number as extra fields', () => {
    const p = cookbookPromptPrefix(1)
    expect(p).toMatch(/"cookbook_title"/)
    expect(p).toMatch(/"cookbook_page"/)
    expect(p).toMatch(/1 photo\b/)
  })
})

describe('cleanCookbookSource', () => {
  it('keeps a tidy title and page', () => {
    expect(cleanCookbookSource({ cookbook_title: '  The   Food Lab ', cookbook_page: ' 189 ' })).toEqual({ title: 'The Food Lab', page: '189' })
  })
  it('cleans the title like other recipe text: no links, markup or hidden characters (ADR 0016)', () => {
    expect(cleanCookbookSource({ cookbook_title: '<b>Jerusalem</b> https://spam.example‮', cookbook_page: '189' }))
      .toEqual({ title: 'Jerusalem', page: '189' })
    expect(cleanCookbookSource({ cookbook_title: '<script>alert(1)</script>www.spam.example', cookbook_page: null }).title).toBeNull()
  })
  it('takes a page number given as a number, or a page range', () => {
    expect(cleanCookbookSource({ cookbook_title: 'Jerusalem', cookbook_page: 42 }).page).toBe('42')
    expect(cleanCookbookSource({ cookbook_title: 'Jerusalem', cookbook_page: '42–43' }).page).toBe('42–43')
    expect(cleanCookbookSource({ cookbook_title: 'Jerusalem', cookbook_page: 'xii' }).page).toBe('xii')
  })
  it('drops missing, placeholder or oversized values', () => {
    expect(cleanCookbookSource({})).toEqual({ title: null, page: null })
    expect(cleanCookbookSource(null)).toEqual({ title: null, page: null })
    expect(cleanCookbookSource({ cookbook_title: 'null', cookbook_page: 'unknown' })).toEqual({ title: null, page: null })
    expect(cleanCookbookSource({ cookbook_title: 'x'.repeat(121) }).title).toBeNull()
    expect(cleanCookbookSource({ cookbook_page: 'page one hundred' }).page).toBeNull()
    expect(cleanCookbookSource({ cookbook_page: -3 }).page).toBeNull()
  })
})

describe('isJpeg', () => {
  it('recognises a JPEG by its first bytes', () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe(true)
    expect(isJpeg(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe(false)
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false)
  })
})

describe('cookbookSourceLabel', () => {
  it('reads "From: title, p. page"', () => {
    expect(cookbookSourceLabel('The Food Lab', '189')).toBe('From: The Food Lab, p. 189')
    expect(cookbookSourceLabel('The Food Lab', null)).toBe('From: The Food Lab')
    expect(cookbookSourceLabel(null, '189')).toBe('From a cookbook, p. 189')
    expect(cookbookSourceLabel(null, null)).toBeNull()
  })
})

// C3: the uploader corrects the book and page.
describe('checkCookbookSourceEdit', () => {
  it('tidies what was typed', () => {
    expect(checkCookbookSourceEdit('  Salt  Fat Acid Heat ', ' 212 ')).toEqual({ ok: true, title: 'Salt Fat Acid Heat', page: '212' })
  })
  it('refuses a typed title with links or code (ADR 0016)', () => {
    for (const title of ['Jerusalem www.spam.example', '<b>Jerusalem</b>']) {
      expect(checkCookbookSourceEdit(title, '189')).toEqual({ ok: false, message: 'Remove links and code from the book title.' })
    }
  })
  it('accepts a pasted title, silently dropping characters nobody can see', () => {
    expect(checkCookbookSourceEdit('Jerusalem‮ Cookbook​', '﻿189')).toEqual({ ok: true, title: 'Jerusalem Cookbook', page: '189' })
  })
  it('lets either be left empty to clear it', () => {
    expect(checkCookbookSourceEdit('', '')).toEqual({ ok: true, title: null, page: null })
    expect(checkCookbookSourceEdit('Jerusalem', '  ')).toEqual({ ok: true, title: 'Jerusalem', page: null })
  })
  it('explains a title that is too long', () => {
    const r = checkCookbookSourceEdit('x'.repeat(121), '1')
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/120/)
  })
  it('explains a page that is not a page number', () => {
    for (const page of ['page twelve', '12345678901', '12,13']) {
      const r = checkCookbookSourceEdit('Jerusalem', page)
      expect([page, r.ok]).toEqual([page, false])
      expect(r.message).toMatch(/page/i)
    }
    expect(checkCookbookSourceEdit('Jerusalem', '42-43').ok).toBe(true)
    expect(checkCookbookSourceEdit('Jerusalem', 'xii').ok).toBe(true)
  })
})
