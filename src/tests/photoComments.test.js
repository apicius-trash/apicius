import { describe, it, expect } from 'vitest'
import { canDeletePhotoComment, canEditPhotoComment, photoCommentMark, photoCommentAlertText, commentAlertView } from '../lib/photoComments'

// Comments on food photos (docs/adr/0035).
const comment = { id: 'c1', author: 'ann', body: 'Where is this?', edited_at: null, hidden_at: null }

describe('canDeletePhotoComment', () => {
  const base = { me: 'bob', photoOwner: 'cat', isAdmin: false, groupCreator: null }
  it('lets the author delete their own comment', () => {
    expect(canDeletePhotoComment(comment, { ...base, me: 'ann' })).toBe(true)
  })
  it("lets the photo's owner delete anyone's comment", () => {
    expect(canDeletePhotoComment(comment, { ...base, me: 'cat' })).toBe(true)
  })
  it('lets an admin delete a comment', () => {
    expect(canDeletePhotoComment(comment, { ...base, isAdmin: true })).toBe(true)
  })
  it("lets the group's creator delete a comment on a group photo", () => {
    expect(canDeletePhotoComment(comment, { ...base, groupCreator: 'bob' })).toBe(true)
  })
  it('refuses everyone else', () => {
    expect(canDeletePhotoComment(comment, base)).toBe(false)
    expect(canDeletePhotoComment(comment, { ...base, groupCreator: 'dan' })).toBe(false)
  })
  it('refuses when nobody is signed in', () => {
    expect(canDeletePhotoComment(comment, { ...base, me: null, photoOwner: null, groupCreator: null })).toBe(false)
    expect(canDeletePhotoComment(comment, { me: undefined })).toBe(false)
  })
  it('copes with a missing comment', () => {
    expect(canDeletePhotoComment(null, { ...base, me: 'cat' })).toBe(true)
    expect(canDeletePhotoComment(undefined, base)).toBe(false)
  })
})

describe('canEditPhotoComment', () => {
  it('is only the author, even for the photo owner and admins', () => {
    expect(canEditPhotoComment(comment, 'ann')).toBe(true)
    expect(canEditPhotoComment(comment, 'cat')).toBe(false)
    expect(canEditPhotoComment(comment, null)).toBe(false)
    expect(canEditPhotoComment(null, 'ann')).toBe(false)
  })
  it('is not allowed while the comment is under review', () => {
    expect(canEditPhotoComment({ ...comment, hidden_at: '2026-12-18T10:00:00Z' }, 'ann')).toBe(false)
  })
})

describe('photoCommentMark', () => {
  it('is empty for a normal comment', () => {
    expect(photoCommentMark(comment)).toBe('')
    expect(photoCommentMark(null)).toBe('')
  })
  it('is "edited" once the comment has been edited', () => {
    expect(photoCommentMark({ ...comment, edited_at: '2026-12-18T10:00:00Z' })).toBe('edited')
  })
  it('is "Under review" while a report is open, even if it was edited', () => {
    expect(photoCommentMark({ ...comment, hidden_at: '2026-12-18T11:00:00Z' })).toBe('Under review')
    expect(photoCommentMark({ ...comment, edited_at: '2026-12-18T10:00:00Z', hidden_at: '2026-12-18T11:00:00Z' })).toBe('Under review')
  })
})

describe('photoCommentAlertText', () => {
  it('names who commented and on which photo', () => {
    expect(photoCommentAlertText({ author_name: 'Ann', photo_title: 'Pad Thai', body: 'Looks great!' }))
      .toEqual({ title: 'Ann commented on your photo of Pad Thai', preview: 'Looks great!', where: 'Food map' })
  })
  it('falls back when the photo has no dish or the author has no name', () => {
    expect(photoCommentAlertText({ author_name: null, photo_title: '', body: 'Nice' }))
      .toEqual({ title: 'Someone commented on your food photo', preview: 'Nice', where: 'Food map' })
    expect(photoCommentAlertText(null).title).toBe('Someone commented on your food photo')
  })
  it('shows only the first line of a long comment', () => {
    expect(photoCommentAlertText({ author_name: 'Ann', body: 'First line\nSecond line' }).preview).toBe('First line')
  })
})

// One alert row from my_comment_alerts(): a recipe comment or a photo comment.
describe('commentAlertView', () => {
  it('describes a recipe comment and opens the recipe', () => {
    expect(commentAlertView({ kind: 'recipe', recipe_id: 'r1', author_name: 'Anna', recipe_name: 'Lentil stew', body: 'Yum', group_name: 'Family' }))
      .toEqual({ title: 'Anna commented on Lentil stew', preview: 'Yum', where: 'Family', to: '/recipes', state: { openRecipeId: 'r1' } })
  })
  it('treats a row with no kind as a recipe comment (older rows)', () => {
    expect(commentAlertView({ recipe_id: 'r1', author_name: 'Anna', recipe_name: 'Lentil stew', body: 'Hi' }).to).toBe('/recipes')
  })
  it('describes a photo comment and opens the photo on the food map', () => {
    expect(commentAlertView({ kind: 'photo', photo_id: 'p1', author_name: 'Bob', photo_title: 'Pad Thai', body: 'Where is this?' }))
      .toEqual({ title: 'Bob commented on your photo of Pad Thai', preview: 'Where is this?', where: 'Food map', to: '/social/map', state: { openPhotoId: 'p1' } })
  })
  it('copes with a missing row', () => {
    expect(commentAlertView(null).to).toBe('/recipes')
  })
})
