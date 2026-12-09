import { describe, it, expect } from 'vitest'
import { canOpenOriginalPdf } from '@/lib/recipeAccess'

const me = 'u-me'

describe('canOpenOriginalPdf', () => {
  it('the uploader can open their own PDF', () => {
    expect(canOpenOriginalPdf({ storage_path: 'recipes/u-me/a.pdf', uploaded_by: me }, me, false)).toBe(true)
  })
  it('an admin can open anyone\'s PDF', () => {
    expect(canOpenOriginalPdf({ storage_path: 'recipes/u-ann/a.pdf', uploaded_by: 'u-ann' }, me, true)).toBe(true)
  })
  it('everyone else sees only the extracted recipe', () => {
    expect(canOpenOriginalPdf({ storage_path: 'recipes/u-ann/a.pdf', uploaded_by: 'u-ann' }, me, false)).toBe(false)
  })
  it('a recipe with no PDF (a link import, a cookbook photo, a copy) has nothing to open', () => {
    expect(canOpenOriginalPdf({ storage_path: null, uploaded_by: me }, me, false)).toBe(false)
    expect(canOpenOriginalPdf({ uploaded_by: me }, me, true)).toBe(false)
  })
  it('nobody when the recipe or the signed-in person is not known', () => {
    expect(canOpenOriginalPdf(null, me, true)).toBe(false)
    expect(canOpenOriginalPdf({ storage_path: 'recipes/u-me/a.pdf', uploaded_by: me }, null, false)).toBe(false)
  })
  it('goes by whose folder the PDF is in, so a copy of a friend\'s recipe does not open the friend\'s PDF', () => {
    expect(canOpenOriginalPdf({ storage_path: 'recipes/u-ann/a.pdf', uploaded_by: me, is_copy: true }, me, false)).toBe(false)
  })
})
