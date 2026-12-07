import { describe, it, expect } from 'vitest'
import { recipePhotoList, recipePhotosLabel, recipePhotoTitle, recipePhotoCaption } from '@/lib/recipePhotos'

// 7 Dec 2026: food map photos linked to a recipe (food_photo_recipes), shown as a strip under
// the recipe's cover. RLS already hides photos I may not see: their rows come back with
// photo = null.
const me = 'me-id'
const photo = (id, extra = {}) => ({
  id, owner_id: me, thumb_path: `t/${id}.jpg`, photo_path: `p/${id}.jpg`,
  place_name: 'Rome', precision: 'exact', taken_on: null, created_at: '2026-12-01T10:00:00Z',
  dish_name: null, dish_from: null, ...extra,
})

describe('recipePhotoList', () => {
  it('skips rows whose photo I may not see, and lists each photo once', () => {
    const rows = [{ photo: photo('a') }, { photo: null }, { photo: photo('a') }]
    expect(recipePhotoList(rows, {}, me).map(p => p.id)).toEqual(['a'])
  })

  it('newest first, by the day taken (or the upload time when there is none)', () => {
    const rows = [
      { photo: photo('old', { taken_on: '2025-06-01' }) },
      { photo: photo('new', { taken_on: '2026-11-20' }) },
      { photo: photo('undated', { created_at: '2026-01-05T08:00:00Z' }) },
    ]
    expect(recipePhotoList(rows, {}, me).map(p => p.id)).toEqual(['new', 'undated', 'old'])
  })

  it('names the owner: You, a friend by name, or "A friend" when the name is missing', () => {
    const rows = [
      { photo: photo('mine') },
      { photo: photo('alex', { owner_id: 'alex-id' }) },
      { photo: photo('anon', { owner_id: 'anon-id' }) },
    ]
    const names = recipePhotoList(rows, { 'alex-id': 'Alex' }, me).map(p => p.owner_name)
    expect(names.sort()).toEqual(['A friend', 'Alex', 'You'])
  })

  it('nothing for nothing', () => {
    expect(recipePhotoList(null, {}, me)).toEqual([])
  })
})

describe('recipePhotosLabel', () => {
  it('counts the photos', () => {
    expect(recipePhotosLabel(1)).toBe('1 photo of this dish')
    expect(recipePhotosLabel(3)).toBe('3 photos of this dish')
  })
})

describe('recipePhotoTitle', () => {
  it('your photo, or the friend\'s', () => {
    expect(recipePhotoTitle({ owner_name: 'You' })).toBe('Your photo')
    expect(recipePhotoTitle({ owner_name: 'Alex' })).toBe("Alex's photo")
  })
})

describe('recipePhotoCaption', () => {
  it('place (with "city" when not exact) and date', () => {
    expect(recipePhotoCaption({ place_name: 'Rome', precision: 'exact', taken_on: '2026-06-12' })).toBe('Rome · 2026-06-12')
    expect(recipePhotoCaption({ place_name: 'Rome', precision: 'city', taken_on: null })).toBe('Rome (city)')
  })
  it('just the date, or nothing, when there is no place', () => {
    expect(recipePhotoCaption({ place_name: null, taken_on: '2026-06-12' })).toBe('2026-06-12')
    expect(recipePhotoCaption({ place_name: null, taken_on: null })).toBe('')
  })
})
