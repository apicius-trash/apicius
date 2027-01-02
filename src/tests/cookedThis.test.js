import { describe, it, expect } from 'vitest'
import {
  COOK_LIMITS, cookDay, todaysCook, photoRoom, pickPhotoFiles, checkCookInput, cookSavedMessage, cookErrorMessage,
  cookPhotoPaths, cookPhotosLabel, cookPhotoTitle, cookPhotoList, cookPhotosToCheck,
} from '@/lib/cookedThis'

const NOW = new Date('2026-12-12T10:00:00Z')

describe('cookDay', () => {
  it('is the UTC calendar day', () => {
    expect(cookDay('2026-12-12T23:59:00Z')).toBe('2026-12-12')
    expect(cookDay(new Date('2026-12-13T00:01:00Z'))).toBe('2026-12-13')
  })
  it('is empty for nonsense', () => {
    expect(cookDay('nope')).toBe('')
    expect(cookDay(null)).toBe('')
  })
})

describe('todaysCook', () => {
  const cook = (over = {}) => ({ id: 'c1', user_id: 'me', recipe_id: 'r1', status: 'yes', method: 'manual', answered_at: '2026-12-12T08:00:00Z', ...over })
  it('finds my Yes cook of this recipe answered today', () => {
    expect(todaysCook([cook()], { recipeId: 'r1', me: 'me', now: NOW }).id).toBe('c1')
  })
  it('counts a detected cook that was answered Yes today', () => {
    expect(todaysCook([cook({ method: 'wake_lock' })], { recipeId: 'r1', me: 'me', now: NOW }).id).toBe('c1')
  })
  it('ignores other recipes, other people, other days, and anything that is not a Yes', () => {
    const list = [
      cook({ recipe_id: 'r2' }), cook({ user_id: 'you' }), cook({ answered_at: '2026-12-11T23:00:00Z' }),
      cook({ status: 'no' }), cook({ status: 'possible', answered_at: null }),
    ]
    expect(todaysCook(list, { recipeId: 'r1', me: 'me', now: NOW })).toBeNull()
  })
  it('copes with no list', () => {
    expect(todaysCook(undefined, { recipeId: 'r1', me: 'me', now: NOW })).toBeNull()
  })
})

describe('photoRoom', () => {
  it('allows 3 per cook and 20 a day', () => {
    expect(COOK_LIMITS.photosPerCook).toBe(3)
    expect(COOK_LIMITS.photosPerDay).toBe(20)
    expect(photoRoom({ onCook: 0, today: 0 })).toBe(3)
  })
  it('subtracts what is already on the cook', () => {
    expect(photoRoom({ onCook: 2, today: 2 })).toBe(1)
    expect(photoRoom({ onCook: 3, today: 3 })).toBe(0)
  })
  it('stops at the daily limit', () => {
    expect(photoRoom({ onCook: 0, today: 19 })).toBe(1)
    expect(photoRoom({ onCook: 0, today: 25 })).toBe(0)
  })
  it('never goes below zero', () => {
    expect(photoRoom({ onCook: 5, today: 40 })).toBe(0)
  })
})

describe('pickPhotoFiles', () => {
  const img = (n) => ({ name: n, type: 'image/jpeg' })
  it('keeps the first files that fit and counts the rest', () => {
    const r = pickPhotoFiles([img('a'), img('b'), img('c'), img('d')], 3)
    expect(r.files.map(f => f.name)).toEqual(['a', 'b', 'c'])
    expect(r.skipped).toBe(1)
  })
  it('drops files that are not images', () => {
    const r = pickPhotoFiles([img('a'), { name: 'x.pdf', type: 'application/pdf' }], 3)
    expect(r.files).toHaveLength(1)
    expect(r.skipped).toBe(1)
  })
  it('takes nothing when there is no room', () => {
    expect(pickPhotoFiles([img('a')], 0)).toEqual({ files: [], skipped: 1 })
  })
})

describe('checkCookInput', () => {
  it('accepts an empty tap', () => {
    expect(checkCookInput({})).toEqual({ ok: true, rating: null, comment: null })
  })
  it('accepts a rating from 1 to 5 and trims the comment', () => {
    expect(checkCookInput({ rating: 4, comment: '  Lovely  ' })).toEqual({ ok: true, rating: 4, comment: 'Lovely' })
  })
  it('treats a blank comment as none', () => {
    expect(checkCookInput({ rating: 5, comment: '   ' })).toEqual({ ok: true, rating: 5, comment: null })
  })
  it('accepts a rating in tenths of a star', () => {
    expect(checkCookInput({ rating: 4.3 })).toEqual({ ok: true, rating: 4.3, comment: null })
  })
  it('refuses a rating outside 1 to 5, or finer than a tenth', () => {
    expect(checkCookInput({ rating: 0 }).ok).toBe(false)
    expect(checkCookInput({ rating: 6 }).ok).toBe(false)
    expect(checkCookInput({ rating: 5.1 }).ok).toBe(false)
    expect(checkCookInput({ rating: 2.55 }).ok).toBe(false)
  })
  it('refuses a comment over 500 characters', () => {
    const r = checkCookInput({ comment: 'x'.repeat(501) })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/500/)
  })
})

describe('cookSavedMessage', () => {
  it('says what was saved', () => {
    expect(cookSavedMessage({})).toBe('Logged: you cooked this.')
    expect(cookSavedMessage({ rating: 4 })).toBe('Logged: you cooked this and rated it 4 stars.')
    expect(cookSavedMessage({ rating: 1 })).toBe('Logged: you cooked this and rated it 1 star.')
    expect(cookSavedMessage({ rating: 4.3 })).toBe('Logged: you cooked this and rated it 4.3 stars.')
  })
  it('mentions photos waiting for their check', () => {
    expect(cookSavedMessage({ photos: 2 })).toBe('Logged: you cooked this. Your 2 photos show to others once they are checked.')
    expect(cookSavedMessage({ photos: 1 })).toBe('Logged: you cooked this. Your photo shows to others once it is checked.')
  })
  it('says updated when it was already logged today', () => {
    expect(cookSavedMessage({ again: true })).toBe('Updated today’s cook.')
  })
})

describe('cookErrorMessage', () => {
  it('turns database codes into readable messages', () => {
    expect(cookErrorMessage('invalid_rating')).toMatch(/1 to 5/)
    expect(cookErrorMessage('cook_photo_limit')).toMatch(/3 photos/)
    expect(cookErrorMessage('cook_photo_daily_limit')).toMatch(/20 photos/)
    expect(cookErrorMessage('not_found')).toMatch(/recipe/i)
  })
  it('falls back to the Social messages, then a general one', () => {
    expect(cookErrorMessage('comment_limit')).toMatch(/30 comments/)
    expect(cookErrorMessage('boom')).toBe('Something went wrong. Try again.')
    expect(cookErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })
})

// Photos of the result (docs/adr/0022, step e).
describe('cookPhotoPaths', () => {
  it('puts both files in the owner\u2019s folder', () => {
    expect(cookPhotoPaths('u-1', 'p-2')).toEqual({ photo: 'u-1/p-2.jpg', thumb: 'u-1/p-2_t.jpg' })
  })
  it('refuses anything that could leave the folder', () => {
    expect(() => cookPhotoPaths('../x', 'p')).toThrow('invalid_path')
    expect(() => cookPhotoPaths('u', 'a/b')).toThrow('invalid_path')
    expect(() => cookPhotoPaths('', 'p')).toThrow('invalid_path')
  })
})

describe('cookPhotosLabel and cookPhotoTitle', () => {
  it('counts the photos', () => {
    expect(cookPhotosLabel(1)).toBe('1 photo from people who cooked this')
    expect(cookPhotosLabel(3)).toBe('3 photos from people who cooked this')
  })
  it('says whose photo it is', () => {
    expect(cookPhotoTitle({ owner_name: 'You' })).toBe('Your photo')
    expect(cookPhotoTitle({ owner_name: 'Ana' })).toBe('Ana\u2019s photo')
  })
})

describe('cookPhotoList', () => {
  const row = (over = {}) => ({ id: 'p1', owner_id: 'you', check_status: 'ok', created_at: '2026-12-12T10:00:00Z', ...over })
  it('names the owner, newest first', () => {
    const list = cookPhotoList([row({ id: 'a', created_at: '2026-12-11T10:00:00Z' }), row({ id: 'b', owner_id: 'me' })], { you: 'Ana' }, 'me')
    expect(list.map(p => p.id)).toEqual(['b', 'a'])
    expect(list[0].owner_name).toBe('You')
    expect(list[1].owner_name).toBe('Ana')
  })
  it('falls back to a general name', () => {
    expect(cookPhotoList([row()], {}, 'me')[0].owner_name).toBe('A cook')
  })
  it('shows others only checked photos, and my own unless removed', () => {
    const rows = [
      row({ id: 'x1', check_status: 'pending' }), row({ id: 'x2', check_status: 'held' }),
      row({ id: 'm1', owner_id: 'me', check_status: 'pending' }), row({ id: 'm2', owner_id: 'me', check_status: 'removed' }),
      row({ id: 'ok' }),
    ]
    expect(cookPhotoList(rows, {}, 'me').map(p => p.id).sort()).toEqual(['m1', 'ok'])
  })
  it('copes with no rows', () => {
    expect(cookPhotoList(undefined, {}, 'me')).toEqual([])
  })
})

describe('cookPhotosToCheck', () => {
  it('lists my photos still waiting for their check', () => {
    const photos = [
      { id: 'a', owner_id: 'me', check_status: 'pending' }, { id: 'b', owner_id: 'me', check_status: 'ok' },
      { id: 'c', owner_id: 'you', check_status: 'pending' }, { id: 'd', owner_id: 'me', check_status: 'held' },
    ]
    expect(cookPhotosToCheck(photos, 'me')).toEqual(['a'])
  })
  it('is empty without a person or list', () => {
    expect(cookPhotosToCheck(undefined, 'me')).toEqual([])
    expect(cookPhotosToCheck([{ id: 'a', owner_id: 'me', check_status: 'pending' }], null)).toEqual([])
  })
})
